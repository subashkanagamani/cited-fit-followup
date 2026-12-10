import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Ctx = { supabase: { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown }> }; userId: string };
export type DnsRecord = { record: string; name: string; type: string; value: string; ttl?: string | undefined; priority?: number | undefined; status?: string | undefined };
export type SenderDomain = { domain: string; domain_id: string; status: string; records: DnsRecord[]; from_email?: string; from_name?: string; checked_at?: string };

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

async function load(db: Awaited<ReturnType<typeof ctx>>["db"], ws: string) {
  const { data } = await db.from("integrations").select("config").eq("provider", "resend").eq("workspace_id", ws).maybeSingle();
  const cfg = (data?.config ?? null) as (SenderDomain & { mode?: string }) | null;
  return cfg?.mode === "managed" ? cfg : null;
}

async function store(db: Awaited<ReturnType<typeof ctx>>["db"], ws: string, userId: string, cfg: SenderDomain) {
  const { seal } = await import("./secure-box.server");
  const { error } = await db.from("integrations").upsert({
    provider: "resend", workspace_id: ws, config: { mode: "managed", ...cfg } as never, secret_ciphertext: await seal({}),
    updated_by: userId, updated_at: new Date().toISOString(),
  }, { onConflict: "provider,workspace_id" });
  if (error) throw new Error(error.message);
}

type ResendDomain = { id: string; name: string; status: string; records?: DnsRecord[] };
const normalize = (r: ResendDomain) => (r.records ?? []).map((x) => ({ record: x.record, name: x.name, type: x.type, value: x.value, ttl: x.ttl, priority: x.priority, status: x.status }));

export const getSenderDomain = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { ws, db } = await ctx(context, false);
    return { domain: await load(db, ws), enabled: !!process.env["RESEND_API_KEY"] };
  });

export const addSenderDomain = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ domain: z.string().trim().toLowerCase().regex(/^(?!-)[a-z0-9-]+(\.[a-z0-9-]+)+$/, "Enter a domain like yourcompany.com or mail.yourcompany.com").max(253) }).parse(d))
  .handler(async ({ data, context }) => {
    const { ws, db, userId } = await ctx(context, true);
    const existing = await load(db, ws);
    if (existing) throw new Error("Remove the current sender domain before adding a new one.");
    const { data: taken } = await db.from("integrations").select("workspace_id").eq("provider", "resend").neq("workspace_id", ws).filter("config->>domain", "eq", data.domain).limit(1);
    if (taken?.length) throw new Error("This domain is already in use by another workspace.");
    const created = await resend<ResendDomain>("/domains", { method: "POST", body: JSON.stringify({ name: data.domain }) });
    const cfg: SenderDomain = { domain: created.name, domain_id: created.id, status: created.status, records: normalize(created), checked_at: new Date().toISOString() };
    await store(db, ws, userId, cfg);
    return cfg;
  });

export const verifySenderDomain = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { ws, db, userId } = await ctx(context, true);
    const cfg = await load(db, ws);
    if (!cfg) throw new Error("Add a sender domain first.");
    // Re-trigger a check, but always read the latest status even if the trigger is refused (e.g. already verified).
    if (cfg.status !== "verified") await resend(`/domains/${cfg.domain_id}/verify`, { method: "POST" }).catch((e) => console.error(e));
    const fresh = await resend<ResendDomain>(`/domains/${cfg.domain_id}`);
    const next: SenderDomain = { ...cfg, status: fresh.status, records: normalize(fresh), checked_at: new Date().toISOString() };
    await store(db, ws, userId, next);
    return next;
  });

export const saveSenderIdentity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ from_email: z.string().trim().email(), from_name: z.string().trim().max(100).default("") }).parse(d))
  .handler(async ({ data, context }) => {
    const { ws, db, userId } = await ctx(context, true);
    const cfg = await load(db, ws);
    if (!cfg) throw new Error("Add a sender domain first.");
    if (cfg.status !== "verified") throw new Error("Verify your domain before choosing a sender address.");
    if (data.from_email.split("@")[1]!.toLowerCase() !== cfg.domain) throw new Error(`The sender address must end with @${cfg.domain}`);
    await store(db, ws, userId, { ...cfg, from_email: data.from_email, from_name: data.from_name.replace(/[<>"]/g, "") });
    return { ok: true };
  });

export const removeSenderDomain = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { ws, db } = await ctx(context, true);
    const cfg = await load(db, ws);
    if (cfg) { try { await resend(`/domains/${cfg.domain_id}`, { method: "DELETE" }); } catch (e) { console.error(e); } }
    await db.from("integrations").delete().eq("provider", "resend").eq("workspace_id", ws);
    return { ok: true };
  });
