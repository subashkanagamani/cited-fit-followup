import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Ctx = { supabase: { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown }> }; userId: string };
export type DnsRecord = { record: string; name: string; type: string; value: string; ttl?: string | undefined; priority?: number | undefined; status?: string | undefined };
export type SenderDomain = { domain: string; domain_id: string; status: string; records: DnsRecord[]; from_email?: string; from_name?: string; checked_at?: string; dmarc?: string | null };
export type Sender = { id: string; email: string; name: string; reply_to?: string; is_default?: boolean };
/** Stored in integrations(provider='resend').config. The top-level domain/status/from_* fields mirror the default sender so older send paths keep working. */
type Config = Partial<SenderDomain> & { mode: "managed"; domains: SenderDomain[]; senders: Sender[] };

const GATEWAY_URL = "https://connector-gateway.lovable.dev/resend";

function platformKey() {
  const key = process.env["RESEND_API_KEY"];
  if (!key) throw new Error("Email sending isn't enabled on this platform yet. Please contact support.");
  return key;
}

async function resend<T>(path: string, init: RequestInit = {}): Promise<T> {
  const lovableKey = process.env["LOVABLE_API_KEY"];
  if (!lovableKey) throw new Error("LOVABLE_API_KEY is not configured");
  const res = await fetch(`${GATEWAY_URL}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${lovableKey}`,
      "X-Connection-Api-Key": platformKey(),
      "content-type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  if (!res.ok) {
    let msg = text;
    try { const j = JSON.parse(text); msg = j.message ?? j.error ?? text; } catch { /* keep text */ }
    console.error(`Email domain request failed [${res.status}]: ${text}`);
    if (/registered to another team|claim/i.test(msg)) throw new Error("This domain is already set up in another email-sending account. Remove it there first, or add a subdomain instead, for example mail.yourdomain.com.");
    throw new Error(`Couldn't update the sender domain: ${String(msg).replace(/resend(\.com)?/gi, "email provider").replace(/https?:\/\/\S+/g, "").trim()}`);
  }
  return (text ? JSON.parse(text) : {}) as T;
}

async function ctx(context: unknown, manager: boolean) {
  const c = context as Ctx;
  const { data: ws } = await c.supabase.rpc("current_workspace_id", {});
  if (!ws) throw new Error("No workspace");
  if (manager) {
    const { data } = await c.supabase.rpc("is_manager", { _user_id: c.userId });
    if (!data) throw new Error("Only the workspace owner or an admin can manage sender domains.");
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return { ws: ws as string, db: supabaseAdmin, userId: c.userId };
}

type Db = Awaited<ReturnType<typeof ctx>>["db"];

async function load(db: Db, ws: string): Promise<Config | null> {
  const { data } = await db.from("integrations").select("config").eq("provider", "resend").eq("workspace_id", ws).maybeSingle();
  const raw = (data?.config ?? null) as (Partial<Config> & { mode?: string }) | null;
  if (raw?.mode !== "managed") return null;
  // Older workspaces stored one domain and one sender at the top level.
  const domains: SenderDomain[] = raw.domains ?? (raw.domain && raw.domain_id ? [{ domain: raw.domain, domain_id: raw.domain_id, status: raw.status ?? "pending", records: raw.records ?? [], ...(raw.checked_at ? { checked_at: raw.checked_at } : {}) }] : []);
  const senders: Sender[] = raw.senders ?? (raw.from_email ? [{ id: "00000000-0000-4000-8000-000000000001", email: raw.from_email, name: raw.from_name ?? "", is_default: true }] : []);
  return { mode: "managed", domains, senders };
}

const domainOf = (email: string) => (email.split("@")[1] ?? "").toLowerCase();

async function store(db: Db, ws: string, userId: string, cfg: Config) {
  const { seal } = await import("./secure-box.server");
  if (cfg.senders.length && !cfg.senders.some(x => x.is_default)) cfg.senders[0]!.is_default = true;
  const def = cfg.senders.find(x => x.is_default);
  const defDomain = def ? cfg.domains.find(d => d.domain === domainOf(def.email)) : cfg.domains[0];
  const mirror = defDomain ? { domain: defDomain.domain, domain_id: defDomain.domain_id, status: defDomain.status, records: defDomain.records, ...(defDomain.checked_at ? { checked_at: defDomain.checked_at } : {}) } : {};
  const config = { mode: "managed", domains: cfg.domains, senders: cfg.senders, ...mirror, ...(def ? { from_email: def.email, from_name: def.name } : {}) };
  const { error } = await db.from("integrations").upsert({
    provider: "resend", workspace_id: ws, config: config as never, secret_ciphertext: await seal({}),
    updated_by: userId, updated_at: new Date().toISOString(),
  }, { onConflict: "provider,workspace_id" });
  if (error) throw new Error(error.message);
}

type ResendDomain = { id: string; name: string; status: string; records?: DnsRecord[] };
const normalize = (r: ResendDomain) => (r.records ?? []).map((x) => ({ record: x.record, name: x.name, type: x.type, value: x.value, ttl: x.ttl, priority: x.priority, status: x.status }));

/** Reads the domain's DMARC policy, which Gmail and Yahoo require for bulk senders. null when there is none. */
async function readDmarc(domain: string): Promise<string | null> {
  try {
    const res = await fetch(`https://dns.google/resolve?name=_dmarc.${encodeURIComponent(domain)}&type=TXT`, { signal: AbortSignal.timeout(4000) });
    const body = await res.json() as { Answer?: { data?: string }[] };
    const txt = (body.Answer ?? []).map(a => String(a.data ?? "").replace(/"/g, "")).find(t => /^v=DMARC1/i.test(t));
    return txt ?? null;
  } catch { return null; }
}

const DOMAIN_RE = /^(?!-)[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const domainInput = z.object({ domain: z.string().trim().toLowerCase().regex(DOMAIN_RE, "Enter a domain like yourcompany.com or mail.yourcompany.com").max(253) });

export const getSenderDomain = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { ws, db } = await ctx(context, false);
    const cfg = await load(db, ws);
    return { domains: cfg?.domains ?? [], senders: cfg?.senders ?? [], enabled: !!process.env["RESEND_API_KEY"] };
  });

export const addSenderDomain = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => domainInput.parse(d))
  .handler(async ({ data, context }) => {
    const { ws, db, userId } = await ctx(context, true);
    const cfg = (await load(db, ws)) ?? { mode: "managed" as const, domains: [], senders: [] };
    if (cfg.domains.some(d => d.domain === data.domain)) throw new Error("This domain is already added.");
    if (cfg.domains.length >= 10) throw new Error("You can add up to 10 sending domains.");
    { const { assertPlanCapacity } = await import("./plan-limits.server"); await assertPlanCapacity(ws, "sending_domains", cfg.domains.length); }
    const { data: others } = await db.from("integrations").select("workspace_id, config").eq("provider", "resend").neq("workspace_id", ws);
    const taken = (others ?? []).some(r => { const c = r.config as { domain?: string; domains?: { domain: string }[] } | null; return c?.domain === data.domain || !!c?.domains?.some(x => x.domain === data.domain); });
    if (taken) throw new Error("This domain is already in use by another workspace.");
    const created = await resend<ResendDomain>("/domains", { method: "POST", body: JSON.stringify({ name: data.domain }) });
    const dom: SenderDomain = { domain: created.name, domain_id: created.id, status: created.status, records: normalize(created), checked_at: new Date().toISOString(), dmarc: await readDmarc(created.name) };
    cfg.domains.push(dom);
    await store(db, ws, userId, cfg);
    return dom;
  });

export const verifySenderDomain = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => domainInput.parse(d))
  .handler(async ({ data, context }) => {
    const { ws, db, userId } = await ctx(context, true);
    const cfg = await load(db, ws);
    const cur = cfg?.domains.find(d => d.domain === data.domain);
    if (!cfg || !cur) throw new Error("Add this domain first.");
    // Re-trigger a check, but always read the latest status even if the trigger is refused (e.g. already verified).
    if (cur.status !== "verified") await resend(`/domains/${cur.domain_id}/verify`, { method: "POST" }).catch((e) => console.error(e));
    const fresh = await resend<ResendDomain>(`/domains/${cur.domain_id}`);
    const next: SenderDomain = { ...cur, status: fresh.status, records: normalize(fresh), checked_at: new Date().toISOString(), dmarc: await readDmarc(cur.domain) };
    cfg.domains = cfg.domains.map(d => d.domain === cur.domain ? next : d);
    await store(db, ws, userId, cfg);
    return next;
  });

export const removeSenderDomain = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => domainInput.parse(d))
  .handler(async ({ data, context }) => {
    const { ws, db, userId } = await ctx(context, true);
    const cfg = await load(db, ws);
    const cur = cfg?.domains.find(d => d.domain === data.domain);
    if (!cfg || !cur) return { ok: true };
    try { await resend(`/domains/${cur.domain_id}`, { method: "DELETE" }); } catch (e) { console.error(e); }
    cfg.domains = cfg.domains.filter(d => d.domain !== cur.domain);
    cfg.senders = cfg.senders.filter(x => domainOf(x.email) !== cur.domain);
    if (!cfg.domains.length) await db.from("integrations").delete().eq("provider", "resend").eq("workspace_id", ws);
    else await store(db, ws, userId, cfg);
    return { ok: true };
  });

export const saveSender = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    id: z.string().uuid().optional(), email: z.string().trim().toLowerCase().email().max(200), name: z.string().trim().max(100).default(""),
    reply_to: z.union([z.string().trim().email().max(200), z.literal("")]).default(""), is_default: z.boolean().default(false),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { ws, db, userId } = await ctx(context, true);
    const cfg = await load(db, ws);
    const dom = cfg?.domains.find(d => d.domain === domainOf(data.email));
    if (!cfg || !dom) throw new Error(`Add and verify ${domainOf(data.email) || "the domain"} before adding a sender on it.`);
    if (dom.status !== "verified") throw new Error(`Verify ${dom.domain} before adding a sender on it.`);
    if (cfg.senders.some(x => x.email === data.email && x.id !== data.id)) throw new Error("This sender already exists.");
    const sender: Sender = { id: data.id ?? crypto.randomUUID(), email: data.email, name: data.name.replace(/[<>"]/g, ""), ...(data.reply_to ? { reply_to: data.reply_to } : {}), is_default: data.is_default || !cfg.senders.length };
    if (sender.is_default) cfg.senders = cfg.senders.map(x => ({ ...x, is_default: false }));
    cfg.senders = data.id && cfg.senders.some(x => x.id === data.id) ? cfg.senders.map(x => x.id === data.id ? sender : x) : [...cfg.senders, sender];
    await store(db, ws, userId, cfg);
    return sender;
  });

export const removeSender = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { ws, db, userId } = await ctx(context, true);
    const cfg = await load(db, ws);
    if (!cfg) return { ok: true };
    cfg.senders = cfg.senders.filter(x => x.id !== data.id);
    await store(db, ws, userId, cfg);
    return { ok: true };
  });
