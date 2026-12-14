import { createServerFn } from "@tanstack/react-start";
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
type Prov = "GOOGLE" | "OUTLOOK";

/** Provider-specific advice for a failed sign-in, so the person knows which password or setting to fix. */
function signInHint(host: string, message: string) {
  const h = host.toLowerCase();
  if (/smtpclientauthentication|5\.7\.139|smtp auth/i.test(message)) return 'SMTP sign-in is turned off for this mailbox. Microsoft 365: admin center → Users → Mail → Manage email apps → turn on Authenticated SMTP. Microsoft 365 from GoDaddy: Email & Office Dashboard → Manage → Advanced settings → turn on SMTP Authentication.';
  if (/secureserver\.net/.test(h)) return 'Use the email and password you sign in to GoDaddy webmail with; GoDaddy email needs no app password. If your GoDaddy email is Microsoft 365, choose "Microsoft 365" instead.';
  if (/office365|outlook/.test(h)) return 'Use your Microsoft password, or an app password if two-step verification is on, and check that Authenticated SMTP is turned on for this mailbox.';
  if (/gmail|google/.test(h)) return 'Gmail needs an app password: turn on 2-Step Verification, then create one at myaccount.google.com/apppasswords.';
  if (/zoho/.test(h)) return 'If two-factor sign-in is on, create an app-specific password in Zoho Accounts → Security, and check IMAP access is on in Zoho Mail settings.';
  if (/yahoo/.test(h)) return 'Yahoo needs an app password: Account security → Generate app password.';
  return 'Check the email and password. If your provider uses two-step verification, it may need an app password.';
}

/** Works out the email provider from the address (its MX records), so the form can fill in the right servers. */
export const detectMailProvider = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ email: z.string().email().max(254) }).parse(d))
  .handler(async ({ data }) => {
    const domain = (data.email.split('@')[1] ?? '').toLowerCase();
    const known: Record<string, string> = { 'gmail.com': 'gmail', 'googlemail.com': 'gmail', 'outlook.com': 'outlook', 'hotmail.com': 'outlook', 'live.com': 'outlook', 'yahoo.com': 'yahoo', 'yahoo.co.in': 'yahoo', 'zohomail.in': 'zoho_in', 'zohomail.com': 'zoho' };
    const direct = known[domain];
    if (direct) return { provider: direct };
    try {
      const res = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=MX`, { signal: AbortSignal.timeout(4000) });
      const body = await res.json() as { Answer?: { data?: string }[] };
      const mx = (body.Answer ?? []).map(a => String(a.data ?? '').toLowerCase()).join(' ');
      const rules: [RegExp, string][] = [[/google\.com|googlemail/, 'gmail'], [/outlook\.com|office365/, 'outlook'], [/secureserver\.net/, 'godaddy'], [/titan\.email/, 'titan'], [/hostinger/, 'hostinger'], [/zoho\.in/, 'zoho_in'], [/zoho\./, 'zoho'], [/yahoodns/, 'yahoo']];
      return { provider: rules.find(([r]) => r.test(mx))?.[1] ?? 'custom' };
    } catch { return { provider: 'custom' }; }
  });

export const mailProvidersAvailable = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => ({ GOOGLE: !!process.env["GOOGLE_MAIL_APP_USER_CONNECTOR_CLIENT_API_KEY"], OUTLOOK: !!process.env["MICROSOFT_OUTLOOK_APP_USER_CONNECTOR_CLIENT_API_KEY"], MAIL: true }));

export const checkMailboxConnection = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ id: z.string().uuid() }).parse(v)).handler(async ({ data, context }) => {
  const ctx = context as Ctx, db = await admin();
  const { data: m, error } = await db.from('mailboxes').select('*').eq('id',data.id).eq('workspace_id',await ws(ctx)).maybeSingle();
  if(error) throw new Error(error.message);
  if(!m || (m.user_id !== ctx.userId && !(await isMgr(ctx)))) throw new Error('Mailbox owner or manager access required');
  if(!m.secret_ciphertext) throw new Error('Reconnect this mailbox');
  const { open } = await import('./secure-box.server');
  const secret = await open<{ kind: string; key?: string; host?: string; port?: number; secure?: boolean; username?: string; password?: string }>(m.secret_ciphertext);
  try {
    if(secret.kind==='oauth' && secret.key && (m.provider==='GOOGLE'||m.provider==='OUTLOOK')) {
      const { providerProfile } = await import('./mail-senders.server');
      const profile=await providerProfile(m.provider,secret.key);
      if(profile.email.toLowerCase()!==m.email.toLowerCase()) throw new Error('Mailbox identity changed; reconnect');
    } else if(secret.kind==='smtp' && secret.host && secret.port && secret.username && secret.password) {
      const { smtpVerify } = await import('./smtp.server');
      await smtpVerify({host:secret.host,port:secret.port,secure:secret.secure ?? secret.port===465,username:secret.username,password:secret.password});
    } else throw new Error('Reconnect this mailbox');
    const {error:updateError}=await db.from('mailboxes').update({status:'ok',last_error:null,updated_at:new Date().toISOString()}).eq('id',m.id).eq('workspace_id',m.workspace_id);
    if(updateError) throw new Error(updateError.message);
    return {ok:true};
  } catch(e) {
    await db.from('mailboxes').update({status:'reconnect',last_error:'Connection check failed; reconnect this mailbox'}).eq('id',m.id).eq('workspace_id',m.workspace_id);
    console.error('Mailbox connection check failed',e);
    throw new Error('Connection check failed; reconnect this mailbox');
  }
});

export const connectMailboxStart = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ provider: z.enum(["GOOGLE", "OUTLOOK"]) }).parse(d))
  .handler(async ({ data, context }) => {
    const ctx = context as Ctx;
    await mailboxCapacity(await ws(ctx));
    const m = await import("./mail-senders.server");
    const c = m.CONNECTOR[data.provider];
    const clientKey = process.env[c.env];
    if (!clientKey) throw new Error(`${data.provider === "GOOGLE" ? "Google" : "Microsoft"} sign-in isn't switched on yet. Use "Other provider" and connect with a password for now.`);
    const { getRequest } = await import("@tanstack/react-start/server");
    const request = getRequest();
    const url = new URL(request.url);
    const sandboxHost = url.hostname === "localhost" ? request.headers.get("x-forwarded-host") : null;
    const returnUrl = new URL("/api/oauth/mail/return", sandboxHost ? `https://${sandboxHost}` : url.origin).toString();
    const { authorizeAppUserOAuth } = await import("@/integrations/lovable/appUserConnector");
    const { authorizationUrl } = await authorizeAppUserOAuth({
      gatewayBaseUrl: m.GATEWAY_BASE_URL, connectorId: c.id, appUserId: ctx.userId, clientAPIKey: clientKey, returnUrl,
      credentialsConfiguration: { scopes: c.scopes, ...(data.provider === "OUTLOOK" ? { domain_hint: "none", prompt: "select_account" } : {}) },
    });
    return { authorizationUrl };
  });

export const completeMailboxConnect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ code: z.string().min(4).max(2000) }).parse(d))
  .handler(async ({ data, context }) => {
    const ctx = context as Ctx;
    const w = await ws(ctx);
    const m = await import("./mail-senders.server");
    const { exchangeAppUserOAuthCode } = await import("@/integrations/lovable/appUserConnector");
    const { connectionAPIKey, connectorId } = await exchangeAppUserOAuthCode(m.GATEWAY_BASE_URL, data.code);
    const provider: Prov | null = connectorId === "google_mail" ? "GOOGLE" : connectorId === "microsoft_outlook" ? "OUTLOOK" : null;
    if (!provider) throw new Error("Unexpected sign-in result");
    const prof = await m.providerProfile(provider, connectionAPIKey);
    if (!prof.email) throw new Error("Couldn't read the email address of this account");
    return saveMailbox(ctx, w, provider, prof.email, prof.name, { kind: "oauth", key: connectionAPIKey });
  });

/** New mailboxes must fit the workspace plan's mailbox allowance. */
async function mailboxCapacity(w: string) {
  const db = await admin();
  const { count } = await db.from("mailboxes").select("id", { count: "exact", head: true }).eq("workspace_id", w);
  const { assertPlanCapacity } = await import("./plan-limits.server");
  await assertPlanCapacity(w, "email_seats", count ?? 0);
}

async function saveMailbox(ctx: Ctx, w: string, provider: string, email: string, name: string, secret: unknown, settings: Record<string, unknown> = {}) {
  const { seal } = await import("./secure-box.server");
  const db = await admin();
  const cipher = await seal(secret);
  const { data: existing } = await db.from("mailboxes").select("id, user_id").eq("workspace_id", w).ilike("email", email).maybeSingle();
  if (existing && existing.user_id !== ctx.userId) throw new Error("This email account is already connected by a teammate");
  if (!existing) await mailboxCapacity(w);
  if (existing) {
    const {error}=await db.from("mailboxes").update({ provider, secret_ciphertext: cipher, status: "ok", last_error: null, settings: settings as never, updated_at: new Date().toISOString() }).eq("id", existing.id);
    if(error) throw new Error(error.message);
  } else {
    const { data: prof } = await db.from("profiles").select("full_name").eq("id", ctx.userId).maybeSingle();
    const { error } = await db.from("mailboxes").insert({ workspace_id: w, user_id: ctx.userId, provider, email: email.toLowerCase(), name: name || prof?.full_name || "", secret_ciphertext: cipher, settings: settings as never, status: "ok" });
    if (error) throw new Error(error.message);
  }
  return { ok: true, email, reconnected: !!existing };
}

export const connectSmtpMailbox = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    email: z.string().email().max(200), name: z.string().max(100).default(""), host: z.string().min(3).max(200).regex(/^[a-z0-9.-]+$/i),
    port: z.number().int().refine((p) => [465, 587, 2525].includes(p), "Use port 465 or 587"), username: z.string().min(1).max(200), password: z.string().min(1).max(500),
    imapHost: z.string().min(3).max(200).regex(/^[a-z0-9.-]+$/i).optional(), imapPort: z.number().int().min(1).max(65535).optional(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const ctx = context as Ctx;
    const w = await ws(ctx);
    { const db = await admin(); const { data: had } = await db.from("mailboxes").select("id").eq("workspace_id", w).ilike("email", data.email).maybeSingle(); if (!had) await mailboxCapacity(w); }
    const { smtpVerify } = await import("./smtp.server");
    const cfg = { host: data.host.toLowerCase(), port: data.port, secure: data.port === 465, username: data.username, password: data.password };
    try { await smtpVerify(cfg); } catch (e) { const msg = (e as Error).message; throw new Error(`Couldn't sign in to ${cfg.host}: ${msg} ${signInHint(cfg.host, msg)}`); }
    // IMAP lets the app see replies, so sequences stop for anyone who answers.
    const imap = data.imapHost ? { host: data.imapHost.toLowerCase(), port: data.imapPort ?? 993 } : undefined;
    if (imap) { const { imapVerify } = await import("./imap.server"); try { await imapVerify({ ...imap, username: data.username, password: data.password }); } catch (e) { throw new Error(`Sending works, but reading replies from ${imap.host} failed: ${(e as Error).message}. Turn on IMAP in your mailbox settings.`); } }
    return saveMailbox(ctx, w, "MAIL", data.email, data.name, { kind: "smtp", ...cfg, ...(imap ? { imap } : {}) }, { host: cfg.host, port: cfg.port, ...(imap ? { imap_host: imap.host } : {}) });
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
    const { data: saved, error } = await q.select('id').maybeSingle();
    if (error) throw new Error(error.message);
    if (!saved) throw new Error('Mailbox owner or manager access required');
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
    if (mb.provider !== "MAIL" && mb.secret_ciphertext) {
      try {
        const { open } = await import("./secure-box.server");
        const sec = await open<{ kind: string; key?: string }>(mb.secret_ciphertext);
        const m = await import("./mail-senders.server");
        const { disconnectAppUser } = await import("@/integrations/lovable/appUserConnector");
        if (sec.key) await disconnectAppUser({ gatewayBaseUrl: m.GATEWAY_BASE_URL, connectionAPIKey: sec.key, connectorId: m.CONNECTOR[mb.provider as Prov].id });
      } catch (e) { console.error("Mailbox disconnect at provider failed", e); }
    }
    await db.from("mailboxes").delete().eq("id", mb.id);
    return { ok: true };
  });

export const sendTestFromMailbox = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), to: z.string().email(), key: z.string().uuid(), subject: z.string().max(300).optional(), body: z.string().max(10000).optional(), contactId: z.string().uuid().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const ctx = context as Ctx;
    const db = await admin();
    const { data: mb } = await db.from("mailboxes").select("*").eq("id", data.id).eq("workspace_id", await ws(ctx)).maybeSingle();
    if (!mb || (mb.user_id !== ctx.userId && !(await isMgr(ctx)))) throw new Error("Email account not found");
    const actor = await context.supabase.auth.getUser();
    if (actor.error || !actor.data.user?.email || actor.data.user.email.toLowerCase() !== data.to.trim().toLowerCase()) throw new Error('Test emails can only go to your own sign-in address');
    const reserved = await db.rpc('reserve_mailbox_test', { _workspace: mb.workspace_id, _mailbox: mb.id, _actor: ctx.userId, _recipient: data.to, _key: data.key });
    if (reserved.error) throw new Error(reserved.error.message);
    const m = await import("./mailboxes.server");
    try {
      // A sequence step's test: filled in for the chosen lead (read with the caller's own access), sent only to the caller.
      let subject = "Test email from RevoLogic", body = "This is a test to confirm your email account is connected and can send.";
      if (data.subject !== undefined && data.body) {
        const { personalizeMessage } = await import("./linkedin-rules");
        const { data: c } = data.contactId ? await context.supabase.from("contacts").select("*, companies(name)").eq("id", data.contactId).maybeSingle() : { data: null };
        const lead = c ? { ...c, company_name: (c as { companies?: { name?: string } | null }).companies?.name ?? "" } : null;
        subject = `[Test] ${personalizeMessage(data.subject, lead) || "(no subject)"}`;
        body = personalizeMessage(data.body, lead);
      }
      await m.sendSingleEmail(mb, data.to, subject, body);
      const receipt = await db.from('mailbox_test_operations').update({ status: 'sent' }).eq('id',reserved.data);
      if (receipt.error) throw receipt.error;
    } catch {
      await db.from('mailbox_test_operations').update({ status: 'uncertain' }).eq('id',reserved.data);
      throw new Error('Test delivery could not be confirmed. Check your own mailbox before trying again.');
    }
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
    // HubSpot-style: a contact can only be in one active sequence at a time — enforced by a
    // database unique index, and checked here by email identity too, so duplicate uploaded
    // rows for the same address cannot both be enrolled.
    const { data: busy } = await db.from("email_sequence_enrollments").select("contact_id, contacts(email)").eq("workspace_id", w).in("status", ["active", "waiting_task"]);
    const busySet = new Set((busy ?? []).map((b) => b.contact_id));
    const busyEmails = new Set((busy ?? []).map((b) => String((b.contacts as { email?: string } | null)?.email ?? "").toLowerCase()).filter(Boolean));
    const first = Date.now() + (steps[0]?.delay_days ?? 0) * 86400000;
    const rows = ok.filter((c) => !busySet.has(c.id) && !busyEmails.has(String(c.email).toLowerCase())).map((c) => ({ workspace_id: w, sequence_id: seq.id, contact_id: c.id, mailbox_id: mb.id, enrolled_by: ctx.userId, next_due_at: new Date(first).toISOString() }));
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
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), action: z.enum(["unenroll", "pause", "resume", "replied"]) }).parse(d))
  .handler(async ({ data, context }) => {
    const ctx = context as Ctx;
    const db = await admin();
    const { data: target } = await db.from("email_sequence_enrollments").select("id,enrolled_by").eq("id", data.id).eq("workspace_id", await ws(ctx)).maybeSingle();
    if (!target) throw new Error("Not found");
    if (target.enrolled_by !== ctx.userId) {
      const { data: manager } = await ctx.supabase.rpc("is_manager", { _user_id: ctx.userId });
      if (!manager) throw new Error("Only the teammate who enrolled this lead, or a workspace admin, can change it");
    }
    if (data.action === "replied") {
      const { data: row } = await db.from("email_sequence_enrollments").select("id").eq("id", data.id).eq("workspace_id", await ws(ctx)).maybeSingle();
      if (!row) throw new Error("Not found");
      await (await import("./mailboxes.server")).markReplied(row.id);
      return { ok: true };
    }
    const status = data.action === "unenroll" ? "unenrolled" : data.action === "pause" ? "paused" : "active";
    const q = db.from("email_sequence_enrollments").update({ status, ...(data.action === "resume" ? { next_due_at: new Date().toISOString(), last_error: null } : {}) }).eq("id", data.id).eq("workspace_id", await ws(ctx));
    const { error } = data.action === "resume" ? await q.in("status", ["paused", "failed"]) : await q;
    if (error) throw new Error(error.message);
    return { ok: true };
  });
