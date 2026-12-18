import { fillMergeTags } from "./merge-tags";
// Sends the next small batch of an email or WhatsApp campaign. Used by the browser
// ("Send now" repeats it) and by the scheduler for campaigns with a send time.
// `reader` reads the campaign and audience: the signed-in user's client from the browser
// (normal access rules apply) or the service client from the scheduler. Every audience
// read is also filtered by the campaign's workspace, so neither path can reach another
// workspace's contacts.

const BATCH = 20;
// Contact values in `c` arrive already escaped on the HTML path, so no extra escaping here.
const fill = (s: string, c: Record<string, string | null>) => fillMergeTags(s, c);

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

type Reader = Awaited<ReturnType<typeof admin>>;

/**
 * How a WhatsApp broadcast fills its template. New broadcasts save a JSON plan: one contact field
 * and fallback per {{n}} variable, plus an optional header image/video/document link. Older
 * campaigns saved plain text; for those the first variable is the first name, as before.
 */
type WaPlan = { params: (c: Record<string, string | null>) => string[]; header: { type: "image" | "video" | "document"; link: string } | null };
export function whatsappPlan(message: string | null | undefined): WaPlan {
  const raw = (message ?? "").trim();
  if (raw.startsWith("{")) {
    try {
      const j = JSON.parse(raw) as { params?: { field?: string; fallback?: string; value?: string }[]; header?: { type?: string; link?: string } };
      const params = (j.params ?? []).slice(0, 20);
      const header = j.header?.link && /^https:\/\//.test(j.header.link) && ["image", "video", "document"].includes(j.header.type ?? "") ? { type: j.header.type as "image" | "video" | "document", link: j.header.link } : null;
      return { header, params: (c) => params.map((p) => { const v = p.field === "custom" ? p.value ?? "" : (p.field ? c[p.field] : "") ?? ""; return (String(v).trim() || p.fallback || "").slice(0, 1000); }) };
    } catch { /* fall through to the legacy behaviour */ }
  }
  const legacy = /\{\{1\}\}/.test(raw) || raw === "";
  return { header: null, params: (c) => (legacy ? [c["first_name"] ?? "there"] : []) };
}

export async function runCampaignBatch({ reader, channel, campaignId, userId }: { reader: Reader; channel: "email" | "whatsapp"; campaignId: string; userId: string | null }) {

    const sb = reader;
    const table = channel === "email" ? "email_campaigns" : "whatsapp_campaigns";
    // Read the campaign as the signed-in user so normal access rules apply.
    const { data: campRow, error } = await sb.from(table).select("*").eq("id", campaignId).single();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const camp = campRow as any;
    if (error || !campRow) throw new Error("Campaign not found");
    if (channel === 'email') {
      const { campaignReviewReady } = await import('./campaign-review.server');
      if (!(await campaignReviewReady('email_campaigns',camp.id,camp.workspace_id))) throw new Error('Campaign is awaiting manager review');
    }
    const p = await import("./providers.server");
    const db = await admin();
    const integ = await p.loadIntegration(channel === "email" ? "resend" : "whatsapp", camp.workspace_id);
    if (!integ) throw new Error(channel === "email" ? "Set up Email in Settings → Connections first." : "Connect WhatsApp Business in Settings → Connections first.");
    const { chooseSender } = await import("./sender-choice");
    const chosen = channel === "email" ? chooseSender(integ.config, ((camp as { design?: unknown }).design as { settings?: Record<string, string> } | null)?.settings?.["from_email"]) : null;
    if (channel === "email" && !chosen) throw new Error("Add a verified sending domain and a sender first (Settings → Channels → Email → Domains & senders).");
    if (channel === "email" && chosen && !chosen.verified) throw new Error(`The domain of ${chosen.email} isn't verified yet.`);
    if (channel === "email" && !integ.secret["api_key"]) { const k = process.env["RESEND_API_KEY"]; if (!k) throw new Error("Email sending isn't enabled on this platform yet."); integ.secret["api_key"] = k; }
    if (channel === "whatsapp" && !(camp as { template_name: string }).template_name) throw new Error("Choose an approved WhatsApp template for this campaign first.");

    // First call: build the recipient list.
    const { count } = await db.from("campaign_recipients").select("id", { count: "exact", head: true }).eq("campaign_id", camp.id);
    if (!count) {
      let q = sb.from("contacts").select("id, first_name, last_name, email, mobile, job_title, status, email_opt_in, whatsapp_opt_in").eq("workspace_id", camp.workspace_id).eq("status", "active");
      if (camp.audience_type === "list" && camp.list_id) {
        const { data: list } = await sb.from("contact_lists").select("contact_ids").eq("id", camp.list_id).eq("workspace_id", camp.workspace_id).single();
        q = q.in("id", list?.contact_ids?.length ? list.contact_ids : ["00000000-0000-0000-0000-000000000000"]);
      }
      const { data: people } = await q.limit(5000);
      const eligible=[];for(const c of people??[]){const {data:allowed,error}=await db.rpc("outreach_contact_allowed",{_contact:c.id});if(error)throw error;if(allowed)eligible.push(c);}
      const rows = eligible
        .filter((c) => (channel === "email" ? c.email && c.email_opt_in : c.mobile && c.whatsapp_opt_in))
        .map((c) => ({
          channel: channel, campaign_id: camp.id, contact_id: c.id,
          address: channel === "email" ? c.email!.trim() : c.mobile!.replace(/\D/g, ""),
        }));
      if (!rows.length) throw new Error("No opted-in contacts with " + (channel === "email" ? "an email address" : "a mobile number") + " in this audience.");
      for (let i = 0; i < rows.length; i += 500) await db.from("campaign_recipients").insert(rows.slice(i, i + 500));
      await db.from(table).update({ status: "sending", recipients: rows.length }).eq("id", camp.id);
    }

    const { data: batch } = await db.from("campaign_recipients").select("id, contact_id, address").eq("campaign_id", camp.id).eq("status", "queued").limit(BATCH);
    const ids = (batch ?? []).map((b) => b.contact_id).filter(Boolean) as string[];
    const { data: people } = await db.from("contacts").select("id, first_name, last_name, email, job_title, city, company_id, email_opt_in, whatsapp_opt_in").eq("workspace_id", camp.workspace_id).in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
    const byId = new Map((people ?? []).map((c) => [c.id, c]));
    const companyIds = [...new Set((people ?? []).map((c) => c.company_id).filter(Boolean))] as string[];
    const { data: companies } = companyIds.length ? await db.from("companies").select("id, name").eq("workspace_id", camp.workspace_id).in("id", companyIds) : { data: [] as { id: string; name: string }[] };
    const companyName = new Map((companies ?? []).map((c) => [c.id, c.name]));
    const wa = channel === "whatsapp" ? whatsappPlan(camp.message) : null;

    const from = channel === "email"
      ? (camp.from_name || chosen!.name ? `${String(camp.from_name || chosen!.name).replace(/[<>"]/g, "")} <${chosen!.email}>` : chosen!.email)
      : "";

    const settings = (camp.design as { settings?: Record<string, string> } | null)?.settings ?? {};
    const replyTo = channel === "email" ? (/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(settings["reply_to"] ?? "") ? settings["reply_to"] : chosen?.replyTo ?? "") : "";

    for (const r of batch ?? []) {
      const contact=r.contact_id?byId.get(r.contact_id):null;const {data:allowed,error:allowError}=await db.rpc("outreach_contact_allowed",{_contact:r.contact_id??"00000000-0000-0000-0000-000000000000"});if(allowError)throw allowError;
      if(!allowed||!contact||(channel==="email"?!contact.email_opt_in:!contact.whatsapp_opt_in)){await db.from("campaign_recipients").update({status:"skipped",error:"Contact suppressed or consent withdrawn"}).eq("id",r.id);continue;}
      const {data:claimed,error:claimError}=await db.from('campaign_recipients').update({status:'needs_review',error:'Delivery reservation: confirm before retrying'}).eq('id',r.id).eq('status','queued').select('id').maybeSingle();
      if(claimError)throw claimError;if(!claimed)continue;
      const c: Record<string, string | null> = { first_name: contact.first_name, last_name: contact.last_name, email: contact.email, job_title: contact.job_title, city: contact.city, company: contact.company_id ? companyName.get(contact.company_id) ?? null : null };
      const waParams = wa ? wa.params(c) : [];
      try {
        const { reserveCost } = await import('./cost-controls.server');
        await reserveCost({ workspace: camp.workspace_id, project: channel === 'email' ? camp.project_id : null, campaign: camp.id, category: channel, key: `campaign:${r.id}` });
        const { prepareMarketingEmail } = await import('./marketing-unsubscribe.server');
        const email = channel === 'email' ? await prepareMarketingEmail(r.id, (/^\s*<(!doctype|html)/i.test(camp.body) ? fill(camp.body, Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v == null ? v : String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")]))) : fill(camp.body, c).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>'))) : null;
        const id = channel === "email"
          ? await p.resendSend(integ.secret['api_key'] ?? '', from, r.address, fill(camp.subject, c), email?.html ?? '', replyTo ? { ...(email?.headers ?? {}), 'Reply-To': replyTo } : email?.headers)
          : await p.waSendTemplate(integ.secret["access_token"]!, integ.config["phone_number_id"]!, r.address, camp.template_name, camp.template_language, waParams, wa?.header ?? null);
        await db.from("campaign_recipients").update({ status: "sent", error: null, provider_message_id: id, sent_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", r.id);
        if(channel==='whatsapp')await db.from('whatsapp_messages').insert({workspace_id:camp.workspace_id,phone_number_id:integ.config['phone_number_id']??'',address:r.address,contact_id:r.contact_id,direction:'outbound',body:`${camp.template_name}${waParams.length?`: ${waParams.join(' · ')}`:''}`,provider_message_id:id,status:'sent'});
        if (r.contact_id) await db.from("activities").insert({ entity_type: "contact", entity_id: r.contact_id, kind: `${channel}_sent`, summary: `${channel === "email" ? "Email" : "WhatsApp"} sent: ${camp.name}`, owner_id: userId });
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
}
