import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Ctx = { supabase: { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown }> }; userId: string };

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}
async function ws(ctx: Ctx) {
  const { data } = await ctx.supabase.rpc("current_workspace_id", {});
  if (!data) throw new Error("No workspace");
  return data as string;
}
async function isMgr(ctx: Ctx) {
  return !!(await ctx.supabase.rpc("is_manager", { _user_id: ctx.userId })).data;
}
function origin() {
  const req = getRequest();
  const url = new URL(req.url);
  const proto = req.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  return `${proto}://${req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? url.host}`;
}
function publicOrigin() {
  return origin().replace(/https:\/\/id-preview--([0-9a-f-]+)\.lovable\.app/, "https://project--$1-dev.lovable.app");
}

/** Register the new-mail notification once, so replies stop sequences. */
async function ensureMailWebhook() {
  const p = await import("./providers.server");
  const integ = await p.loadIntegration<{ api_key: string; webhook_token: string }>("unipile", p.PLATFORM_WORKSPACE_ID);
  if (!integ || integ.config["mail_webhook"]) return;
  const u = await import("./unipile.server");
  const up = await u.loadUnipile();
  if (!up) return;
  const r = await up.call("/webhooks", { method: "POST", body: JSON.stringify({
    request_url: "https://outreach.consultwithprofessionals.com/api/public/unipile/events", source: "email", name: "RevoLogic email", format: "json",
    events: ["mail_received"], headers: [{ key: "x-revo-token", value: integ.secret.webhook_token }],
  }) });
  const db = await admin();
  await db.from("integrations").update({ config: { ...integ.config, mail_webhook: String(r["webhook_id"] ?? "1") } as never }).eq("provider", "unipile").eq("workspace_id", p.PLATFORM_WORKSPACE_ID);
}

export const connectMailboxStart = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ provider: z.enum(["GOOGLE", "OUTLOOK", "MAIL"]) }).parse(d))
  .handler(async ({ data, context }) => {
    const ctx = context as Ctx;
    const u = await import("./unipile.server");
    const { randomToken } = await import("./secure-box.server");
    const up = await u.loadUnipile();
    if (!up) throw new Error("Email account connections are temporarily unavailable. Please try again shortly.");
    await ensureMailWebhook().catch((e) => console.error("Mail webhook setup failed", e));
    const state = randomToken(24);
    const db = await admin();
    await db.from("oauth_states").insert({ state, user_id: ctx.userId, return_to: "unipile_mail" });
    const back = origin();
    const res = await up.call("/hosted/accounts/link", {
      method: "POST",
      body: JSON.stringify({
        type: "create", providers: [data.provider], api_url: `https://${up.dsn}`,
        expiresOn: new Date(Date.now() + 30 * 60 * 1000).toISOString(), name: state,
        notify_url: `${publicOrigin()}/api/public/unipile/notify`,
        success_redirect_url: `${back}/email-accounts?connected=1`,
        failure_redirect_url: `${back}/email-accounts?error=1`,
      }),
    });
    return { url: String(res["url"]) };
  });

export const listMailboxes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const ctx = context as Ctx;
    const db = await admin();
    const { data } = await db.from("mailboxes").select("id, user_id, provider, email, name, status, daily_limit, min_gap_minutes, signature, paused, sent_day, sent_today, last_error, created_at").eq("workspace_id", await ws(ctx)).order("created_at");
    const today = new Date().toISOString().slice(0, 10);
    return (data ?? []).map((m) => ({ ...m, sent_today: m.sent_day === today ? m.sent_today : 0, mine: m.user_id === ctx.userId }));
  });

export const updateMailbox = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), name: z.string().max(100).optional(), daily_limit: z.number().int().min(1).max(500).optional(), min_gap_minutes: z.number().int().min(1).max(120).optional(), signature: z.string().max(5000).optional(), paused: z.boolean().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const ctx = context as Ctx;
    const db = await admin();
    const { id, ...patch } = data;
    let q = db.from("mailboxes").update({ ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)), updated_at: new Date().toISOString() }).eq("id", id).eq("workspace_id", await ws(ctx));
    if (!(await isMgr(ctx))) q = q.eq("user_id", ctx.userId);
    const { error } = await q;
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const disconnectMailbox = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const ctx = context as Ctx;
    const db = await admin();
    let q = db.from("mailboxes").select("*").eq("id", data.id).eq("workspace_id", await ws(ctx));
    if (!(await isMgr(ctx))) q = q.eq("user_id", ctx.userId);
    const { data: mb } = await q.maybeSingle();
    if (!mb) throw new Error("Email account not found");
    const up = await (await import("./unipile.server")).loadUnipile();
    if (up) { try { await up.call(`/accounts/${encodeURIComponent(mb.unipile_account_id)}`, { method: "DELETE" }); } catch { /* gone */ } }
    await db.from("mailboxes").delete().eq("id", mb.id);
    return { ok: true };
  });

export const sendTestFromMailbox = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), to: z.string().email() }).parse(d))
  .handler(async ({ data, context }) => {
    const ctx = context as Ctx;
    const db = await admin();
    const { data: mb } = await db.from("mailboxes").select("*").eq("id", data.id).eq("workspace_id", await ws(ctx)).maybeSingle();
    if (!mb || (mb.user_id !== ctx.userId && !(await isMgr(ctx)))) throw new Error("Email account not found");
    const m = await import("./mailboxes.server");
    try {
      await m.sendSingleEmail(mb.unipile_account_id, data.to, "Test email from RevoLogic", "This is a test to confirm your email account is connected and can send.", mb.signature);
    } catch (e) { throw new Error((e as Error).message.replace(/LinkedIn error/g, "Email error")); }
    return { ok: true };
  });

export const enrollInSequence = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ sequenceId: z.string().uuid(), mailboxId: z.string().uuid(), contactIds: z.array(z.string().uuid()).max(2000).optional(), listId: z.string().uuid().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const ctx = context as Ctx;
    const w = await ws(ctx);
    const db = await admin();
    const { data: mb } = await db.from("mailboxes").select("id, user_id, workspace_id").eq("id", data.mailboxId).eq("workspace_id", w).maybeSingle();
    if (!mb) throw new Error("Choose a connected email account");
    if (mb.user_id !== ctx.userId && !(await isMgr(ctx))) throw new Error("You can only send from your own email account");
    const { data: seq } = await db.from("email_sequences").select("id, steps").eq("id", data.sequenceId).eq("workspace_id", w).maybeSingle();
    if (!seq) throw new Error("Sequence not found");
    const steps = (seq.steps as { delay_days?: number }[]) ?? [];
    if (!steps.length) throw new Error("Add at least one step before enrolling");
    let ids = data.contactIds ?? [];
    if (data.listId) {
      const { data: l } = await db.from("contact_lists").select("contact_ids").eq("id", data.listId).eq("workspace_id", w).maybeSingle();
      ids = [...ids, ...((l?.contact_ids as string[] | null) ?? [])];
    }
    ids = [...new Set(ids)];
    const { data: contacts } = await db.from("contacts").select("id, email, do_not_contact").eq("workspace_id", w).in("id", ids.slice(0, 5000));
    const ok = (contacts ?? []).filter((c) => c.email && !c.do_not_contact);
    // HubSpot-style: a contact can only be in one active sequence at a time.
    const { data: busy } = await db.from("email_sequence_enrollments").select("contact_id").eq("workspace_id", w).in("status", ["active", "waiting_task"]).in("contact_id", ok.map((c) => c.id));
    const busySet = new Set((busy ?? []).map((b) => b.contact_id));
    const first = Date.now() + (steps[0]?.delay_days ?? 0) * 86400000;
    const rows = ok.filter((c) => !busySet.has(c.id)).map((c) => ({ workspace_id: w, sequence_id: seq.id, contact_id: c.id, mailbox_id: mb.id, enrolled_by: ctx.userId, next_due_at: new Date(first).toISOString() }));
    let added = 0;
    for (let i = 0; i < rows.length; i += 200) {
      const { data: ins, error } = await db.from("email_sequence_enrollments").upsert(rows.slice(i, i + 200), { onConflict: "sequence_id,contact_id", ignoreDuplicates: true }).select("id");
      if (error) throw new Error(error.message);
      added += ins?.length ?? 0;
    }
    return { added, skippedNoEmail: ids.length - ok.length, skippedBusy: busySet.size, alreadyIn: rows.length - added };
  });

export const setEnrollmentStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), action: z.enum(["unenroll", "pause", "resume"]) }).parse(d))
  .handler(async ({ data, context }) => {
    const ctx = context as Ctx;
    const db = await admin();
    const status = data.action === "unenroll" ? "unenrolled" : data.action === "pause" ? "paused" : "active";
    const q = db.from("email_sequence_enrollments").update({ status, ...(data.action === "resume" ? { next_due_at: new Date().toISOString(), last_error: null } : {}) }).eq("id", data.id).eq("workspace_id", await ws(ctx));
    const { error } = data.action === "resume" ? await q.in("status", ["paused", "failed"]) : await q;
    if (error) throw new Error(error.message);
    return { ok: true };
  });
