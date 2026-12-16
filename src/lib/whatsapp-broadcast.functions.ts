import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { automationSchema } from "./whatsapp-automation";

// WhatsApp screens: number details, template submission, broadcast scheduling and test sends.
// Broadcast sending itself stays in sendCampaignBatch / the scheduler (Meta's official API).

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}
type Reader = Awaited<ReturnType<typeof admin>>;
const reader = (context: unknown) => (context as { supabase: Reader; userId: string }).supabase;
const userOf = (context: unknown) => (context as { userId: string }).userId;

async function workspace(context: unknown) {
  const { data } = await reader(context).rpc("current_workspace_id", {});
  if (!data) throw new Error("Select a workspace first.");
  return data as string;
}
async function whatsapp(workspaceId: string) {
  const p = await import("./providers.server");
  const wa = await p.loadIntegration<{ access_token: string }>("whatsapp", workspaceId);
  if (!wa?.secret.access_token) throw new Error("Connect WhatsApp Business first.");
  return { p, token: wa.secret.access_token, phone: wa.config["phone_number_id"]!, waba: wa.config["business_account_id"]! };
}

export const whatsappAccount = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const ws = await workspace(context);
    const p = await import("./providers.server");
    const wa = await p.loadIntegration<{ access_token: string }>("whatsapp", ws);
    if (!wa?.secret.access_token) return { connected: false as const };
    try {
      const info = await p.waPhoneInfo(wa.secret.access_token, wa.config["phone_number_id"]!);
      const limit = { TIER_50: 50, TIER_250: 250, TIER_1K: 1000, TIER_10K: 10000, TIER_100K: 100000, TIER_UNLIMITED: 0 }[info.messaging_limit_tier ?? ""] ?? null;
      return { connected: true as const, number: info.display_phone_number, name: info.verified_name, quality: (info.quality_rating ?? "UNKNOWN").toLowerCase(), dailyLimit: limit };
    } catch (e) {
      return { connected: true as const, number: "", name: "", quality: "unknown", dailyLimit: null, error: (e as Error).message };
    }
  });

const button = z.discriminatedUnion("type", [
  z.object({ type: z.literal("URL"), text: z.string().trim().min(1).max(25), url: z.string().url().max(2000) }),
  z.object({ type: z.literal("QUICK_REPLY"), text: z.string().trim().min(1).max(25) }),
  z.object({ type: z.literal("PHONE_NUMBER"), text: z.string().trim().min(1).max(25), phone: z.string().regex(/^\+?\d{8,15}$/) }),
]);

export const submitWhatsappTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    name: z.string().regex(/^[a-z0-9_]{1,512}$/, "Use lowercase letters, numbers and underscores only"),
    language: z.string().regex(/^[a-z]{2,3}(_[A-Z]{2})?$/),
    category: z.enum(["MARKETING", "UTILITY", "AUTHENTICATION"]),
    headerText: z.string().max(60).optional(),
    body: z.string().trim().min(1).max(1024),
    examples: z.array(z.string().trim().min(1).max(200)).max(20),
    footer: z.string().max(60).optional(),
    buttons: z.array(button).max(10),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: manager } = await reader(context).rpc("is_manager", { _user_id: userOf(context) });
    if (!manager) throw new Error("Only the workspace owner or an admin can submit WhatsApp templates.");
    const vars = [...new Set([...data.body.matchAll(/\{\{(\d+)\}\}/g)].map(m => Number(m[1])))].sort((a, b) => a - b);
    if (vars.some((v, i) => v !== i + 1)) throw new Error("Number variables in order: {{1}}, {{2}}, {{3}}…");
    if (vars.length !== data.examples.length) throw new Error("Give a sample value for every variable.");
    if (/^\s*\{\{\d+\}\}|\{\{\d+\}\}[\s.!?]*$/.test(data.body)) throw new Error("The message can't start or end with a variable.");
    const ws = await workspace(context);
    const { p, token, waba } = await whatsapp(ws);
    const components: unknown[] = [];
    if (data.headerText?.trim()) components.push({ type: "HEADER", format: "TEXT", text: data.headerText.trim() });
    components.push({ type: "BODY", text: data.body, ...(data.examples.length ? { example: { body_text: [data.examples] } } : {}) });
    if (data.footer?.trim()) components.push({ type: "FOOTER", text: data.footer.trim() });
    if (data.buttons.length) components.push({ type: "BUTTONS", buttons: data.buttons.map(b => b.type === "URL" ? { type: "URL", text: b.text, url: b.url } : b.type === "PHONE_NUMBER" ? { type: "PHONE_NUMBER", text: b.text, phone_number: b.phone } : { type: "QUICK_REPLY", text: b.text }) });
    return p.waCreateTemplate(token, waba, { name: data.name, language: data.language, category: data.category, components });
  });

async function ownBroadcast(context: unknown, id: string) {
  const { data, error } = await reader(context).from("whatsapp_campaigns").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Broadcast not found");
  return data;
}

export const scheduleWhatsappBroadcast = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ campaignId: z.string().uuid(), sendAt: z.string().datetime() }).parse(d))
  .handler(async ({ data, context }) => {
    const camp = await ownBroadcast(context, data.campaignId);
    if (!["draft", "scheduled"].includes(camp.status)) throw new Error("Only a draft broadcast can be scheduled.");
    if (!camp.template_name) throw new Error("Choose an approved template first.");
    if (camp.audience_type === "list" && !camp.list_id) throw new Error("Choose who should get this broadcast first.");
    const at = new Date(data.sendAt).getTime(), now = Date.now();
    if (at < now + 60_000) throw new Error("Pick a time at least a minute from now, or use Send now.");
    if (at > now + 90 * 86_400_000) throw new Error("Pick a time within the next 90 days.");
    const { error } = await reader(context).from("whatsapp_campaigns").update({ status: "scheduled", scheduled_at: new Date(at).toISOString() }).eq("id", camp.id).in("status", ["draft", "scheduled"]);
    if (error) throw new Error(error.message);
    return { scheduledAt: new Date(at).toISOString() };
  });

export const cancelWhatsappSchedule = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ campaignId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await ownBroadcast(context, data.campaignId);
    const { data: row, error } = await reader(context).from("whatsapp_campaigns").update({ status: "draft", scheduled_at: null }).eq("id", data.campaignId).eq("status", "scheduled").select("id").maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("This broadcast has already started sending.");
    return { ok: true };
  });

/** Sends the broadcast's template once to a number you type (normally your own), filled with one contact's details. */
export const sendWhatsappTest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ campaignId: z.string().uuid(), to: z.string().regex(/^\+?\d{8,15}$/, "Enter the number with its country code"), contactId: z.string().uuid().nullable() }).parse(d))
  .handler(async ({ data, context }) => {
    const camp = await ownBroadcast(context, data.campaignId);
    if (!camp.template_name) throw new Error("Choose an approved template first.");
    const { p, token, phone } = await whatsapp(camp.workspace_id);
    let c: Record<string, string | null> = { first_name: null, last_name: null, email: null, job_title: null, city: null, company: null };
    if (data.contactId) {
      const { data: row } = await reader(context).from("contacts").select("first_name, last_name, email, job_title, city, company_id").eq("id", data.contactId).eq("workspace_id", camp.workspace_id).maybeSingle();
      if (row) {
        const { data: co } = row.company_id ? await reader(context).from("companies").select("name").eq("id", row.company_id).maybeSingle() : { data: null };
        c = { first_name: row.first_name, last_name: row.last_name, email: row.email, job_title: row.job_title, city: row.city, company: co?.name ?? null };
      }
    }
    const { whatsappPlan } = await import("./campaign-send.server");
    const plan = whatsappPlan(camp.message);
    const { reserveCost } = await import("./cost-controls.server");
    await reserveCost({ workspace: camp.workspace_id, campaign: camp.id, category: "whatsapp", key: `wa-test:${camp.id}:${data.to}:${Date.now()}` });
    const id = await p.waSendTemplate(token, phone, data.to.replace(/\D/g, ""), camp.template_name, camp.template_language, plan.params(c), plan.header);
    return { id };
  });

/** Keyword replies, STOP/START handling and the away message (owners and admins). */
export const saveWhatsappAutomation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => automationSchema.parse(v))
  .handler(async ({ data, context }) => {
    const { data: manager } = await reader(context).rpc("is_manager", { _user_id: userOf(context) });
    if (!manager) throw new Error("Only an owner or admin can change automatic replies.");
    try { new Intl.DateTimeFormat("en", { timeZone: data.away.tz }).format(); } catch { throw new Error("Choose a valid timezone."); }
    if (data.away.enabled && data.away.start_hour >= data.away.end_hour) throw new Error("Working hours must end after they start.");
    const ws = await workspace(context);
    const db = await admin();
    const { data: row, error } = await db.from("integrations").select("config").eq("provider", "whatsapp").eq("workspace_id", ws).maybeSingle();
    if (error) throw error;
    if (!row) throw new Error("Connect WhatsApp Business first.");
    const config = { ...((row.config ?? {}) as Record<string, unknown>), automation: JSON.stringify(data) };
    const { error: saveError } = await db.from("integrations").update({ config: config as never }).eq("provider", "whatsapp").eq("workspace_id", ws);
    if (saveError) throw saveError;
    return { ok: true };
  });

// ---------- One-click connect (Meta Embedded Signup, as AiSensy and Gallabox use) ----------
// Runs on RevoLogic's own Meta app (a Meta Tech Provider app). Its id, Embedded Signup
// configuration id and app secret are platform settings: META_APP_ID, META_ES_CONFIG_ID, META_APP_SECRET.
const metaApp = () => {
  const appId = process.env["META_APP_ID"], configId = process.env["META_ES_CONFIG_ID"], secret = process.env["META_APP_SECRET"];
  return appId && configId && secret ? { appId, configId, secret } : null;
};

/** Public ids the browser needs to open Meta's signup window (null when one-click connect isn't set up). */
export const whatsappSignupConfig = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => { const m = metaApp(); return m ? { appId: m.appId, configId: m.configId } : null; });

/** Finishes Embedded Signup: exchanges the code, subscribes the app to the account, registers the number, saves it. */
export const completeWhatsappSignup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ code: z.string().min(10).max(2000), phoneNumberId: z.string().regex(/^\d{5,30}$/), wabaId: z.string().regex(/^\d{5,30}$/), coexistence: z.boolean().default(false) }).parse(v))
  .handler(async ({ data, context }) => {
    const { data: manager } = await reader(context).rpc("is_manager", { _user_id: userOf(context) });
    if (!manager) throw new Error("Only an owner or admin can connect WhatsApp.");
    const m = metaApp();
    if (!m) throw new Error("One-click WhatsApp connect isn't set up yet. Use the manual steps below.");
    const { GRAPH, waCheck } = await import("./providers.server");
    const graph = async (path: string, init?: RequestInit) => {
      const res = await fetch(`${GRAPH}${path}`, init);
      const body = (await res.json().catch(() => ({}))) as Record<string, unknown> & { error?: { message?: string } };
      if (!res.ok) throw new Error(body.error?.message ?? `Meta returned ${res.status}`);
      return body;
    };
    const token = await graph(`/oauth/access_token?client_id=${m.appId}&client_secret=${encodeURIComponent(m.secret)}&code=${encodeURIComponent(data.code)}`);
    const access = String(token["access_token"] ?? "");
    if (!access) throw new Error("Meta didn't return an access token. Try connecting again.");
    const auth = { Authorization: `Bearer ${access}`, "content-type": "application/json" };
    // Receive this account's messages and delivery updates on RevoLogic's webhook.
    await graph(`/${data.wabaId}/subscribed_apps`, { method: "POST", headers: auth });
    // Register the number for the Cloud API (a fresh 6-digit PIN becomes its two-step verification PIN).
    // Co-existence numbers stay on the WhatsApp Business app and are not registered again; instead Meta is asked to
    // share the app's contacts and recent chat history (it arrives through the webhook).
    const pin = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0]! % 900000));
    if (data.coexistence) {
      for (const sync_type of ["smb_app_state_sync", "history"]) {
        try { await graph(`/${data.phoneNumberId}/smb_app_data`, { method: "POST", headers: auth, body: JSON.stringify({ messaging_product: "whatsapp", sync_type }) }); }
        catch (e) { console.error(`WhatsApp co-existence ${sync_type} sync`, (e as Error).message); }
      }
    } else {
      try { await graph(`/${data.phoneNumberId}/register`, { method: "POST", headers: auth, body: JSON.stringify({ messaging_product: "whatsapp", pin }) }); }
      catch (e) { if (!/already registered|registered/i.test((e as Error).message)) throw new Error(`Couldn't register the number with WhatsApp: ${(e as Error).message}`); }
    }
    const phone = await waCheck(access, data.phoneNumberId);
    const ws = await workspace(context);
    const db = await admin();
    const { seal, randomToken } = await import("./secure-box.server");
    const { data: existing } = await db.from("integrations").select("config").eq("provider", "whatsapp").eq("workspace_id", ws).maybeSingle();
    const old = (existing?.config ?? {}) as Record<string, string>;
    const config = { ...old, phone_number_id: data.phoneNumberId, business_account_id: data.wabaId, display_phone: phone.display_phone_number, verified_name: phone.verified_name, verify_token: process.env["META_WEBHOOK_VERIFY_TOKEN"] ?? old["verify_token"] ?? randomToken(16), connected_via: "embedded_signup", coexistence: data.coexistence ? "true" : "", connected_at: new Date().toISOString() };
    const { error } = await db.from("integrations").upsert({ provider: "whatsapp", workspace_id: ws, config: config as never, secret_ciphertext: await seal({ access_token: access, app_secret: m.secret, pin }), updated_by: userOf(context), updated_at: new Date().toISOString() }, { onConflict: "provider,workspace_id" });
    if (error) throw new Error(error.message);
    return { number: phone.display_phone_number, name: phone.verified_name };
  });

/** For platform administrators: what one-click connect still needs on RevoLogic's side. */
export const whatsappPlatformSetup = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: admin } = await reader(context).rpc("is_platform_admin", {});
    if (!admin) return null;
    const { PUBLIC_APP_URL } = await import("./public-url");
    return {
      appId: !!process.env["META_APP_ID"], configId: !!process.env["META_ES_CONFIG_ID"], appSecret: !!process.env["META_APP_SECRET"], verifyToken: !!process.env["META_WEBHOOK_VERIFY_TOKEN"],
      webhookUrl: `${PUBLIC_APP_URL}/api/public/whatsapp/webhook`, domain: new URL(PUBLIC_APP_URL).host,
    };
  });
