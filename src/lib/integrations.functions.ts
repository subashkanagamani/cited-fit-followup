import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Ctx = { supabase: { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown }> }; userId: string };

async function assertManager(context: Ctx) {
  const { data } = await context.supabase.rpc("is_manager", { _user_id: context.userId });
  if (!data) throw new Error("Only the workspace owner or an admin can change connections.");
}

async function currentWorkspace(context: Ctx) {
  const { data: ws } = await context.supabase.rpc("current_workspace_id", {});
  if (!ws) throw new Error("No workspace");
  return ws as string;
}

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

// Stable published address; providers must reach the live app for callbacks.

async function origin() {
  const { getRequest } = await import("@tanstack/react-start/server");
  const req = getRequest();
  const url = new URL(req.url);
  const proto = req.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? url.host;
  return `${proto}://${host}`;
}

// ---------------- Status ----------------
export const getIntegrationStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const ws = await currentWorkspace(context as Ctx);
    const db = await admin();
    const { data } = await db.from("integrations").select("provider, config, updated_at").eq("workspace_id", ws);
    const base = await origin();
    const byProvider = Object.fromEntries((data ?? []).map((r) => [r.provider, { config: r.config as Record<string, string>, updated_at: r.updated_at }]));
    return {
      resend: byProvider["resend"] ?? null,
      whatsapp: byProvider["whatsapp"] ?? null,
      linkedin: byProvider["linkedin"] ?? null,
      unipile: (await import("./unipile.server")).platformUnipileConfigured() ? { config: {}, updated_at: null } : null,
      urls: {
        whatsappWebhook: `${base}/api/public/whatsapp/webhook`,
        linkedinRedirect: `${base}/api/public/linkedin/callback`,
      },
    };
  });

// ---------------- Save / remove ----------------
const SaveInput = z.discriminatedUnion("provider", [
  z.object({
    provider: z.literal("resend"),
    from_email: z.string().email(),
    from_name: z.string().max(100).default(""),
    api_key: z.string().regex(/^re_[A-Za-z0-9_]{10,200}$/, "Resend API keys start with re_"),
  }),
  z.object({
    provider: z.literal("whatsapp"),
    phone_number_id: z.string().regex(/^\d+$/),
    business_account_id: z.string().regex(/^\d+$/),
    access_token: z.string().min(20).max(2000),
    app_secret: z.string().min(8).max(200),
  }),
  z.object({
    provider: z.literal("linkedin"),
    client_id: z.string().min(4).max(200),
    client_secret: z.string().min(4).max(500),
  }),
  z.object({
    provider: z.literal("unipile"),
    dsn: z.string().min(5).max(200),
    api_key: z.string().min(8).max(500),
  }),
]);

export const saveIntegration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => SaveInput.parse(d))
  .handler(async ({ data, context }) => {
    await assertManager(context as Ctx);
    if (data.provider === "unipile") throw new Error("LinkedIn automation is managed by the platform — no setup needed. Just connect a LinkedIn account.");
    const ws = await currentWorkspace(context as Ctx);
    const { seal, randomToken } = await import("./secure-box.server");
    const p = await import("./providers.server");
    const db = await admin();
    let config: Record<string, unknown>;
    let secret: Record<string, string>;
    if (data.provider === "resend") {
      secret = { api_key: data.api_key };
      const acct = await p.resendCheck(data.api_key);
      const domain = data.from_email.split("@")[1]!.toLowerCase();
      if (acct.domains.length && !acct.domains.some((d) => domain === d || domain.endsWith(`.${d}`))) throw new Error(`${domain} isn't a verified domain in your Resend account. Verified: ${acct.domains.join(", ")}`);
      config = { from_email: data.from_email, from_name: data.from_name, domains: acct.domains.join(", ") };
    } else if (data.provider === "whatsapp") {
      const phone = await p.waCheck(data.access_token, data.phone_number_id);
      const { data: existing } = await db.from("integrations").select("config").eq("provider", "whatsapp").eq("workspace_id", ws).maybeSingle();
      secret = { access_token: data.access_token, app_secret: data.app_secret };
      config = {
        phone_number_id: data.phone_number_id, business_account_id: data.business_account_id,
        display_phone: phone.display_phone_number, verified_name: phone.verified_name,
        verify_token: (existing?.config as Record<string, string> | undefined)?.["verify_token"] ?? randomToken(16),
      };
    } else {
      secret = { client_secret: data.client_secret };
      config = { client_id: data.client_id };
    }
    const { error } = await db.from("integrations").upsert({
      provider: data.provider, workspace_id: ws, config: config as never, secret_ciphertext: await seal(secret),
      updated_by: (context as Ctx).userId, updated_at: new Date().toISOString(),
    }, { onConflict: "provider,workspace_id" });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const removeIntegration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ provider: z.enum(["resend", "ses", "whatsapp", "linkedin", "unipile"]) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertManager(context as Ctx);
    if (data.provider === "unipile") throw new Error("LinkedIn automation is managed by the platform.");
    const ws = await currentWorkspace(context as Ctx);
    const db = await admin();
    await db.from("integrations").delete().eq("provider", data.provider).eq("workspace_id", ws);
    return { ok: true };
  });

// ---------------- WhatsApp templates ----------------
export const listWhatsappTemplates = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const ws = await currentWorkspace(context as Ctx);
    const p = await import("./providers.server");
    const wa = await p.loadIntegration<{ access_token: string }>("whatsapp", ws);
    if (!wa) return [];
    return p.waTemplates(wa.secret.access_token, wa.config["business_account_id"]!);
  });

// ---------------- Campaign sending (batched) ----------------
const BATCH = 20;
const fill = (s: string, c: Record<string, string | null>) =>
  s.replace(/\{\{\s*(first_name|last_name|email|job_title)\s*\}\}/g, (_m, k: string) => c[k] ?? "");

export const sendCampaignBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ channel: z.enum(["email", "whatsapp"]), campaignId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = (context as unknown as { supabase: Awaited<ReturnType<typeof admin>> }).supabase;
    const table = data.channel === "email" ? "email_campaigns" : "whatsapp_campaigns";
    // Read the campaign as the signed-in user so normal access rules apply.
    const { data: campRow, error } = await sb.from(table).select("*").eq("id", data.campaignId).single();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const camp = campRow as any;
    if (error || !campRow) throw new Error("Campaign not found");
    if (data.channel === 'email') {
      const { campaignReviewReady } = await import('./campaign-review.server');
      if (!(await campaignReviewReady('email_campaigns',camp.id,camp.workspace_id))) throw new Error('Campaign is awaiting manager review');
    }
    const p = await import("./providers.server");
    const db = await admin();
    const integ = await p.loadIntegration(data.channel === "email" ? "resend" : "whatsapp", camp.workspace_id);
    if (!integ) throw new Error(data.channel === "email" ? "Set up Email in Settings → Connections first." : "Connect WhatsApp Business in Settings → Connections first.");
    if (data.channel === "email" && !integ.config["from_email"]) throw new Error("Verify your sender domain and choose a From email on the Email → Sender domain tab first.");
    if (data.channel === "email" && integ.config["mode"] === "managed" && integ.config["status"] !== "verified") throw new Error("Your sender domain isn't verified yet.");
    if (data.channel === "email" && !integ.secret["api_key"]) { const k = process.env["RESEND_API_KEY"]; if (!k) throw new Error("Email sending isn't enabled on this platform yet."); integ.secret["api_key"] = k; }
    if (data.channel === "whatsapp" && !(camp as { template_name: string }).template_name) throw new Error("Choose an approved WhatsApp template for this campaign first.");

    // First call: build the recipient list.
    const { count } = await db.from("campaign_recipients").select("id", { count: "exact", head: true }).eq("campaign_id", camp.id);
    if (!count) {
      let q = sb.from("contacts").select("id, first_name, last_name, email, mobile, job_title, status, email_opt_in, whatsapp_opt_in").eq("status", "active");
      if (camp.audience_type === "list" && camp.list_id) {
        const { data: list } = await sb.from("contact_lists").select("contact_ids").eq("id", camp.list_id).single();
        q = q.in("id", list?.contact_ids?.length ? list.contact_ids : ["00000000-0000-0000-0000-000000000000"]);
      }
      const { data: people } = await q.limit(5000);
      const eligible=[];for(const c of people??[]){const {data:allowed,error}=await db.rpc("outreach_contact_allowed",{_contact:c.id});if(error)throw error;if(allowed)eligible.push(c);}
      const rows = eligible
        .filter((c) => (data.channel === "email" ? c.email && c.email_opt_in : c.mobile && c.whatsapp_opt_in))
        .map((c) => ({
          channel: data.channel, campaign_id: camp.id, contact_id: c.id,
          address: data.channel === "email" ? c.email!.trim() : c.mobile!.replace(/\D/g, ""),
        }));
      if (!rows.length) throw new Error("No opted-in contacts with " + (data.channel === "email" ? "an email address" : "a mobile number") + " in this audience.");
      for (let i = 0; i < rows.length; i += 500) await db.from("campaign_recipients").insert(rows.slice(i, i + 500));
      await db.from(table).update({ status: "sending", recipients: rows.length }).eq("id", camp.id);
    }

    const { data: batch } = await db.from("campaign_recipients").select("id, contact_id, address").eq("campaign_id", camp.id).eq("status", "queued").limit(BATCH);
    const ids = (batch ?? []).map((b) => b.contact_id).filter(Boolean) as string[];
    const { data: people } = await db.from("contacts").select("id, first_name, last_name, email, job_title, email_opt_in, whatsapp_opt_in").in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
    const byId = new Map((people ?? []).map((c) => [c.id, c]));

    const from = data.channel === "email"
      ? (camp.from_name || integ.config["from_name"] ? `${String(camp.from_name || integ.config["from_name"]).replace(/[<>"]/g, "")} <${integ.config["from_email"]}>` : integ.config["from_email"]!)
      : "";

    for (const r of batch ?? []) {
      const contact=r.contact_id?byId.get(r.contact_id):null;const {data:allowed,error:allowError}=await db.rpc("outreach_contact_allowed",{_contact:r.contact_id??"00000000-0000-0000-0000-000000000000"});if(allowError)throw allowError;
      if(!allowed||!contact||(data.channel==="email"?!contact.email_opt_in:!contact.whatsapp_opt_in)){await db.from("campaign_recipients").update({status:"skipped",error:"Contact suppressed or consent withdrawn"}).eq("id",r.id);continue;}
      const {data:claimed,error:claimError}=await db.from('campaign_recipients').update({status:'needs_review',error:'Delivery reservation: confirm before retrying'}).eq('id',r.id).eq('status','queued').select('id').maybeSingle();
      if(claimError)throw claimError;if(!claimed)continue;
      const c: Record<string, string | null> = { first_name: contact.first_name, last_name: contact.last_name, email: contact.email, job_title: contact.job_title };
      try {
        const { reserveCost } = await import('./cost-controls.server');
        await reserveCost({ workspace: camp.workspace_id, project: data.channel === 'email' ? camp.project_id : null, campaign: camp.id, category: data.channel, key: `campaign:${r.id}` });
        const { prepareMarketingEmail } = await import('./marketing-unsubscribe.server');
        const email = data.channel === 'email' ? await prepareMarketingEmail(r.id, (/^\s*<(!doctype|html)/i.test(camp.body) ? fill(camp.body, Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v == null ? v : String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")]))) : fill(camp.body, c).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>'))) : null;
        const id = data.channel === "email"
          ? await p.resendSend(integ.secret['api_key'] ?? '', from, r.address, fill(camp.subject, c), email?.html ?? '', email?.headers)
          : await p.waSendTemplate(integ.secret["access_token"]!, integ.config["phone_number_id"]!, r.address, camp.template_name, camp.template_language,
              /\{\{1\}\}/.test(camp.message || "") || camp.message === "" ? [c["first_name"] ?? "there"] : []);
        await db.from("campaign_recipients").update({ status: "sent", error: null, provider_message_id: id, sent_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", r.id);
        if(data.channel==='whatsapp')await db.from('whatsapp_messages').insert({workspace_id:camp.workspace_id,phone_number_id:integ.config['phone_number_id']??'',address:r.address,contact_id:r.contact_id,direction:'outbound',body:`${camp.template_name}: ${c['first_name']??'there'}`,provider_message_id:id,status:'sent'});
        if (r.contact_id) await db.from("activities").insert({ entity_type: "contact", entity_id: r.contact_id, kind: `${data.channel}_sent`, summary: `${data.channel === "email" ? "Email" : "WhatsApp"} sent: ${camp.name}`, owner_id: (context as Ctx).userId });
      } catch (e) {
        await db.from("campaign_recipients").update({ status: "needs_review", error: String((e as Error).message).slice(0, 500), updated_at: new Date().toISOString() }).eq("id", r.id);
      }
    }

    const { count: remaining } = await db.from("campaign_recipients").select("id", { count: "exact", head: true }).eq("campaign_id", camp.id).eq("status", "queued");
    const { count: failed } = await db.from("campaign_recipients").select("id", { count: "exact", head: true }).eq("campaign_id", camp.id).in("status", ["failed","needs_review"]);
    const { count: total } = await db.from("campaign_recipients").select("id", { count: "exact", head: true }).eq("campaign_id", camp.id);
    const done = !remaining;
    await db.from(table).update({ failed: failed ?? 0, ...(done ? { status: "sent", sent_at: new Date().toISOString() } : {}) }).eq("id", camp.id);
    const { data: lastErr } = await db.from("campaign_recipients").select("error").eq("campaign_id", camp.id).in("status", ["failed","needs_review"]).limit(1).maybeSingle();
    return { remaining: remaining ?? 0, failed: failed ?? 0, total: total ?? 0, lastError: lastErr?.error ?? null };
  });

// ---------------- LinkedIn ----------------
export const linkedinStart = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const p = await import("./providers.server");
    const { randomToken } = await import("./secure-box.server");
    const ws = await currentWorkspace(context as Ctx);
    const li = await p.loadIntegration("linkedin", ws);
    if (!li) throw new Error("An owner or admin needs to add the LinkedIn app details in Settings → Connections first.");
    const state = randomToken(24);
    const redirect = `${await origin()}/api/public/linkedin/callback`;
    const db = await admin();
    await db.from("oauth_states").insert({ state, user_id: (context as Ctx).userId, return_to: redirect });
    const url = new URL("https://www.linkedin.com/oauth/v2/authorization");
    url.search = new URLSearchParams({ response_type: "code", client_id: li.config["client_id"]!, redirect_uri: redirect, state, scope: p.LI_SCOPES }).toString();
    return { url: url.toString() };
  });

export const listLinkedinAccounts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({context}) => {
    const ws=await currentWorkspace(context as Ctx);
    const db = await admin();
    const { data } = await db.from("linkedin_accounts").select("id, user_id, name, email, picture, expires_at, created_at").eq("workspace_id",ws).order("created_at");
    return data ?? [];
  });

export const disconnectLinkedin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const db = await admin();
    const { data: isMgr } = await (context as Ctx).supabase.rpc("is_manager", { _user_id: (context as Ctx).userId });
    let q = db.from("linkedin_accounts").delete().eq("id", data.id).eq("workspace_id",await currentWorkspace(context as Ctx));
    if (!isMgr) q = q.eq("user_id", (context as Ctx).userId);
    await q;
    return { ok: true };
  });

export const publishLinkedinPost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ postId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const ctx = context as Ctx;
    const sb = (context as unknown as { supabase: Awaited<ReturnType<typeof admin>> }).supabase;
    const { data: post } = await sb.from("linkedin_posts").select("*").eq("id", data.postId).single();
    if (!post) throw new Error("Post not found");
    if (post.owner_id !== ctx.userId) throw new Error("Only the person who wrote this post can publish it.");
    const db = await admin();
    const { data: acct } = await db.from("linkedin_accounts").select("*").eq("id", post.account_id).eq("user_id", ctx.userId).maybeSingle();
    if (!acct) throw new Error("Pick one of your own connected LinkedIn accounts.");
    if (acct.expires_at && new Date(acct.expires_at).getTime() < Date.now()) throw new Error("This LinkedIn connection has expired. Reconnect the account.");
    const { open } = await import("./secure-box.server");
    const p = await import("./providers.server");
    const { token } = await open<{ token: string }>(acct.token_ciphertext);
    try {
      const id = await p.liPublish(token, acct.member_sub, post.body);
      await db.from("linkedin_posts").update({ status: "published", provider_post_id: id, error: null, published_at: new Date().toISOString() }).eq("id", post.id);
      return { ok: true };
    } catch (e) {
      await db.from("linkedin_posts").update({ status: "failed", error: (e as Error).message.slice(0, 500) }).eq("id", post.id);
      throw e;
    }
  });

// ---------------- LinkedIn automation (Unipile) ----------------
async function publicOrigin() {
  // Preview hosts sit behind a login; Unipile must reach a public URL.
  return (await origin()).replace(/https:\/\/id-preview--([0-9a-f-]+)\.lovable\.app/, "https://project--$1-dev.lovable.app");
}

export const unipileConnectStart = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const u = await import("./unipile.server");
    const { randomToken } = await import("./secure-box.server");
    const up = await u.loadUnipile();
    if (!up) throw new Error("LinkedIn connections are temporarily unavailable. Please try again shortly.");
    const state = randomToken(24);
    const db = await admin();
    await db.from("oauth_states").insert({ state, user_id: (context as Ctx).userId, return_to: "unipile" });
    const back = await origin();
    const res = await up.call("/hosted/accounts/link", {
      method: "POST",
      body: JSON.stringify({
        type: "create", providers: ["LINKEDIN"], api_url: `https://${up.dsn}`,
        expiresOn: new Date(Date.now() + 30 * 60 * 1000).toISOString(), name: state,
        notify_url: `${await publicOrigin()}/api/public/unipile/notify`,
        success_redirect_url: `${back}/linkedin?li_connected=1`,
        failure_redirect_url: `${back}/linkedin?li_error=${encodeURIComponent("LinkedIn connection was not completed")}`,
      }),
    });
    return { url: String(res["url"]) };
  });

export const listUnipileAccounts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const ctx = context as Ctx;
    const { data: ws } = await ctx.supabase.rpc("current_workspace_id", {});
    if (!ws) return [];
    const db = await admin();
    const { data } = await db.from("unipile_accounts").select("id, user_id, name, status, daily_invites, weekly_invites, daily_views, daily_messages, created_at, paused, invites_paused_until, invites_pause_reason, min_interval_minutes, next_action_at, last_error, last_checked_at, ramp_days, ramp_started_at").eq("workspace_id", ws as string).order("created_at");
    return data ?? [];
  });

export const updateUnipileLimits = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), daily_invites: z.number().int().min(0).max(100), weekly_invites: z.number().int().min(0).max(200).optional(), daily_views: z.number().int().min(0).max(250), daily_messages: z.number().int().min(0).max(150), warmup: z.boolean().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const ctx = context as Ctx;
    const db = await admin();
    const { data: isMgr } = await ctx.supabase.rpc("is_manager", { _user_id: ctx.userId });
    const { id, warmup, weekly_invites, ...rest } = data;
    const limits: { daily_invites: number; weekly_invites?: number; daily_views: number; daily_messages: number; ramp_days?: number; ramp_started_at?: string } = { ...rest };
    if (weekly_invites !== undefined) limits["weekly_invites"] = weekly_invites;
    if (warmup === false) limits["ramp_days"] = 0;
    if (warmup === true) { limits["ramp_days"] = 14; limits["ramp_started_at"] = new Date().toISOString().slice(0, 10); }
    let q = db.from("unipile_accounts").update(limits).eq("id", id).eq("workspace_id",await currentWorkspace(ctx));
    if (!isMgr) q = q.eq("user_id", ctx.userId);
    const { data: saved, error } = await q.select("id,daily_invites,weekly_invites,daily_views,daily_messages").maybeSingle();
    if (error) throw new Error(error.message);
    if (!saved) throw new Error("Sending limits were not saved. Check that this account belongs to your workspace and you have permission to manage it.");
    return { ok: true, limits: saved };
  });

export const resumeUnipileInvites = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const ctx = context as Ctx;
    const db = await admin();
    const { data: isMgr } = await ctx.supabase.rpc("is_manager", { _user_id: ctx.userId });
    let q = db.from("unipile_accounts").update({ invites_paused_until: null, invites_pause_reason: null }).eq("id", data.id).eq("workspace_id", await currentWorkspace(ctx));
    if (!isMgr) q = q.eq("user_id", ctx.userId);
    const { data: saved, error } = await q.select("id").maybeSingle();
    if (error) throw new Error(error.message);
    if (!saved) throw new Error("Requests were not resumed. Check that this account belongs to your workspace and you have permission to manage it.");
    const { INVITE_LIMIT_PAUSE_NOTE } = await import("./linkedin-rules");
    await db.from("linkedin_tasks").update({ due_at: new Date().toISOString(), error: null }).eq("sender_account_id", data.id).eq("status", "pending").eq("error", INVITE_LIMIT_PAUSE_NOTE);
    return { ok: true };
  });

export const disconnectUnipile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const ctx = context as Ctx;
    const db = await admin();
    const { data: isMgr } = await ctx.supabase.rpc("is_manager", { _user_id: ctx.userId });
    let q = db.from("unipile_accounts").select("*").eq("id", data.id).eq("workspace_id",await currentWorkspace(ctx));
    if (!isMgr) q = q.eq("user_id", ctx.userId);
    const { data: acct } = await q.maybeSingle();
    if (!acct) throw new Error("Account not found");
    const u = await import("./unipile.server");
    const up = await u.loadUnipile();
    if (up) { try { await up.call(`/accounts/${encodeURIComponent(acct.unipile_account_id)}`, { method: "DELETE" }); } catch { /* already gone */ } }
    await db.from("unipile_accounts").delete().eq("id", acct.id);
    return { ok: true };
  });

export const runLinkedinNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ campaignId: z.string().uuid().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = (context as { supabase: any; userId: string }).supabase;
    const userId = (context as { userId: string }).userId;
    const { data: manager } = await sb.rpc("is_manager", { _user_id: userId });
    if (data.campaignId) {
      const { data: wsId } = await sb.rpc("current_workspace_id");
      const { data: camp } = await sb.from("linkedin_campaigns").select("id,owner_id,workspace_id").eq("id", data.campaignId).maybeSingle();
      if (!camp || camp.workspace_id !== wsId || (camp.owner_id !== userId && !manager)) throw new Error("Campaign not found");
    } else if (!manager) throw new Error("Only workspace owners or admins can run all campaigns");
    const u = await import("./unipile.server");
    return u.runDueLinkedinTasks(1, data.campaignId);
  });

// ---------------- Add contacts from LinkedIn ----------------
export const importLinkedinContacts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    urls: z.array(z.string().url().max(500)).max(10).default([]),
    searchUrl: z.string().url().max(2000).regex(/linkedin\.com/i).optional(),
    limit: z.number().int().min(1).max(50).default(25),
    cursor: z.string().max(2000).optional(),
    listId: z.string().uuid().optional(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const ctx = context as Ctx;
    const sb = (context as unknown as { supabase: Awaited<ReturnType<typeof admin>> }).supabase;
    const u = await import("./unipile.server");
    const up = await u.loadUnipile();
    if (!up) throw new Error("LinkedIn connections are temporarily unavailable. Please try again shortly.");
    const db = await admin();
    const { data: acct } = await db.from("unipile_accounts").select("unipile_account_id").eq("user_id", ctx.userId).limit(1).maybeSingle();
    if (!acct) throw new Error("Connect your LinkedIn for automation on LinkedIn → Accounts first.");
    const aid = encodeURIComponent(acct.unipile_account_id);

    const profiles: Record<string, unknown>[] = [];
    const errors: string[] = [];
    let nextCursor: string | null = null;
    for (const url of data.urls) {
      const slug = u.slugFromUrl(url);
      if (!slug) { errors.push(`Not a profile link: ${url}`); continue; }
      try { profiles.push(await up.call(`/users/${encodeURIComponent(slug)}?account_id=${aid}`)); }
      catch (e) { errors.push(`${slug}: ${(e as Error).message}`); }
    }
    if (data.searchUrl) {
      const qs = `account_id=${aid}&limit=${data.limit}${data.cursor ? `&cursor=${encodeURIComponent(data.cursor)}` : ""}`;
      const r = await up.call(`/linkedin/search?${qs}`, { method: "POST", body: JSON.stringify(data.cursor ? {} : { url: data.searchUrl }) });
      profiles.push(...(((r["items"] as Record<string, unknown>[] | undefined) ?? []).filter((i) => !i["type"] || i["type"] === "PEOPLE")));
      nextCursor = (r["cursor"] as string | null | undefined) ?? null;
    }

    const rows = profiles.map(u.profileToContact).filter((r) => r.linkedin_public_id || r.linkedin_url);
    const pubs = rows.map((r) => r.linkedin_public_id).filter(Boolean) as string[];
    const { data: existing } = pubs.length ? await sb.from("contacts").select("id, linkedin_public_id, linkedin_url").or(`linkedin_public_id.in.(${pubs.map((p) => `"${p.replace(/"/g, "")}"`).join(",")})`) : { data: [] };
    const known = new Map((existing ?? []).map((e) => [e.linkedin_public_id, e.id]));
    // Also match contacts that only have the URL stored.
    for (const r of rows) {
      if (r.linkedin_public_id && !known.has(r.linkedin_public_id)) {
        const { data: m } = await sb.from("contacts").select("id").ilike("linkedin_url", `%/in/${r.linkedin_public_id}%`).limit(1).maybeSingle();
        if (m) { known.set(r.linkedin_public_id, m.id); await sb.from("contacts").update({ linkedin_public_id: r.linkedin_public_id, linkedin_provider_id: r.linkedin_provider_id }).eq("id", m.id); }
      }
    }
    const fresh = rows.filter((r) => !known.has(r.linkedin_public_id));
    let ids: string[] = [...known.values()];
    if (fresh.length) {
      const { data: ins, error } = await sb.from("contacts").insert(fresh.map((r) => ({ ...r, owner_id: ctx.userId }))).select("id");
      if (error) throw new Error(error.message);
      ids = ids.concat((ins ?? []).map((x) => x.id));
    }
    if (data.listId && ids.length) {
      const { data: list } = await sb.from("contact_lists").select("contact_ids").eq("id", data.listId).single();
      const merged = Array.from(new Set([...(list?.contact_ids ?? []), ...ids]));
      await sb.from("contact_lists").update({ contact_ids: merged }).eq("id", data.listId);
    }
    return { added: fresh.length, existing: rows.length - fresh.length, errors, nextCursor };
  });
