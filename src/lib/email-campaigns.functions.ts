import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { fillMergeTags } from "./merge-tags";

// Email campaign actions used by the campaign setup screens: scheduling, cancelling a
// schedule and sending a test. Sending itself stays in sendCampaignBatch / the scheduler.

type Reader = Awaited<ReturnType<typeof admin>>;

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

const reader = (context: unknown) => (context as { supabase: Reader }).supabase;

/** Reads the campaign as the signed-in user, so normal access rules decide whether it exists for them. */
async function ownCampaign(context: unknown, campaignId: string) {
  const { data, error } = await reader(context).from("email_campaigns").select("*").eq("id", campaignId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Campaign not found");
  return data;
}

function readyToSend(c: { subject: string; body: string; audience_type: string; list_id: string | null }) {
  if (!c.subject.trim()) throw new Error("Add a subject line first.");
  if (!c.body.trim()) throw new Error("Design the email first.");
  if (c.audience_type === "list" && !c.list_id) throw new Error("Choose who should receive this email first.");
}

export const scheduleEmailCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ campaignId: z.string().uuid(), sendAt: z.string().datetime() }).parse(d))
  .handler(async ({ data, context }) => {
    const camp = await ownCampaign(context, data.campaignId);
    if (!["draft", "scheduled"].includes(camp.status)) throw new Error("Only a draft campaign can be scheduled.");
    readyToSend(camp);
    const at = new Date(data.sendAt);
    const now = Date.now();
    if (at.getTime() < now + 60_000) throw new Error("Pick a time at least a minute from now, or use Send now.");
    if (at.getTime() > now + 90 * 86_400_000) throw new Error("Pick a time within the next 90 days.");
    const { error } = await reader(context).from("email_campaigns").update({ status: "scheduled", scheduled_at: at.toISOString() }).eq("id", camp.id).in("status", ["draft", "scheduled"]);
    if (error) throw new Error(error.message);
    return { scheduledAt: at.toISOString() };
  });

export const cancelEmailSchedule = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ campaignId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const camp = await ownCampaign(context, data.campaignId);
    // Only a campaign that has not started can go back to draft; the update is conditional so a
    // campaign the scheduler has just claimed stays as it is.
    const { data: row, error } = await reader(context).from("email_campaigns").update({ status: "draft", scheduled_at: null }).eq("id", camp.id).eq("status", "scheduled").select("id").maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("This campaign has already started sending.");
    return { ok: true };
  });

/** Teammates' addresses: tests can only go to people in this workspace, so the test button can't be used to email outsiders. */
async function teamEmails(workspaceId: string) {
  const db = await admin();
  const { data: members } = await db.from("saas_workspace_members").select("user_id").eq("workspace_id", workspaceId);
  const ids = (members ?? []).map(m => m.user_id);
  if (!ids.length) return [];
  const { data: people } = await db.from("profiles").select("id, email, full_name").in("id", ids);
  const byId = new Map((people ?? []).map(p => [p.id, p]));
  const out: { email: string; name: string }[] = [];
  // Profiles don't always keep an email, so fall back to each member's sign-in address.
  for (const id of ids.slice(0, 50)) {
    const p = byId.get(id);
    let email = p?.email ?? null;
    let name = p?.full_name ?? "";
    if (!email) {
      const { data } = await db.auth.admin.getUserById(id);
      email = data?.user?.email ?? null;
      name = name || String(data?.user?.user_metadata?.["full_name"] ?? "");
    }
    if (email && !out.some(o => o.email === email!.toLowerCase())) out.push({ email: email.toLowerCase(), name });
  }
  return out;
}

export const listTestRecipients = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: ws } = await reader(context).rpc("current_workspace_id", {});
    if (!ws) return [];
    return teamEmails(ws as string);
  });

const fill = (s: string, c: Record<string, string>) => fillMergeTags(s, c);
const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const sendEmailTest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ campaignId: z.string().uuid(), to: z.array(z.string().email()).min(1).max(5), contactId: z.string().uuid().nullable().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const camp = await ownCampaign(context, data.campaignId);
    if (!camp.body.trim()) throw new Error("Design the email before sending a test.");
    const allowed = new Set((await teamEmails(camp.workspace_id)).map(t => t.email));
    const blocked = data.to.filter(t => !allowed.has(t.toLowerCase()));
    if (blocked.length) throw new Error(`Tests can only go to people in your workspace. Not allowed: ${blocked.join(", ")}`);

    const p = await import("./providers.server");
    const integ = await p.loadIntegration("resend", camp.workspace_id);
    const { chooseSender } = await import("./sender-choice");
    const chosen = chooseSender(integ?.config, ((camp as { design?: unknown }).design as { settings?: Record<string, string> } | null)?.settings?.["from_email"]);
    if (!integ || !chosen) throw new Error("Add a verified sending domain and a sender first (Settings → Channels → Email → Domains & senders).");
    if (!chosen.verified) throw new Error(`The domain of ${chosen.email} isn't verified yet.`);
    const key = integ.secret["api_key"] || process.env["RESEND_API_KEY"];
    if (!key) throw new Error("Email sending isn't enabled on this platform yet.");

    // Personal fields come from the chosen contact (same workspace only) or a neutral sample.
    let fields: Record<string, string> = { first_name: "there", last_name: "", email: "", job_title: "", city: "", company: "" };
    if (data.contactId) {
      const { data: c } = await reader(context).from("contacts").select("first_name, last_name, email, job_title, city, company_id").eq("id", data.contactId).eq("workspace_id", camp.workspace_id).maybeSingle();
      let company = "";
      if (c?.company_id) { const { data: co } = await reader(context).from("companies").select("name").eq("id", c.company_id).eq("workspace_id", camp.workspace_id).maybeSingle(); company = co?.name ?? ""; }
      if (c) fields = { first_name: c.first_name ?? "", last_name: c.last_name ?? "", email: c.email ?? "", job_title: c.job_title ?? "", city: c.city ?? "", company };
    }
    const isHtml = /^\s*<(!doctype|html)/i.test(camp.body);
    const safe = Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, escHtml(v)]));
    const html = (isHtml ? fill(camp.body, safe) : escHtml(fill(camp.body, fields)).replace(/\n/g, "<br>")).replace(/\{\{\s*unsubscribe_url\s*\}\}/g, "#");
    const fromName = String(camp.from_name || chosen.name || "").replace(/[<>"]/g, "");
    const from = fromName ? `${fromName} <${chosen.email}>` : chosen.email;

    const { reserveCost } = await import("./cost-controls.server");
    const sent: string[] = [];
    for (const to of data.to) {
      await reserveCost({ workspace: camp.workspace_id, project: camp.project_id, campaign: camp.id, category: "email", key: `email-test:${camp.id}:${to}:${Date.now()}` });
      await p.resendSend(key, from, to, `[Test] ${fill(camp.subject, fields)}`, html);
      sent.push(to);
    }
    return { sent };
  });

