import { PUBLIC_APP_URL } from "./public-url";
// Unipile LinkedIn automation (server only).
import { loadIntegration, PLATFORM_WORKSPACE_ID } from "./providers.server";
import { branchTarget, conditionMatches, DAY_MS, INVITE_LIMIT_PAUSE_MS, INVITE_LIMIT_PAUSE_NOTE, invitationReadyAt, isInvitationLimitError, isConnectedProfile, isSendingWindow, orderLinkedinQueue, personalizeMessage, profileSlug, replyCampaign, stoppedByReply } from "./linkedin-rules";
import type { Database } from "@/integrations/supabase/types";
import { recipientContent } from './personalized-outreach';

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export const normalizeDsn = (dsn: string) => dsn.trim().replace(/^https?:\/\//, "").replace(/\/+$/, "").replace(/\/api\/v1$/, "");

export async function unipileCall(dsn: string, apiKey: string, path: string, init: RequestInit = {}) {
  const res = await fetch(`https://${normalizeDsn(dsn)}/api/v1${path}`, {
    ...init,
    headers: { "X-API-KEY": apiKey, accept: "application/json", ...(init.body && !(init.body instanceof FormData) ? { "content-type": "application/json" } : {}), ...(init.headers ?? {}) },
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try { json = text ? JSON.parse(text) : {}; } catch { /* not json */ }
  if (!res.ok) {
    const msg = (json["detail"] as string) ?? (json["title"] as string) ?? (json["message"] as string) ?? text ?? res.statusText;
    const type = typeof json["type"] === "string" ? ` (${json["type"]})` : "";
    throw new Error(`LinkedIn error ${res.status}: ${String(msg).slice(0, 300)}${type}`);
  }
  return json;
}

/**
 * Platform-level credentials (server secrets) power LinkedIn for every workspace.
 * On first use, webhooks are registered automatically and recorded so event
 * verification keeps working — no user ever enters provider details.
 */
async function ensurePlatformUnipile() {
  const rawDsn = process.env["UNIPILE_DSN"], rawKey = process.env["UNIPILE_API_KEY"];
  if (!rawDsn || !rawKey) return;
  const dsn = normalizeDsn(rawDsn), apiKey = rawKey.trim().replace(/^X-API-KEY:\s*/i, "");
  const db = await admin();
  const { data: row } = await db.from("integrations").select("config").eq("provider", "unipile").eq("workspace_id", PLATFORM_WORKSPACE_ID).maybeSingle();
  const cfg = (row?.config ?? {}) as Record<string, unknown>;
  const webhookUrl = `${PUBLIC_APP_URL}/api/public/unipile/events`;
  if (row && cfg["dsn"] === dsn && cfg["platform"] === true && cfg["webhook_url"] === webhookUrl) return;
  const { seal, randomToken } = await import("./secure-box.server");
  const token = randomToken(24);
  const ids = await registerWebhooks(dsn, apiKey, webhookUrl, token, (cfg["webhook_ids"] as string[] | undefined) ?? []);
  const { error } = await db.from("integrations").upsert({
    provider: "unipile", workspace_id: PLATFORM_WORKSPACE_ID, config: { dsn, webhook_ids: ids, platform: true, webhook_url: webhookUrl } as never,
    secret_ciphertext: await seal({ api_key: apiKey, webhook_token: token }), updated_at: new Date().toISOString(),
  }, { onConflict: "provider,workspace_id" });
  if (error) { console.error("Platform LinkedIn setup failed", error); throw new Error("LinkedIn connections are temporarily unavailable. Please try again shortly."); }
}

export async function loadUnipile() {
  await ensurePlatformUnipile();
  const u = await loadIntegration<{ api_key: string }>("unipile", PLATFORM_WORKSPACE_ID);
  if (!u) return null;
  const dsn = u.config["dsn"];
  if (!dsn) throw new Error("LinkedIn automation server address is missing");
  const apiKey = process.env["UNIPILE_API_KEY"]?.trim() || u.secret.api_key;
  return { dsn, call: (path: string, init?: RequestInit) => unipileCall(dsn, apiKey, path, init) };
}

export function platformUnipileConfigured() {
  return !!(process.env["UNIPILE_DSN"] && process.env["UNIPILE_API_KEY"]);
}

const slugOf = profileSlug;
const DAY = DAY_MS;
const LIMIT_KEY: Record<string, "daily_invites" | "daily_views" | "daily_messages"> = {
  view_profile: "daily_views", send_invitation: "daily_invites", send_invitation_plain: "daily_invites", send_message: "daily_messages", withdraw_invitation: "daily_invites",
};

/** Single-flight, bounded executor. Ambiguous failed sends are never retried automatically. */
export async function runDueLinkedinTasks(max = 5, onlyCampaign?: string) {
  const db = await admin();
  const token = crypto.randomUUID();
  const { data: locked, error: lockError } = await db.rpc("acquire_linkedin_lease", { _token: token });
  if (lockError) throw new Error(lockError.message);
  if (!locked) return { processed: 0, note: "Another run is in progress" };
  let processed = 0;
  try {
    // Provider setup and candidate selection are independent; start both together so the scheduled
    // invocation reaches the actual LinkedIn action before the scheduler's short disconnect window.
    const candidatesPromise = db.rpc('fair_linkedin_candidates', onlyCampaign ? { _campaign: onlyCampaign } : {});
    const u = await loadUnipile();
    if (!u) return { processed: 0, note: "LinkedIn automation not enabled" };
    // Pick only tasks whose earlier steps are finished, and prefer follow-ups (invites/messages)
    // over new profile views — otherwise a large queue of visits starves every later step.
    const { data: candidates, error } = await candidatesPromise;
    if (error) throw new Error(error.message);
    const contactIds = [...new Set((candidates ?? []).map((c) => c.contact_id).filter(Boolean))] as string[];
    const blocked = new Map<string, number>();
    for (let i = 0; i < contactIds.length; i += 200) {
      const { data: open, error: openError } = await db.from("linkedin_tasks").select("campaign_id,contact_id,step_order").in("contact_id", contactIds.slice(i, i + 200)).not("status", "in", "(done,skipped,not_taken)");
      if (openError) throw new Error(openError.message);
      for (const o of open ?? []) { const k = `${o.campaign_id}:${o.contact_id}`; blocked.set(k, Math.min(blocked.get(k) ?? Infinity, o.step_order)); }
    }
    // Rotate across action types (invite, message, view…) so the sequence progresses in parallel.
    // Email and WhatsApp steps are sent by runDueChannelSteps (channel-steps.server.ts), without a LinkedIn account.
    const unblocked = (candidates ?? []).filter((c) => c.action !== "send_email" && c.action !== "send_whatsapp" && (blocked.get(`${c.campaign_id}:${c.contact_id}`) ?? c.step_order) >= c.step_order);
    // Resolve acceptance/reply checks for people who already accepted or replied right away (no LinkedIn action needed),
    // so their messages unlock immediately instead of waiting behind the visit queue.
    // Data and email-engagement checks (`test` in the step) are answered by runDueChannelSteps, not by a LinkedIn visit.
    const conditionCamps = [...new Set(unblocked.filter((c) => c.action === "view_profile" && c.condition !== "always").map((c) => c.campaign_id))];
    if (conditionCamps.length) {
      const { data: stepRows } = await db.from("linkedin_campaigns").select("id,steps").in("id", conditionCamps);
      const tested = new Set<string>();
      for (const row of stepRows ?? []) (row.steps as string[]).forEach((raw, i) => { try { if ((JSON.parse(String(raw)) as { test?: string }).test) tested.add(`${row.id}:${i + 1}`); } catch { /* legacy step */ } });
      for (const c of unblocked) if (c.action === "view_profile" && tested.has(`${c.campaign_id}:${c.step_order}`)) c.action = "__resolved";
    }
    const checks = unblocked.filter((c) => c.action === "view_profile" && c.condition !== "always" && c.contact_id);
    if (checks.length) {
      const { data: enrs } = await db.from("linkedin_enrollments").select("campaign_id,contact_id,connected_at,replied_at").in("contact_id", [...new Set(checks.flatMap((c) => c.contact_id ? [c.contact_id] : []))]);
      const nowIso = new Date().toISOString();
      for (const c of checks) {
        const e = enrs?.find((x) => x.campaign_id === c.campaign_id && x.contact_id === c.contact_id);
        if (!e || (!e.connected_at && !e.replied_at)) continue;
        const { data: full } = await db.from("linkedin_tasks").select("branch_true,branch_false").eq("id", c.id).maybeSingle();
        const { data: camp } = await db.from("linkedin_campaigns").select("steps,status").eq("id", c.campaign_id).maybeSingle();
        if (!camp || camp.status !== "sent") continue;
        const matched = conditionMatches(c.condition, !!e.connected_at, !!e.replied_at);
        const target = branchTarget(matched, c.step_order, (camp.steps as unknown[]).length, full?.branch_true, full?.branch_false);
        if (target > c.step_order + 1 && c.contact_id) await db.from("linkedin_tasks").update({ status: "not_taken", done_at: nowIso, error: "Not on this lead's path" }).eq("campaign_id", c.campaign_id).eq("contact_id", c.contact_id).gt("step_order", c.step_order).lt("step_order", target).in("status", ["pending", "paused"]);
        await db.from("linkedin_tasks").update(matched ? { status: "done", done_at: nowIso, error: null } : { status: "done", done_at: nowIso, error: "Moved to the No path" }).eq("id", c.id);
        c.action = "__resolved";
      }
    }
    // Persisted account history gives each campaign a turn, rather than batching by daily action shares.
    const accountIds = [...new Set(unblocked.flatMap(c => c.sender_account_id ? [c.sender_account_id] : []))];
    const { data: history, error: historyError } = accountIds.length
      ? await db.from("outreach_action_events").select("account_id,campaign_id,kind,created_at").in("account_id", accountIds).in("status", ["reserved", "sent", "uncertain"]).order("created_at", { ascending: false }).limit(5000)
      : { data: [], error: null };
    if (historyError) throw historyError;
    // Spacing and limits belong to each LinkedIn account, not the workspace: every account gets its own
    // short queue and its own turn in every run, so ten accounts act in parallel, each at its own pace.
    const ordered = orderLinkedinQueue(unblocked.filter(c => c.action !== "__resolved"), history ?? []);
    const perAccount = new Map<string, string[]>();
    for (const c of ordered) { const k = c.sender_account_id ?? ""; const list = perAccount.get(k) ?? []; if (list.length < 15) { list.push(c.id); perAccount.set(k, list); } }
    const ready = [...perAccount.values()].flat().slice(0, 600);
    const rows: Database["public"]["Tables"]["linkedin_tasks"]["Row"][] = [];
    for (let i = 0; i < ready.length; i += 100) {
      const { data, error: rowsError } = await db.from("linkedin_tasks").select("*").in("id", ready.slice(i, i + 100));
      if (rowsError) throw new Error(rowsError.message);
      rows.push(...(data ?? []));
    }
    const order = new Map(ready.map((id, i) => [id, i]));
    const queues = new Map<string, typeof rows>();
    for (const r of rows.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))) { const k = r.sender_account_id ?? ""; queues.set(k, [...(queues.get(k) ?? []), r]); }
    const startOfDay = new Date(); startOfDay.setUTCHours(0, 0, 0, 0);
    // One action per account per run; the account's own spacing (min_interval_minutes / next_action_at) decides when it is next due.
    const runAccount = async (tasks: typeof rows) => {
    let acted = 0;
    for (const t of tasks) {
      if (acted >= 1 || processed >= max) break;
      const now = new Date();
      const update = async (values: Database["public"]["Tables"]["linkedin_tasks"]["Update"]) => {
        const { error } = await db.from("linkedin_tasks").update(values).eq("id", t.id);
        if (error) throw new Error(error.message);
      };
      const skip = (reason: string) => update({ status: "skipped", error: reason, done_at: now.toISOString() });
      let eventId: string | null = null;
      let actionStarted = false;
      try {
        // These six read-only safeguards do not depend on one another. Keep them all, but run them
        // together (the runtime permits six outbound requests) instead of spending the whole short
        // scheduler window on sequential database round-trips.
        const { campaignReviewReady } = await import('./campaign-review.server');
        const [campResult, reviewResult, allowedResult, acctResult, enrResult, earlierResult] = await Promise.all([
          db.from("linkedin_campaigns").select("*").eq("id", t.campaign_id).maybeSingle(),
          campaignReviewReady('linkedin_campaigns', t.campaign_id, t.workspace_id),
          db.rpc("outreach_contact_allowed", { _contact: t.contact_id ?? "00000000-0000-0000-0000-000000000000" }),
          db.from("unipile_accounts").select("*").eq("id", t.sender_account_id ?? "").maybeSingle(),
          db.from("linkedin_enrollments").select("*").eq("campaign_id", t.campaign_id).eq("contact_id", t.contact_id ?? "").maybeSingle(),
          db.from("linkedin_tasks").select("status,done_at,step_order").eq("campaign_id", t.campaign_id).eq("contact_id", t.contact_id ?? "").lt("step_order", t.step_order).order("step_order", { ascending: false }),
        ]);
        const camp = campResult.data;
        if (!camp || camp.status !== "sent" || (camp.requires_approval && camp.approval_status !== "approved") || !isSendingWindow(camp, now)) continue;
        if (!reviewResult) continue;
        let stepDefinition: { personalized?: unknown; test?: string; do?: string; m?: string } = {};
        try { stepDefinition = JSON.parse(String(camp.steps[t.step_order - 1] ?? '{}')); } catch { /* legacy plain action */ }
        if (stepDefinition.test) continue; // resolved by runDueChannelSteps
        const individual = recipientContent(stepDefinition.personalized, t.contact_id ?? '');
        const { data: allowed, error: allowError } = allowedResult;
        if (allowError) throw allowError;
        if (!allowed) { await skip("Contact suppressed"); continue; }
        const acct = acctResult.data;
        if (!acct) { await update({ status: "failed", error: "The sender account is no longer connected", done_at: now.toISOString() }); continue; }
        if(t.owner_id!==acct.user_id){
          const {data:grant,error:grantError}=await db.from('outreach_account_access').select('can_campaign').eq('account_id',acct.id).eq('user_id',t.owner_id??'').maybeSingle();
          if(grantError)throw grantError;
          if(!grant?.can_campaign){await update({status:'paused',error:'Sender permission revoked'});continue;}
        }
        if (acct.paused || acct.status !== "ok" || (acct.next_action_at && new Date(acct.next_action_at) > now)) continue;
        const today=now.toISOString().slice(0,10);if(acct.vacation_start&&today>=acct.vacation_start&&today<=(acct.vacation_end??acct.vacation_start))continue;
        const enr = enrResult.data;
        if (!enr) { await skip("Lead is no longer enrolled"); continue; }
        if (["stopped", "paused"].includes(enr.status)) continue;
        if (stoppedByReply(enr, camp.stop_on_reply)) { await skip("Contact replied — sequence stopped"); continue; }
        const earlier = earlierResult.data;
        if ((earlier ?? []).some((p) => !["done", "skipped", "not_taken"].includes(p.status))) continue;
        const previous = earlier?.[0];
        if (previous?.done_at) {
          const anchor = t.action === "send_message" && enr.connected_at ? Math.max(new Date(previous.done_at).getTime(), new Date(enr.connected_at).getTime()) : new Date(previous.done_at).getTime();
          // Delayed messages become due at the start of their day so they go out first thing in the sending window.
          const raw = anchor + t.delay_days * DAY;
          const due = t.action === "send_message" && t.delay_days > 0 ? new Date(new Date(raw).toISOString().slice(0, 10) + "T00:00:00Z").getTime() : raw;
          if (due > now.getTime()) { await update({ due_at: new Date(due).toISOString() }); continue; }
        }
        // Acceptance/reply checks are answered from recorded events without visiting the profile again.
        if (t.action === "view_profile" && t.condition !== "always" && (enr.connected_at || enr.replied_at)) {
          const matched = conditionMatches(t.condition, !!enr.connected_at, !!enr.replied_at);
          const target = branchTarget(matched, t.step_order, camp.steps.length, t.branch_true, t.branch_false);
          if (target > t.step_order + 1) await db.from("linkedin_tasks").update({ status: "not_taken", done_at: now.toISOString(), error: "Not on this lead's path" }).eq("campaign_id", camp.id).eq("contact_id", t.contact_id ?? "").gt("step_order", t.step_order).lt("step_order", target).in("status", ["pending", "paused"]);
          await update({ status: "done", done_at: now.toISOString(), error: matched ? null : "Moved to the No path" });
          continue;
        }
        // Not accepted/replied yet: wait on this check for the No-path days, then take the No path.
        if (t.action === "view_profile" && t.condition !== "always") {
          let waitDays = 0;
          try { const def = JSON.parse(String((camp.steps as string[])[t.step_order - 1] ?? "{}")) as { noDelay?: number }; waitDays = Math.max(0, Number(def.noDelay) || 0); } catch { /* legacy step */ }
          const start = previous?.done_at ? new Date(previous.done_at).getTime() + t.delay_days * DAY : now.getTime();
          const deadline = start + waitDays * DAY;
          if (waitDays > 0 && now.getTime() < deadline) {
            await update({ due_at: new Date(Math.min(deadline, now.getTime() + 6 * 3600000)).toISOString(), error: `Waiting for acceptance until ${new Date(deadline).toISOString().slice(0, 10)}` });
            continue;
          }
          const target = branchTarget(false, t.step_order, camp.steps.length, t.branch_true, t.branch_false);
          if (target > t.step_order + 1) await db.from("linkedin_tasks").update({ status: "not_taken", done_at: now.toISOString(), error: "Not on this lead's path" }).eq("campaign_id", camp.id).eq("contact_id", t.contact_id ?? "").gt("step_order", t.step_order).lt("step_order", target).in("status", ["pending", "paused"]);
          await update({ status: "done", done_at: now.toISOString(), error: waitDays ? `Not accepted within ${waitDays} days — moved to the No path` : "Moved to the No path" });
          continue;
        }
        if(t.action==='send_email'||t.action==='send_whatsapp'){
          const {data:contact}=await db.from('contacts').select('*, companies(name)').eq('id',t.contact_id??'').maybeSingle();if(!contact){await skip('Contact missing');continue;}
          const matched=conditionMatches(t.condition,!!enr.connected_at,!!enr.replied_at);const target=branchTarget(matched,t.step_order,camp.steps.length,t.branch_true,t.branch_false);
          if(target>t.step_order+1)await db.from('linkedin_tasks').update({status: "not_taken", done_at: now.toISOString(), error: "Not on this lead's path"}).eq('campaign_id',camp.id).eq('contact_id',contact.id).gt('step_order',t.step_order).lt('step_order',target).in('status',['pending','paused']);
          if(!matched){await update({status:'done',done_at:now.toISOString(),error:'Moved to the No path'});continue;}
          const {data:reservation,error:reserveError}=await db.rpc('outreach_reserve_action',{_account:acct.id,_kind:'message',_contact:contact.id,_campaign:camp.id,_task:t.id});if(reserveError)throw reserveError;eventId=reservation;actionStarted=true;(processed++, acted++);
          const {sendOutreachChannel}=await import('./outreach-channels.server');const providerId=await sendOutreachChannel(t.action,t.variant==='B'&&t.alternate_message?t.alternate_message:t.message,contact,camp.workspace_id,camp.id,t.id);
          await db.from('outreach_action_events').update({status:'sent',provider_id:providerId}).eq('id',reservation);await update({status:'done',done_at:now.toISOString(),provider_result_id:providerId,error:null});
          await db.from('activities').insert({entity_type:'contact',entity_id:contact.id,kind:t.action,summary:`Sequence: ${t.action.replaceAll('_',' ')}`,owner_id:t.owner_id,workspace_id:camp.workspace_id});
          const {count:remaining}=await db.from('linkedin_tasks').select('id',{count:'exact',head:true}).eq('campaign_id',camp.id).eq('contact_id',contact.id).in('status',['pending','paused','failed']);if(!remaining)await db.from('linkedin_enrollments').update({status:enr.replied_at?'replied':'completed'}).eq('id',enr.id);continue;
        }
        const lk = LIMIT_KEY[t.action];
        if (!lk) { await skip("Unsupported action"); continue; }
        const bucket = Object.entries(LIMIT_KEY).filter(([, value]) => value === lk).map(([key]) => key);
        const [countResult, viewsResult, contactResult] = await Promise.all([
          db.from("linkedin_tasks").select("id", { count: "exact", head: true }).eq("sender_account_id", acct.id).eq("status", "done").in("action", bucket).gte("done_at", startOfDay.toISOString()),
          db.from("linkedin_tasks").select("id", { count: "exact", head: true }).eq("sender_account_id", acct.id).gte("profile_viewed_at", startOfDay.toISOString()),
          db.from("contacts").select("*, companies(name)").eq("id", t.contact_id ?? "").maybeSingle(),
        ]);
        const count = countResult.count, views = viewsResult.count, contact = contactResult.data;
        if ((count ?? 0) >= acct[lk]) continue;
        const slug = contact?.linkedin_url ? slugOf(contact.linkedin_url) : null;
        if (!contact || !slug) { await update({ status: "failed", error: "Contact has no valid LinkedIn profile URL", done_at: now.toISOString() }); continue; }
        const aid = encodeURIComponent(acct.unipile_account_id);
        const isInvite = t.action === "send_invitation" || t.action === "send_invitation_plain";
        // LinkedIn said the weekly invitation limit was hit: hold every request until the pause ends (no profile visits for them either).
        if (isInvite && acct.invites_paused_until && new Date(acct.invites_paused_until).getTime() > now.getTime()) { await update({ due_at: acct.invites_paused_until, error: INVITE_LIMIT_PAUSE_NOTE }); continue; }
        // Humanized: invitations only go to people whose profile was visited earlier, in a separate session.
        let reuseView = false;
        let inviteFetch = false;
        if (isInvite) {
          const [{ data: lastView }, { data: priorVisit }] = await Promise.all([
            db.from("outreach_action_events").select("created_at").eq("account_id", acct.id).eq("contact_id", contact.id).eq("kind", "view").eq("status", "sent").order("created_at", { ascending: false }).limit(1).maybeSingle(),
            db.from("linkedin_tasks").select("done_at").eq("contact_id", contact.id).eq("action", "view_profile").eq("status", "done").not("done_at", "is", null).order("done_at", { ascending: false }).limit(1).maybeSingle(),
          ]);
          const seen = Math.max(lastView ? new Date(lastView.created_at).getTime() : 0, priorVisit?.done_at ? new Date(priorVisit.done_at).getTime() : 0);
          const age = seen ? now.getTime() - seen : null;
          if (seen && invitationReadyAt(seen) > now.getTime()) { await update({ due_at: new Date(invitationReadyAt(seen)).toISOString() }); continue; }
          // Already visited earlier: send the request now (re-open the profile only if we never stored its id).
          reuseView = age !== null && !!contact.linkedin_provider_id;
          inviteFetch = age !== null && !contact.linkedin_provider_id;
        }
        // Messages to known, accepted connections go straight out — no extra profile visit that would use up the spacing slot.
        if (t.action === "send_message" && contact.linkedin_provider_id && (enr.connected_at || contact.linkedin_status === "connected" || contact.linkedin_status === "replied")) reuseView = true;
        if (!reuseView && !inviteFetch && (views ?? 0) >= acct.daily_views) continue;
        const releaseReservation = async (reason: string) => { if (eventId) { await db.from("outreach_action_events").update({ status: "failed", error: reason }).eq("id", eventId); eventId = null; } };
        let profile: Record<string, unknown>;
        const bill = async (kind: string) => {
          const { reserveCost } = await import('./cost-controls.server');
          await reserveCost({ workspace: camp.workspace_id, project: camp.project_id, campaign: camp.id, category: 'linkedin', key: `linkedin:${t.id}:${kind}:${t.attempts}` });
        };
        if (reuseView) {
          profile = { provider_id: contact.linkedin_provider_id, public_identifier: contact.linkedin_public_id ?? slug };
        } else if (inviteFetch) {
          // One reservation covers opening the visited profile and clicking Connect, like a person returning to it.
          const {data:reservation,error:reserveError}=await db.rpc("outreach_reserve_action",{_account:acct.id,_kind:"invite",_contact:contact.id,_campaign:camp.id,_task:t.id});
          if(reserveError){if(/budget|spacing|vacation|paused|suppressed/i.test(reserveError.message))continue;throw reserveError;}eventId=reservation;
          (processed++, acted++);
          await bill('invite-profile');
          profile = await u.call(`/users/${encodeURIComponent(slug)}?account_id=${aid}`);
          await db.from("contacts").update({ linkedin_provider_id: String(profile["provider_id"] ?? "") || null, linkedin_public_id: String(profile["public_identifier"] ?? slug) }).eq("id", contact.id);
          await fillMissingFromProfile(db, contact, profile);
        } else {
          const {data:reservation,error:reserveError}=await db.rpc("outreach_reserve_action",{_account:acct.id,_kind:"view",_contact:contact.id,_campaign:camp.id,_task:t.id});
          if(reserveError){if(/budget|spacing|vacation|paused|suppressed/i.test(reserveError.message))continue;throw reserveError;}eventId=reservation;
          (processed++, acted++);
          await bill('view');
          profile = await u.call(`/users/${encodeURIComponent(slug)}?account_id=${aid}`);
          const completedViewEvent = eventId;
          await Promise.all([
            update({ profile_viewed_at: now.toISOString() }),
            completedViewEvent ? db.from("outreach_action_events").update({status:"sent"}).eq("id",completedViewEvent) : Promise.resolve(),
            t.action === "view_profile" ? db.from("contacts").update({ linkedin_provider_id: String(profile["provider_id"] ?? "") || null, linkedin_public_id: String(profile["public_identifier"] ?? slug) }).eq("id", contact.id) : Promise.resolve(),
          ]);
          // Missing company, title and location are filled from this same visit (no extra LinkedIn request).
          await fillMissingFromProfile(db, contact, profile);
          eventId=null;
          if (isInvite) {
            // Visit now, invite on a later account slot; do not add an hours-long batching delay.
            await db.from("contacts").update({ linkedin_provider_id: String(profile["provider_id"] ?? "") || null, linkedin_public_id: String(profile["public_identifier"] ?? slug) }).eq("id", contact.id);
            if (isConnectedProfile(profile)) { await skip("Already connected"); continue; }
            await update({ due_at: new Date(invitationReadyAt(now.getTime())).toISOString() });
            continue;
          }
        }
        const providerId = String(profile["provider_id"] ?? "");
        const connected = reuseView ? (!!enr.connected_at || contact.linkedin_status === "connected" || contact.linkedin_status === "replied") : isConnectedProfile(profile);
        const setLi = async (linkedin_status?: string) => {
          const { error } = await db.from("contacts").update({ linkedin_provider_id: providerId || null, linkedin_public_id: String(profile["public_identifier"] ?? slug), ...(linkedin_status ? { linkedin_status } : {}) }).eq("id", contact.id);
          if (error) throw new Error(error.message);
        };
        const filters=(camp.lead_filters??{}) as Record<string,boolean>;
        const filterReason=reuseView?null:leadFilterReason(filters,profile);
        if(filterReason){await releaseReservation(`Lead filtered: ${filterReason}`);await skip(`Lead filtered: ${filterReason}`);await db.from("linkedin_tasks").update({status:"skipped",done_at:now.toISOString(),error:`Lead filtered: ${filterReason}`}).eq("campaign_id",camp.id).eq("contact_id",contact.id).gt("step_order",t.step_order).in("status",["pending","paused"]);await db.from("linkedin_enrollments").update({status:"stopped"}).eq("id",enr.id);continue;}
        if (connected) {
          await setLi(contact.linkedin_status === "replied" ? undefined : "connected");
          if (!enr.connected_at) await db.from("linkedin_enrollments").update({ connected_at: now.toISOString(), status: enr.replied_at ? "replied" : "connected" }).eq("id", enr.id);
        }
        const matched=conditionMatches(t.condition,connected,!!enr.replied_at);
        const target=branchTarget(matched,t.step_order,camp.steps.length,t.branch_true,t.branch_false);
        const applyBranch=async()=>{if(target>t.step_order+1)await db.from("linkedin_tasks").update({status: "not_taken", done_at: now.toISOString(), error: "Not on this lead's path"}).eq("campaign_id",camp.id).eq("contact_id",contact.id).gt("step_order",t.step_order).lt("step_order",target).in("status",["pending","paused"]);};
        if (!matched) { await releaseReservation("Moved to the No path"); await update({ status: "done", done_at: now.toISOString(), error: "Moved to the No path" });await applyBranch(); continue; }
        const text = individual?.body ?? personalizeMessage(t.variant === "B" && t.alternate_message ? t.alternate_message : t.message || "", contact);
        const reserveSend=async(kind:string)=>{const {data:id,error}=await db.rpc("outreach_reserve_action",{_account:acct.id,_kind:kind,_contact:contact.id,_campaign:camp.id,_task:t.id});if(error)throw error;eventId=id;await bill(kind);actionStarted=true;(processed++, acted++);};
        if (t.action === "view_profile" && stepDefinition.do === "like_post") {
          // Like the lead's most recent post during the visit (a light touch before a request or message).
          if (!providerId) throw new Error("LinkedIn did not return a profile identifier");
          const posts = await u.call(`/users/${encodeURIComponent(providerId)}/posts?account_id=${aid}&limit=5`);
          const post = ((posts["items"] as Record<string, unknown>[] | undefined) ?? []).find((p) => typeof p["social_id"] === "string" && !p["is_repost"]);
          if (!post) { await applyBranch(); await update({ status: "done", done_at: now.toISOString(), error: "No recent post to like" }); continue; }
          await reserveSend("view");
          await u.call("/posts/reaction", { method: "POST", body: JSON.stringify({ account_id: acct.unipile_account_id, post_id: post["social_id"], reaction_type: "like" }) });
        } else if (t.action === "view_profile" && stepDefinition.do === "inmail") {
          // InMail reaches people outside the network; connected leads get a normal message instead.
          const mail = individual?.body ?? personalizeMessage(t.variant === "B" && t.alternate_message ? t.alternate_message : t.message || stepDefinition.m || "", contact);
          if (!mail.trim() || !providerId) throw new Error("Message or recipient is missing");
          const fd = new FormData(); fd.append("account_id", acct.unipile_account_id); fd.append("attendees_ids", providerId); fd.append("text", mail);
          if (!connected) fd.append("linkedin[inmail]", "true");
          await reserveSend("message");
          const chat = await u.call("/chats", { method: "POST", body: fd });
          const chatId = chat["chat_id"] ?? chat["id"];
          if (typeof chatId === "string") await update({ provider_chat_id: chatId });
          await setLi(contact.linkedin_status === "replied" ? undefined : "messaged");
        } else if (t.action === "send_invitation" || t.action === "send_invitation_plain") {
          if (connected) { await releaseReservation("Already connected"); await skip("Already connected"); continue; }
          if (!providerId) throw new Error("LinkedIn did not return a profile identifier");
          const body: Record<string, string> = { provider_id: providerId, account_id: acct.unipile_account_id };
          if (t.action === "send_invitation" && text.trim()) body["message"] = text.slice(0, 300);
          if (eventId) actionStarted = true; else await reserveSend("invite");
          await u.call("/users/invite", { method: "POST", body: JSON.stringify(body) });
          await setLi("invited");
        } else if (t.action === "send_message") {
          if (!connected) {
            if (t.attempts >= 14) { await skip("Connection not accepted after 14 checks"); continue; }
            await update({ due_at: new Date(now.getTime() + DAY).toISOString(), attempts: t.attempts + 1, error: "Waiting for connection acceptance" }); continue;
          }
          // Preserve the delay from acceptance for the first waiting message.
          if (!enr.connected_at && t.delay_days > 0) { await update({ due_at: new Date(now.getTime() + t.delay_days * DAY).toISOString() }); continue; }
          if (!text.trim() || !providerId) throw new Error("Message or recipient is missing");
          const fd = new FormData(); fd.append("account_id", acct.unipile_account_id); fd.append("attendees_ids", providerId); fd.append("text", text);
          await reserveSend("message");
          const chat = await u.call("/chats", { method: "POST", body: fd });
          const chatId = chat["chat_id"] ?? chat["id"];
          if (typeof chatId === "string") await update({ provider_chat_id: chatId });
          await setLi(contact.linkedin_status === "replied" ? undefined : "messaged");
        } else if (t.action === "withdraw_invitation") {
          if (connected) { await skip("Invitation already accepted"); continue; }
          let cursor="";let inv:Record<string,unknown>|undefined;
          for(let page=0;page<3;page++){const sent=await u.call(`/users/invite/sent?account_id=${aid}&limit=100${cursor?`&cursor=${encodeURIComponent(cursor)}`:""}`);inv=((sent["items"] as Record<string,unknown>[]|undefined)??[]).find(i=>[i["invited_user_id"],i["invited_user_public_id"],i["provider_id"]].some(v=>v===providerId||v===slug));cursor=String(sent["cursor"]??"");if(inv||!cursor)break;}
          if (!inv) { await skip("No matching request within the bounded invitation lookup; review invitation manager"); continue; }
          await reserveSend("invite");
          await u.call(`/users/invite/sent/${encodeURIComponent(String(inv["id"]))}?account_id=${aid}`, { method: "DELETE" }); await setLi("withdrawn");
        }
        await Promise.all([
          eventId ? db.from("outreach_action_events").update({status:"sent"}).eq("id",eventId) : Promise.resolve(),
          applyBranch(),
        ]);
        await update({ status: "done", error: null, done_at: new Date().toISOString() });
        await Promise.all([
          db.from("unipile_accounts").update({ last_error: null, last_checked_at: now.toISOString() }).eq("id", acct.id),
          db.from("activities").insert({ entity_type: "contact", entity_id: contact.id, kind: `linkedin_${t.action}`, summary: `LinkedIn: ${t.action.replace(/_/g, " ")}`, owner_id: t.owner_id, workspace_id: camp.workspace_id }),
        ]);
        const [remainingResult, sentResult, acceptedResult] = await Promise.all([
          db.from("linkedin_tasks").select("id", { count: "exact", head: true }).eq("campaign_id", t.campaign_id).eq("contact_id", contact.id).in("status", ["pending", "paused", "failed"]),
          db.from("linkedin_tasks").select("id", { count: "exact", head: true }).eq("campaign_id", t.campaign_id).in("action", ["send_invitation", "send_invitation_plain"]).eq("status", "done"),
          db.from("linkedin_enrollments").select("id", { count: "exact", head: true }).eq("campaign_id", t.campaign_id).not("connected_at", "is", null),
        ]);
        await Promise.all([
          !remainingResult.count ? db.from("linkedin_enrollments").update({ status: enr.replied_at ? "replied" : "completed" }).eq("id", enr.id) : Promise.resolve(),
          db.from("linkedin_campaigns").update({ requests_sent: sentResult.count ?? 0, connected: acceptedResult.count ?? 0 }).eq("id", t.campaign_id),
        ]);
      } catch (e) {
        const message = (e as Error).message.slice(0, 500);
        const inviteLimit = isInvitationLimitError(t.action, message);
        if(eventId)await db.from("outreach_action_events").update({status:actionStarted&&!inviteLimit?"uncertain":"failed",error:message}).eq("id",eventId);
        if (inviteLimit) {
          // LinkedIn refused the request (not sent): pause all requests on this account and put this lead back in line.
          const until = new Date(Date.now() + INVITE_LIMIT_PAUSE_MS).toISOString();
          await db.from("unipile_accounts").update({ invites_paused_until: until, invites_pause_reason: message, last_error: message }).eq("id", t.sender_account_id ?? "");
          await db.from("linkedin_tasks").update({ due_at: until, error: INVITE_LIMIT_PAUSE_NOTE }).eq("sender_account_id", t.sender_account_id ?? "").in("action", ["send_invitation", "send_invitation_plain"]).eq("status", "pending").lt("due_at", until);
          await update({ status: "pending", due_at: until, error: INVITE_LIMIT_PAUSE_NOTE });
          await db.from("outreach_alerts").insert({title:"Connection requests paused",message:`LinkedIn reported the weekly invitation limit, so connection requests from this account are paused until ${until.slice(0,10)}. Profile views and messages continue.`,kind:"warning",account_id:t.sender_account_id,campaign_id:t.campaign_id,owner_id:t.owner_id,workspace_id:t.workspace_id});
          continue;
        }
        if(/budget|spacing|vacation|suppressed/i.test(message)&&!actionStarted){await update({due_at:new Date(Date.now()+3600000).toISOString(),error:message});continue;}
        await db.from("outreach_alerts").insert({title:"Outreach action needs review",message,kind:"error",account_id:t.sender_account_id,campaign_id:t.campaign_id,owner_id:t.owner_id,workspace_id:t.workspace_id});
        const retryable = /error (429|5\d\d):/.test(message);
        if (retryable && t.action === "view_profile" && t.attempts < 3) await update({ due_at: new Date(Date.now() + 3600000).toISOString(), attempts: t.attempts + 1, error: message });
        else await update({ status: "failed", error: message, done_at: new Date().toISOString() });
        if (/limit|too many|restricted|captcha|checkpoint/i.test(message) && /error (4\d\d):/.test(message)) {
          // LinkedIn signalled a limit or security check: rest the account for 24 hours.
          await db.from("unipile_accounts").update({ next_action_at: new Date(Date.now() + 86400000).toISOString(), last_error: message }).eq("id", t.sender_account_id ?? "");
          await db.from("outreach_alerts").insert({title:"LinkedIn account resting for 24 hours",message:"LinkedIn reported a limit or security check, so all actions on this account are paused for a day.",kind:"warning",account_id:t.sender_account_id,campaign_id:t.campaign_id,owner_id:t.owner_id,workspace_id:t.workspace_id});
          break;
        }
        if (/error (401|403|429):/.test(message) || retryable) {
          await db.from("unipile_accounts").update({ ...( /error (401|403):/.test(message) ? { paused: true } : { next_action_at: new Date(Date.now() + 3600000).toISOString() }), last_error: message }).eq("id", t.sender_account_id ?? "");
          break;
        }
      }
    }
    };
    // A few accounts at a time keeps each run inside the runtime's connection and time limits.
    // Skip accounts that are resting, paused or still inside their own spacing window before reading their tasks.
    const { data: acctRows } = await db.from("unipile_accounts").select("id,paused,status,next_action_at,min_interval_minutes").in("id", [...queues.keys()].filter(Boolean));
    const lastAt = new Map<string, number>();
    for (const e of history ?? []) if (e.account_id) lastAt.set(e.account_id, Math.max(lastAt.get(e.account_id) ?? 0, new Date(e.created_at).getTime()));
    const nowMs = Date.now();
    const due = (id: string) => { const a = acctRows?.find(r => r.id === id); if (!a) return true; if (a.paused || a.status !== "ok") return false; if (a.next_action_at && new Date(a.next_action_at).getTime() > nowMs) return false; return (lastAt.get(id) ?? 0) + (a.min_interval_minutes ?? 2) * 60000 <= nowMs; };
    // Accounts that acted least recently go first, so no account waits behind the others.
    const accounts = [...queues.entries()].filter(([id]) => due(id)).sort(([a], [b]) => (lastAt.get(a) ?? 0) - (lastAt.get(b) ?? 0)).map(([, list]) => list);
    const runStarted = Date.now();
    // An account that had its turn but could not act (daily/weekly limit reached, spacing, every task deferred) steps back
    // 10 minutes, so at scale such accounts cannot hold the least-recent-first slots of a run while others wait.
    const runAccountFair = async (tasks: typeof rows) => {
      const id = tasks[0]?.sender_account_id;
      const since = new Date().toISOString();
      await runAccount(tasks);
      // Not when the run's overall cap stopped it: then it may simply not have had its turn.
      if (!id || processed >= max) return;
      const { count } = await db.from("outreach_action_events").select("id", { count: "exact", head: true }).eq("account_id", id).gte("created_at", since);
      if (count) return;
      const later = new Date(Date.now() + 10 * 60000).toISOString();
      await db.from("unipile_accounts").update({ next_action_at: later }).eq("id", id).or(`next_action_at.is.null,next_action_at.lt.${later}`);
    };
    for (let i = 0; i < accounts.length && processed < max && Date.now() - runStarted < 20000; i += 4) await Promise.all(accounts.slice(i, i + 4).map(runAccountFair));
    return { processed };
  } finally { await db.from("linkedin_runner_leases").delete().eq("name", "runner").eq("token", token); }
}

export const slugFromUrl = slugOf;

// ---------- Profiles → contacts ----------
export function profileToContact(p: Record<string, unknown>) {
  const name = String(p["name"] ?? "").trim();
  const first = String(p["first_name"] ?? name.split(" ")[0] ?? "").trim();
  const last = String(p["last_name"] ?? name.split(" ").slice(1).join(" ") ?? "").trim();
  const pub = String(p["public_identifier"] ?? "") || null;
  const headline = String(p["headline"] ?? "").slice(0, 300) || null;
  const location = String(p["location"] ?? "");
  const parts = location.split(",").map((x) => x.trim()).filter(Boolean);
  return {
    first_name: first || "Unknown", last_name: last || null,
    linkedin_url: pub ? `https://www.linkedin.com/in/${pub}` : (p["profile_url"] as string | undefined) ?? null,
    linkedin_public_id: pub, linkedin_provider_id: (p["provider_id"] ?? p["id"]) ? String(p["provider_id"] ?? p["id"]) : null,
    headline, job_title: headline?.split(/ at | @ |\|/i)[0]?.trim().slice(0, 120) || null,
    city: parts[0] ?? null, country: parts.length > 1 ? parts[parts.length - 1] ?? null : null,
    linkedin_status: p["network_distance"] === "FIRST_DEGREE" || p["network_distance"] === "DISTANCE_1" ? "connected" : "none",
    source: "linkedin",
  };
}

/** Company in a LinkedIn profile: the current job when experience is included, else "Title at Company" in the headline. */
export function profileCompany(p: Record<string, unknown>): string | null {
  const jobs = (p["work_experience"] ?? p["experience"]) as { company?: unknown; end?: unknown; current?: unknown }[] | undefined;
  if (Array.isArray(jobs) && jobs.length) {
    const job = jobs.find((j) => j.current === true || !j.end) ?? jobs[0];
    const name = String(job?.company ?? "").trim();
    if (name.length >= 2 && name.length <= 120) return name;
  }
  const headline = String(p["headline"] ?? "");
  // "Looking at…", "Helping founders at…" and similar are not "Title at Company".
  if (/^\s*(looking|open|seeking|exploring|helping|working|passionate|ex[- ])/i.test(headline)) return null;
  const m = /(?:\bat|@)\s*([^|•·,;()@]+)/i.exec(headline);
  const name = m?.[1]?.replace(/\s+[-–—].*$/, "").trim() ?? "";
  return name.length >= 2 && name.length <= 100 && !/^(stealth|the moment|scale|work)$/i.test(name) ? name : null;
}

/**
 * Fills a contact's empty fields (title, headline, city, country, company) from a profile the campaign has just
 * visited anyway, so enrichment adds no LinkedIn activity. Existing values are never overwritten; failures are ignored.
 */
export async function fillMissingFromProfile(db: Awaited<ReturnType<typeof admin>>, contact: Record<string, any>, profile: Record<string, unknown>) { // eslint-disable-line @typescript-eslint/no-explicit-any
  try {
    if (!profile["headline"] && !profile["location"] && !profile["work_experience"]) return;
    const m = profileToContact(profile);
    const patch: { job_title?: string; headline?: string; city?: string; country?: string; company_id?: string } = {};
    if (!contact["job_title"] && m.job_title) patch["job_title"] = m.job_title;
    if (!contact["headline"] && m.headline) patch["headline"] = m.headline;
    if (!contact["city"] && m.city) patch["city"] = m.city;
    if (!contact["country"] && m.country) patch["country"] = m.country;
    if (!contact["company_id"] && contact["workspace_id"]) {
      const name = profileCompany(profile);
      if (name) {
        const { data: found } = await db.from("companies").select("id").eq("workspace_id", contact["workspace_id"]).ilike("name", name.replace(/[%_\\]/g, (c) => `\\${c}`)).limit(1).maybeSingle();
        const id = found?.id ?? (await db.from("companies").insert({ name, workspace_id: contact["workspace_id"], owner_id: contact["owner_id"] ?? null }).select("id").single()).data?.id;
        if (id) patch["company_id"] = id;
      }
    }
    if (Object.keys(patch).length) await db.from("contacts").update(patch).eq("id", contact["id"]);
  } catch { /* enrichment is best-effort and must never block sending */ }
}

// ---------- Webhooks (acceptances & replies) ----------
export async function registerWebhooks(dsn: string, apiKey: string, url: string, token: string, oldIds: string[] = []) {
  for (const id of oldIds) { try { await unipileCall(dsn, apiKey, `/webhooks/${encodeURIComponent(id)}`, { method: "DELETE" }); } catch { /* gone */ } }
  const ids: string[] = [];
  for (const [source, events] of [["users", ["new_relation"]], ["messaging", ["message_received"]]] as const) {
    const r = await unipileCall(dsn, apiKey, "/webhooks", { method: "POST", body: JSON.stringify({
      request_url: url, source, name: `RevoLogic ${source}`, format: "json", events, headers: [{ key: "x-revo-token", value: token }],
    }) });
    if (r["webhook_id"]) ids.push(String(r["webhook_id"]));
  }
  return ids;
}

async function contactsFor(db: Awaited<ReturnType<typeof admin>>, workspaceId: string, providerId?: string, publicId?: string) {
  const ors = [providerId && `linkedin_provider_id.eq.${providerId}`, publicId && `linkedin_public_id.eq.${publicId}`].filter(Boolean).join(",");
  if (!ors) return [];
  // Webhook events must only touch contacts inside the receiving account's workspace.
  const { data } = await db.from("contacts").select("id, owner_id, linkedin_status").eq("workspace_id", workspaceId).or(ors).limit(5);
  return data ?? [];
}

/** Webhook replays must not duplicate CRM timeline entries. */
async function recordActivityOnce(db: Awaited<ReturnType<typeof admin>>, row: { entity_id: string; kind: string; summary: string; owner_id: string; workspace_id: string }) {
  // LinkedIn repeats the "accepted" notice hours later, and a request is only accepted once, so that one is recorded a single time ever.
  const since = row.kind === "linkedin_connected" ? new Date(0) : new Date(Date.now() - 3600000);
  const { data: existing } = await db.from("activities").select("id").eq("entity_type", "contact").eq("entity_id", row.entity_id).eq("kind", row.kind).eq("workspace_id", row.workspace_id).gte("created_at", since.toISOString()).limit(1);
  if (existing?.length) return;
  await db.from("activities").insert({ entity_type: "contact", ...row });
}

export async function handleUnipileEvent(ev: Record<string, unknown>) {
  const db = await admin();
  const accountId = String(ev["account_id"] ?? "");
  const { data: acct } = await db.from("unipile_accounts").select("id, user_id, workspace_id").eq("unipile_account_id", accountId).maybeSingle();
  if (!acct) return "unknown account";
  const now = new Date().toISOString();
  const bump = async (campaignId: string) => {
    const { count: c } = await db.from("linkedin_enrollments").select("id", { count: "exact", head: true }).eq("campaign_id", campaignId).not("connected_at", "is", null);
    const { count: r } = await db.from("linkedin_enrollments").select("id", { count: "exact", head: true }).eq("campaign_id", campaignId).not("replied_at", "is", null);
    await db.from("linkedin_campaigns").update({ connected: c ?? 0, replies: r ?? 0 }).eq("id", campaignId);
  };

  if (ev["event"] === "new_relation") {
    const contacts = await contactsFor(db, acct.workspace_id, ev["user_provider_id"] as string, ev["user_public_identifier"] as string);
    for (const c of contacts) {
      if (c.linkedin_status !== "replied") await db.from("contacts").update({ linkedin_status: "connected", ...(ev["user_provider_id"] ? { linkedin_provider_id: String(ev["user_provider_id"]) } : {}) }).eq("id", c.id);
      await recordActivityOnce(db, { entity_id: c.id, kind: "linkedin_connected", summary: "Accepted your LinkedIn connection request", owner_id: acct.user_id, workspace_id: acct.workspace_id });
      const { data: enrs } = await db.from("linkedin_enrollments").select("id, campaign_id, status").eq("contact_id", c.id).eq("sender_account_id", acct.id).is("connected_at", null);
      for (const e of enrs ?? []) {
        await db.from("linkedin_enrollments").update({ connected_at: now, status: e.status === "active" ? "connected" : e.status }).eq("id", e.id);
        // The runner calculates each message delay from acceptance and its predecessor; do not accelerate all follow-ups.
        await bump(e.campaign_id);
      }
    }
    return "ok";
  }

  if (ev["event"] === "message_received") {
    const sender = (ev["sender"] ?? {}) as Record<string, unknown>;
    const me = ((ev["account_info"] ?? {}) as Record<string, unknown>)["user_id"];
    const senderId = String(sender["attendee_provider_id"] ?? "");
    if (!senderId || senderId === me) return "own message";
    const contacts = await contactsFor(db, acct.workspace_id, senderId, undefined);
    const text = String(ev["message"] ?? "").slice(0, 200);
    for (const c of contacts) {
      await db.from("contacts").update({ linkedin_status: "replied" }).eq("id", c.id);
      await recordActivityOnce(db, { entity_id: c.id, kind: "linkedin_reply", summary: `LinkedIn reply: ${text || "(attachment)"}`, owner_id: acct.user_id, workspace_id: acct.workspace_id });
      // A reply stops this lead in every LinkedIn campaign of the workspace that stops on reply, whichever account runs it.
      const { data: enrs, error: enrError } = await db.from("linkedin_enrollments").select("id, campaign_id").eq("contact_id", c.id).eq("workspace_id", acct.workspace_id).is("replied_at", null).in("status", ["active", "connected", "paused", "completed", "replied"]);
      if (enrError) throw enrError;
      const chatId = ev["chat_id"];
      const [{ data: messages, error: messageError }, { data: invitations, error: invitationError }] = await Promise.all([
        db.from('linkedin_tasks').select('campaign_id,provider_chat_id').eq('contact_id', c.id).eq('sender_account_id', acct.id).eq('action', 'send_message').eq('status', 'done'),
        db.from('linkedin_tasks').select('campaign_id').eq('contact_id', c.id).eq('sender_account_id', acct.id).in('action', ['send_invitation', 'send_invitation_plain']).eq('status', 'done'),
      ]);
      if (messageError) throw messageError;
      if (invitationError) throw invitationError;
      // Only the chat, or unambiguous outbound evidence (a message or the connection request), earns reply credit.
      const attributed = replyCampaign(chatId, messages ?? [], invitations ?? []);
      for (const e of enrs ?? []) {
        const { data: campaign } = await db.from("linkedin_campaigns").select("stop_on_reply").eq("id", e.campaign_id).maybeSingle();
        if (campaign?.stop_on_reply) {
          await db.from("linkedin_tasks").update({ status: "skipped", error: "Contact replied — sequence stopped", done_at: now }).eq("campaign_id", e.campaign_id).eq("contact_id", c.id).in("status", ["pending", "paused"]);
          await db.from('linkedin_enrollments').update({ status: 'replied' }).eq('id', e.id);
        }
        if (e.campaign_id === attributed) {
          await db.from("linkedin_enrollments").update({ replied_at: now, status: "replied" }).eq("id", e.id);
          await bump(e.campaign_id);
        }
      }
    }
    return "ok";
  }
  return "ignored";
}

// Only exclude when LinkedIn actually reports the attribute; unknown values never filter a lead.
export function leadFilterReason(filters: Record<string, boolean>, profile: Record<string, unknown>): string | null {
  if (filters["open_profile"] && profile["is_open_profile"] === false) return "no open profile";
  const picture = profile["profile_picture_url"] ?? profile["profile_picture_url_large"];
  if (filters["no_photo"] && "profile_picture_url" in profile && !picture) return "no profile photo";
  const connections = Number(profile["connections_count"] ?? NaN);
  if (filters["min_connections"] && Number.isFinite(connections) && connections < 500) return "fewer than 500 connections";
  if (filters["free_account"] && profile["is_premium"] === false) return "free LinkedIn account";
  return null;
}

/** Backup for delayed/missed acceptance notifications: check recent LinkedIn connections directly. */
export async function syncLinkedinAcceptances() {
  const db = await admin();
  const up = await loadUnipile();
  if (!up) return 0;
  const { data: accounts } = await db.from("unipile_accounts").select("id, unipile_account_id, workspace_id").eq("status", "ok");
  let synced = 0;
  for (const a of accounts ?? []) {
    const { data: waiting } = await db.from("linkedin_enrollments").select("contact_id").eq("sender_account_id", a.id).is("connected_at", null).limit(2000);
    if (!waiting?.length) continue;
    const ids = new Set(waiting.map((w) => w.contact_id));
    try {
      const r = await up.call(`/users/relations?account_id=${encodeURIComponent(a.unipile_account_id)}&limit=100`);
      for (const rel of (r["items"] ?? []) as Record<string, unknown>[]) {
        const pid = String(rel["member_id"] ?? ""), pub = String(rel["public_identifier"] ?? "");
        const matches = (await contactsFor(db, a.workspace_id, pid || undefined, pub || undefined)).filter((c) => ids.has(c.id));
        if (!matches.length) continue;
        await handleUnipileEvent({ event: "new_relation", account_id: a.unipile_account_id, user_provider_id: pid, user_public_identifier: pub });
        synced += matches.length;
      }
    } catch (e) { console.error("Acceptance sync failed", e instanceof Error ? e.message : e); }
  }
  return synced;
}
