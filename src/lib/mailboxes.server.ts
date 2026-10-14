// Sales sequences: 1:1 emails sent from each teammate's own connected mailbox (server only).
import { loadUnipile } from "./unipile.server";

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export type SeqStep = { type: "email" | "call" | "linkedin_task" | "task"; delay_days: number; subject?: string; body?: string; new_thread?: boolean; title?: string };
export type SeqSettings = { start_hour: number; end_hour: number; days: number[]; tz: string; stop_on_reply: boolean };

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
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

async function sendViaMailbox(accountId: string, to: { email: string; name: string }, subject: string, html: string, replyTo?: string | null) {
  const up = await loadUnipile();
  if (!up) throw new Error("Email accounts are temporarily unavailable");
  const fd = new FormData();
  fd.set("account_id", accountId);
  fd.set("subject", subject);
  fd.set("body", html);
  fd.set("to", JSON.stringify([{ identifier: to.email, display_name: to.name || to.email }]));
  if (replyTo) fd.set("reply_to", replyTo);
  const r = await up.call("/emails", { method: "POST", body: fd });
  return String(r["provider_id"] ?? r["tracking_id"] ?? "");
}

export async function sendSingleEmail(accountId: string, to: string, subject: string, body: string, signature = "") {
  return sendViaMailbox(accountId, { email: to, name: to }, subject, toHtml(body, signature));
}

/** Backup reply check, in case a new-mail notification was missed. */
async function hasReplied(accountId: string, email: string, since: string) {
  try {
    const up = await loadUnipile();
    if (!up) return false;
    const q = new URLSearchParams({ account_id: accountId, any_email: email, after: since, limit: "10" });
    const r = await up.call(`/emails?${q}`);
    const items = (r["items"] as Record<string, unknown>[] | undefined) ?? [];
    return items.some((m) => String(((m["from_attendee"] ?? {}) as Record<string, unknown>)["identifier"] ?? "").toLowerCase() === email.toLowerCase());
  } catch { return false; }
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
    if (mb.paused || mb.status !== "ok") continue;
    if (mb.next_send_at && new Date(mb.next_send_at) > now) { busy.add(mb.id); continue; }
    const today = now.toISOString().slice(0, 10);
    const sentToday = mb.sent_day === today ? mb.sent_today : 0;
    if (sentToday >= mb.daily_limit) { busy.add(mb.id); continue; }

    const { data: c } = await db.from("contacts").select("*, companies(name)").eq("id", e.contact_id).maybeSingle();
    if (!c || !c.email || c.do_not_contact || c.exclusion_reason) {
      await db.from("email_sequence_enrollments").update({ status: "unenrolled", last_error: !c?.email ? "Contact has no email address" : "Contact is marked do-not-contact" }).eq("id", e.id);
      continue;
    }
    // Stop if they already replied (backup check).
    if (settings.stop_on_reply && e.last_sent_at && (await hasReplied(mb.unipile_account_id, c.email, e.created_at))) {
      await markReplied(e.id);
      continue;
    }
    // Reserve the mailbox slot before sending so concurrent runs can't double-send.
    const gap = (mb.min_gap_minutes + Math.random() * mb.min_gap_minutes) * 60000;
    const { data: reserved } = await db.from("mailboxes").update({ next_send_at: new Date(Date.now() + gap).toISOString(), sent_day: today, sent_today: sentToday + 1 })
      .eq("id", mb.id).or(`next_send_at.is.null,next_send_at.lte.${now.toISOString()}`).select("id");
    if (!reserved?.length) { busy.add(mb.id); continue; }
    busy.add(mb.id);
    const contact = { ...c, company_name: (c as { companies?: { name?: string } | null }).companies?.name ?? "" } as Record<string, unknown>;
    const sender = { name: mb.name, signature: mb.signature };
    const threaded = !step.new_thread && !!e.thread_ref;
    const prevSubject = threaded ? (await db.from("email_sequence_messages").select("subject").eq("enrollment_id", e.id).eq("kind", "email").eq("status", "sent").order("created_at").limit(1).maybeSingle()).data?.subject : null;
    const subject = threaded && prevSubject ? (prevSubject.startsWith("Re:") ? prevSubject : `Re: ${prevSubject}`) : fillTokens(step.subject || "(no subject)", contact, sender);
    try {
      const ref = await sendViaMailbox(mb.unipile_account_id, { email: c.email, name: `${c.first_name ?? ""} ${c.last_name ?? ""}`.trim() }, subject, toHtml(fillTokens(step.body ?? "", contact, sender, true), mb.signature), threaded ? e.thread_ref : null);
      await log("email", "sent", { subject, provider_ref: ref });
      await db.from("activities").insert({ entity_type: "contact", entity_id: c.id, kind: "email_sent", summary: `Sequence email sent: ${subject}`.slice(0, 300), owner_id: e.enrolled_by, workspace_id: e.workspace_id });
      await advance({ last_sent_at: now.toISOString(), thread_ref: e.thread_ref && !step.new_thread ? e.thread_ref : ref || e.thread_ref, last_error: null });
      await db.from("mailboxes").update({ last_error: null }).eq("id", mb.id);
    } catch (err) {
      const msg = (err as Error).message.replace(/LinkedIn error/g, "Email error").slice(0, 300);
      await log("email", "failed", { subject, error: msg });
      // Never auto-resend an uncertain send: pause for review.
      await db.from("email_sequence_enrollments").update({ status: "failed", last_error: msg }).eq("id", e.id);
      await db.from("mailboxes").update({ last_error: msg, ...(/401|403|auth|credential/i.test(msg) ? { status: "error" } : {}) }).eq("id", mb.id);
    }
    processed++;
  }
  return { processed };
}

export async function markReplied(enrollmentId: string) {
  const db = await admin();
  const now = new Date().toISOString();
  const { data: e } = await db.from("email_sequence_enrollments").update({ status: "replied", replied_at: now }).eq("id", enrollmentId).in("status", ["active", "waiting_task", "completed"]).select("*").maybeSingle();
  if (!e) return;
  await db.from("email_sequence_messages").insert({ workspace_id: e.workspace_id, enrollment_id: e.id, sequence_id: e.sequence_id, contact_id: e.contact_id, step: e.current_step, kind: "reply", status: "replied" });
  await db.from("activities").insert({ entity_type: "contact", entity_id: e.contact_id, kind: "email_reply", summary: "Replied to a sales sequence email — sequence stopped", owner_id: e.enrolled_by, workspace_id: e.workspace_id });
}

/** New-mail notification: stop sequences for anyone who wrote back to this mailbox. */
export async function handleMailReceived(ev: Record<string, unknown>) {
  const db = await admin();
  const { data: mb } = await db.from("mailboxes").select("id, email").eq("unipile_account_id", String(ev["account_id"] ?? "")).maybeSingle();
  if (!mb) return "unknown mailbox";
  const from = String(((ev["from_attendee"] ?? {}) as Record<string, unknown>)["identifier"] ?? "").toLowerCase();
  if (!from || from === mb.email.toLowerCase()) return "own mail";
  const { data: contacts } = await db.from("contacts").select("id").ilike("email", from).limit(5);
  for (const c of contacts ?? []) {
    const { data: enrs } = await db.from("email_sequence_enrollments").select("id").eq("mailbox_id", mb.id).eq("contact_id", c.id).in("status", ["active", "waiting_task", "completed"]);
    for (const e of enrs ?? []) await markReplied(e.id);
  }
  return "ok";
}
