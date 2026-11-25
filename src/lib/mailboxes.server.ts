// Sales sequences: 1:1 emails sent from each teammate's own connected mailbox (server only).
import { contactReplied, ReconnectNeeded, sendFromMailbox, type MailboxRow } from "./mail-senders.server";
import { recipientContent, type PersonalizedContent } from './personalized-outreach';
import { mailboxProjectAllowed } from './agency-rules';

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export type SeqStep = { type: "email" | "call" | "linkedin_task" | "task"; delay_days: number; subject?: string; body?: string; new_thread?: boolean; title?: string; personalized?: PersonalizedContent };
export type SeqSettings = { start_hour: number; end_hour: number; days: number[]; tz: string; stop_on_reply: boolean };

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
export function fillTokens(text: string, c: Record<string, unknown>, sender?: { name?: string; signature?: string }, html = false) {
  const out = text.replace(/\{\{\s*(first_name|last_name|job_title|city|country|email|company|sender_name)\s*\}\}/g, (_m, k: string) => {
    const v = k === "sender_name" ? sender?.name ?? "" : k === "company" ? String((c["company_name"] as string) ?? "") : String(c[k] ?? "");
    return html ? esc(v) : v;
  });
  return out;
}

function toHtml(body: string, signature: string) {
  const isHtml = /<\w+[^>]*>/.test(body);
  const main = isHtml ? body : esc(body).replace(/\n/g, "<br>");
  const sig = signature ? `<br><br>${/<\w+[^>]*>/.test(signature) ? signature : esc(signature).replace(/\n/g, "<br>")}` : "";
  return `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5">${main}${sig}</div>`;
}

function localParts(tz: string, d = new Date()) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hour12: false, weekday: "short" }).formatToParts(d);
  const hour = Number(f.find((p) => p.type === "hour")?.value ?? 0) % 24;
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(f.find((p) => p.type === "weekday")?.value ?? "Mon");
  return { hour, wd };
}
export function inWindow(s: SeqSettings, d = new Date()) {
  const { hour, wd } = localParts(s.tz || "UTC", d);
  return s.days.includes(wd) && hour >= s.start_hour && hour < s.end_hour;
}

export async function sendSingleEmail(mb: MailboxRow, to: string, subject: string, body: string) {
  return sendFromMailbox(mb, { email: to, name: to }, subject, toHtml(body, (mb as MailboxRow & { signature?: string }).signature ?? ""));
}

const DAY = 86400000;

/** Process due enrollments, a few at a time, honoring each mailbox's daily cap and gap. */
export async function runDueEmailSequences(max = 5) {
  const db = await admin();
  const now = new Date();
  const { data: due } = await db.from("email_sequence_enrollments").select("*").in("status", ["active", "waiting_task"]).lte("next_due_at", now.toISOString()).order("next_due_at").limit(30);
  let processed = 0;
  const busy = new Set<string>();
  for (const e of due ?? []) {
    if (processed >= max) break;
    if (busy.has(e.mailbox_id)) continue;
    const { data: seq } = await db.from("email_sequences").select("*").eq("id", e.sequence_id).maybeSingle();
    if (!seq || seq.status !== "active") continue;
    const { campaignReviewReady } = await import('./campaign-review.server');
    if (!(await campaignReviewReady('email_sequences',seq.id,e.workspace_id))) continue;
    const { data: workspaceState, error: workspaceError } = await db.from('saas_workspaces').select('status,agency_paused,archived_at').eq('id', e.workspace_id).single();
    if (workspaceError) throw workspaceError;
    if (workspaceState.status !== 'active' || workspaceState.agency_paused || workspaceState.archived_at) continue;
    if (seq.project_id) {
      const { data: project, error: projectError } = await db.from('client_projects').select('status').eq('id', seq.project_id).eq('workspace_id', e.workspace_id).single();
      if (projectError) throw projectError;
      if (project.status === 'archived' || project.status === 'failed') continue;
    }
    const steps = (seq.steps as SeqStep[]) ?? [];
    const settings = seq.settings as SeqSettings;
    const step = steps[e.current_step];
    const log = (kind: string, status: string, extra: Record<string, unknown> = {}) =>
      db.from("email_sequence_messages").insert({ workspace_id: e.workspace_id, enrollment_id: e.id, sequence_id: e.sequence_id, contact_id: e.contact_id, step: e.current_step, kind, status, ...extra });
    const advance = async (patch: Record<string, unknown> = {}) => {
      const nextIdx = e.current_step + 1;
      const next = steps[nextIdx];
      if (!next) return db.from("email_sequence_enrollments").update({ status: "completed", task_id: null, ...patch }).eq("id", e.id);
      return db.from("email_sequence_enrollments").update({ status: "active", current_step: nextIdx, task_id: null, next_due_at: new Date(Date.now() + (next.delay_days || 0) * DAY).toISOString(), ...patch }).eq("id", e.id);
    };
    if (!step) { await db.from("email_sequence_enrollments").update({ status: "completed" }).eq("id", e.id); continue; }

    // Manual steps: create a task, and wait until a teammate completes it (like HubSpot).
    if (step.type !== "email") {
      if (e.status === "waiting_task" && e.task_id) {
        const { data: t } = await db.from("tasks").select("status").eq("id", e.task_id).maybeSingle();
        if (!t || ["done", "completed", "cancelled"].includes(String(t.status))) { await log(step.type, "completed"); await advance(); }
        else await db.from("email_sequence_enrollments").update({ next_due_at: new Date(Date.now() + 30 * 60000).toISOString() }).eq("id", e.id);
        continue;
      }
      const { data: c } = await db.from("contacts").select("first_name,last_name,email,job_title,city,country").eq("id", e.contact_id).maybeSingle();
      const label = step.type === "call" ? "Call" : step.type === "linkedin_task" ? "LinkedIn" : "To-do";
      const { data: task } = await db.from("tasks").insert({
        title: `${label}: ${fillTokens(step.title || `${c?.first_name ?? ""} ${c?.last_name ?? ""}`.trim(), c ?? {})} — ${seq.name}`.slice(0, 250),
        description: step.body ? fillTokens(step.body, c ?? {}) : null, task_type: step.type === "call" ? "call" : "follow_up",
        status: "pending", due_at: now.toISOString(), contact_id: e.contact_id, assignee_id: e.enrolled_by, owner_id: e.enrolled_by, workspace_id: e.workspace_id,
      }).select("id").single();
      await log(step.type, "task_created");
      await db.from("email_sequence_enrollments").update({ status: "waiting_task", task_id: task?.id ?? null, next_due_at: new Date(Date.now() + 30 * 60000).toISOString() }).eq("id", e.id);
      processed++;
      continue;
    }

    if (!inWindow(settings)) continue;
    const { data: mb } = await db.from("mailboxes").select("*").eq("id", e.mailbox_id).maybeSingle();
    if (!mb) { await db.from("email_sequence_enrollments").update({ status: "paused", last_error: "Sending email account was removed" }).eq("id", e.id); continue; }
    if (!mailboxProjectAllowed(seq.project_id, mb.project_id)) {
      await db.from('email_sequence_enrollments').update({ status: 'paused', last_error: 'Assign this sequence to the mailbox project before sending' }).eq('id', e.id);
      continue;
    }
    if (mb.paused || mb.status !== "ok") continue;
    if (mb.next_send_at && new Date(mb.next_send_at) > now) { busy.add(mb.id); continue; }
    const today = now.toISOString().slice(0, 10);
    const sentToday = mb.sent_day === today ? mb.sent_today : 0;
    if (sentToday >= mb.daily_limit) { busy.add(mb.id); continue; }

    const { data: c } = await db.from("contacts").select("*, companies(name)").eq("id", e.contact_id).maybeSingle();
    const { data: contactAllowed, error: allowError } = await db.rpc('outreach_contact_allowed', { _contact: e.contact_id });
    if (allowError) throw allowError;
    if (!contactAllowed || !c || !c.email || c.do_not_contact || c.exclusion_reason || c.email_opt_in === false) {
      await db.from("email_sequence_enrollments").update({ status: "unenrolled", last_error: !c?.email ? "Contact has no email address" : c.email_opt_in === false ? "Contact unsubscribed or their address bounced" : "Contact is marked do-not-contact" }).eq("id", e.id);
      continue;
    }
    // A missing reply check is not evidence of no reply.
    if (settings.stop_on_reply && e.last_sent_at) {
      try {
        if (await contactReplied(mb, c.email, e.last_sent_at)) { await markReplied(e.id); continue; }
      } catch (error) {
        await db.from("email_sequence_enrollments").update({ status: "paused", last_error: `Reply check unavailable: ${(error as Error).message}`.slice(0, 300) }).eq("id", e.id);
        continue;
      }
    }
    let individual: { subject: string; body: string } | null = null;
    try { individual = recipientContent(step.personalized, e.contact_id); }
    catch (error) { await db.from('email_sequence_enrollments').update({ status: 'paused', last_error: (error as Error).message }).eq('id', e.id); continue; }
    const { data: reserved, error: reservationError } = await db.rpc('reserve_mailbox_send', { _mailbox: mb.id, _workspace: e.workspace_id });
    if (reservationError) throw reservationError;
    if (!reserved) { busy.add(mb.id); continue; }
    // Persist delivery review before network dispatch, so an interrupted send cannot be repeated.
    const { data: claimed, error: claimError } = await db.from('email_sequence_enrollments').update({ status: 'failed', last_error: 'Delivery reserved — verify before resuming' }).eq('id', e.id).eq('status', 'active').select('id').maybeSingle();
    if (claimError) throw claimError;
    if (!claimed) continue;
    busy.add(mb.id);
    const contact = { ...c, company_name: (c as { companies?: { name?: string } | null }).companies?.name ?? "" } as Record<string, unknown>;
    const sender = { name: mb.name, signature: mb.signature };
    const threaded = !step.new_thread && !!e.thread_ref;
    const prevSubject = threaded ? (await db.from("email_sequence_messages").select("subject").eq("enrollment_id", e.id).eq("kind", "email").eq("status", "sent").order("created_at").limit(1).maybeSingle()).data?.subject : null;
    const subject = threaded && prevSubject ? (prevSubject.startsWith("Re:") ? prevSubject : `Re: ${prevSubject}`) : individual?.subject ?? fillTokens(step.subject || "(no subject)", contact, sender);
    try {
      const { reserveCost } = await import('./cost-controls.server');
      await reserveCost({ workspace: e.workspace_id, project: seq.project_id, campaign: seq.id, category: 'email', key: `email:${e.id}:${e.current_step}` });
      const ref = await sendFromMailbox(mb, { email: c.email, name: `${c.first_name ?? ""} ${c.last_name ?? ""}`.trim() }, subject, toHtml(individual ? esc(individual.body).replace(/\n/g, '<br>') : fillTokens(step.body ?? "", contact, sender, true), mb.signature), threaded ? e.thread_ref : null);
      await log("email", "sent", { subject, provider_ref: ref });
      await db.from("activities").insert({ entity_type: "contact", entity_id: c.id, kind: "email_sent", summary: `Sequence email sent: ${subject}`.slice(0, 300), owner_id: e.enrolled_by, workspace_id: e.workspace_id });
      await advance({ last_sent_at: now.toISOString(), thread_ref: ref || e.thread_ref, last_error: null });
      await db.from("mailboxes").update({ last_error: null }).eq("id", mb.id);
    } catch (err) {
      const msg = (err as Error).message.slice(0, 300);
      await log("email", "failed", { subject, error: msg });
      // Never auto-resend an uncertain send: pause for review.
      await db.from("email_sequence_enrollments").update({ status: "failed", last_error: msg }).eq("id", e.id);
      await db.from("mailboxes").update({ last_error: msg, ...(err instanceof ReconnectNeeded || /Login failed/i.test(msg) ? { status: "error" } : {}) }).eq("id", mb.id);
    }
    processed++;
  }
  return { processed };
}

export async function markReplied(enrollmentId: string) {
  const db = await admin();
  const now = new Date().toISOString();
  const { data: e } = await db.from("email_sequence_enrollments").update({ status: "replied", replied_at: now }).eq("id", enrollmentId).in("status", ["active", "waiting_task", "completed", "paused"]).select("*").maybeSingle();
  if (!e) return;
  await db.from("email_sequence_messages").insert({ workspace_id: e.workspace_id, enrollment_id: e.id, sequence_id: e.sequence_id, contact_id: e.contact_id, step: e.current_step, kind: "reply", status: "replied" });
  await db.from("activities").insert({ entity_type: "contact", entity_id: e.contact_id, kind: "email_reply", summary: "Replied to a sales sequence email — sequence stopped", owner_id: e.enrolled_by, workspace_id: e.workspace_id });
}

