import { branchTarget, conditionMatches, DAY_MS, isSendingWindow, personalizeMessage, stoppedByReply } from "./linkedin-rules";
import { dataTestMatches, pickMailbox, sendingOf, STEP_TESTS, TEST_CARRIER, type CampaignSending, type StepTest } from "./sequence-extras";

// Email and WhatsApp steps of outreach sequences, plus the data/engagement condition steps.
// Email goes out 1:1 from the campaign's connected mailboxes (in rotation, follow-ups in the same
// thread) or, when none are chosen, through the workspace's Resend sender; WhatsApp through the
// WhatsApp Business number. None of these need — or use up — a LinkedIn account's budget.
// The LinkedIn runner leaves these steps to this function. Both share the runner lease, so a step
// is never processed twice at the same time. Each step is marked "paused" before the provider call
// and only marked done after it, so an interrupted send waits for review instead of resending.

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}
type Db = Awaited<ReturnType<typeof admin>>;

export const CHANNEL_ACTIONS = ["send_email", "send_whatsapp"] as const;

const stepDef = (steps: string[], order: number): Record<string, unknown> => {
  try { return JSON.parse(String(steps[order - 1] ?? "{}")) as Record<string, unknown>; } catch { return {}; }
};

/** Skip the steps between this one and the branch target (they are not on this lead's path). */
async function cutPath(db: Db, campaign: string, contact: string, from: number, target: number, at: string) {
  if (target > from + 1) await db.from("linkedin_tasks").update({ status: "not_taken", done_at: at, error: "Not on this lead's path" }).eq("campaign_id", campaign).eq("contact_id", contact).gt("step_order", from).lt("step_order", target).in("status", ["pending", "paused"]);
}

/** Condition steps that check lead data or email engagement (no LinkedIn visit needed). */
async function resolveTests(db: Db, now: Date) {
  const { data: tasks, error } = await db.from("linkedin_tasks").select("*").eq("action", "view_profile").eq("condition", TEST_CARRIER).eq("status", "pending").eq("automated", true).lte("due_at", now.toISOString()).order("due_at").limit(80);
  if (error) throw new Error(error.message);
  if (!tasks?.length) return 0;
  const { data: camps } = await db.from("linkedin_campaigns").select("id,name,steps,status,requires_approval,approval_status,stop_on_reply,workspace_id").in("id", [...new Set(tasks.map(t => t.campaign_id))]);
  let resolved = 0;
  for (const t of tasks) {
    const camp = camps?.find(c => c.id === t.campaign_id);
    if (!camp || camp.status !== "sent" || (camp.requires_approval && camp.approval_status !== "approved") || !t.contact_id) continue;
    const def = stepDef(camp.steps, t.step_order);
    const test = def["test"] as StepTest | undefined;
    if (!test || !STEP_TESTS[test]) continue;
    const at = now.toISOString();
    const [{ data: enr }, { data: earlier }, { data: contact }] = await Promise.all([
      db.from("linkedin_enrollments").select("*").eq("campaign_id", camp.id).eq("contact_id", t.contact_id).maybeSingle(),
      db.from("linkedin_tasks").select("status,done_at,step_order").eq("campaign_id", camp.id).eq("contact_id", t.contact_id).lt("step_order", t.step_order).order("step_order", { ascending: false }),
      db.from("contacts").select("*").eq("id", t.contact_id).eq("workspace_id", camp.workspace_id).maybeSingle(),
    ]);
    if (!enr) { await db.from("linkedin_tasks").update({ status: "skipped", error: "Lead is no longer enrolled", done_at: at }).eq("id", t.id); continue; }
    if (["stopped", "paused"].includes(enr.status)) continue;
    if (stoppedByReply(enr, camp.stop_on_reply)) { await db.from("linkedin_tasks").update({ status: "skipped", error: "Contact replied — sequence stopped", done_at: at }).eq("id", t.id); continue; }
    if ((earlier ?? []).some(p => !["done", "skipped", "not_taken"].includes(p.status))) continue;
    const start = earlier?.[0]?.done_at ? new Date(earlier[0].done_at).getTime() + t.delay_days * DAY_MS : now.getTime();
    if (start > now.getTime()) { await db.from("linkedin_tasks").update({ due_at: new Date(start).toISOString() }).eq("id", t.id); continue; }
    if (!contact) { await db.from("linkedin_tasks").update({ status: "skipped", error: "Contact missing", done_at: at }).eq("id", t.id); continue; }
    let matched = dataTestMatches(test, contact);
    if (matched === null) {
      const { count } = await db.from("activities").select("id", { count: "exact", head: true }).eq("entity_type", "contact").eq("entity_id", contact.id).eq("kind", test === "opened" ? "email_opened" : "email_clicked").ilike("summary", `%· ${camp.name.replace(/[%_]/g, "")}`).gte("created_at", enr.created_at);
      matched = (count ?? 0) > 0;
      const waitDays = Math.max(0, Number(def["noDelay"]) || 0);
      const deadline = start + waitDays * DAY_MS;
      if (!matched && waitDays > 0 && now.getTime() < deadline) {
        await db.from("linkedin_tasks").update({ due_at: new Date(Math.min(deadline, now.getTime() + 3 * 3600000)).toISOString(), error: `Waiting for an ${test === "opened" ? "open" : "click"} until ${new Date(deadline).toISOString().slice(0, 10)}` }).eq("id", t.id);
        continue;
      }
    }
    await cutPath(db, camp.id, contact.id, t.step_order, branchTarget(matched, t.step_order, camp.steps.length, t.branch_true, t.branch_false), at);
    await db.from("linkedin_tasks").update({ status: "done", done_at: at, error: matched ? null : "Moved to the No path" }).eq("id", t.id);
    resolved++;
  }
  return resolved;
}

type MailboxRowFull = { id: string; workspace_id: string; user_id: string; project_id: string | null; provider: string; email: string; name: string; secret_ciphertext: string | null; signature: string | null; daily_limit: number; sent_today: number; sent_day: string | null; paused: boolean; status: string; next_send_at: string | null };

/** Replies to campaign emails sent from mailboxes stop the lead, whichever channel comes next. */
async function sweepEmailReplies(db: Db, now: Date) {
  const since = new Date(now.getTime() - 30 * DAY_MS).toISOString();
  const { data: sent } = await db.from("linkedin_tasks").select("id,campaign_id,contact_id,done_at,provider_result_id,attempts").eq("action", "send_email").eq("status", "done").like("provider_result_id", "mailbox:%").gte("done_at", since).order("updated_at").limit(8);
  for (const t of sent ?? []) {
    try {
      await db.from("linkedin_tasks").update({ attempts: (t.attempts ?? 0) + 1, updated_at: now.toISOString() } as never).eq("id", t.id);
      if (!t.contact_id || !t.done_at) continue;
      const { data: enr } = await db.from("linkedin_enrollments").select("id,replied_at,status,workspace_id,owner_id").eq("campaign_id", t.campaign_id).eq("contact_id", t.contact_id).maybeSingle();
      if (!enr || enr.replied_at || ["stopped", "completed"].includes(enr.status)) continue;
      const [{ data: mb }, { data: c }] = await Promise.all([
        db.from("mailboxes").select("*").eq("id", String(t.provider_result_id).slice(8)).maybeSingle(),
        db.from("contacts").select("email").eq("id", t.contact_id).maybeSingle(),
      ]);
      if (!mb || !c?.email) continue;
      const { contactReplied } = await import("./mail-senders.server");
      if (await contactReplied(mb, c.email, t.done_at)) {
        await db.from("linkedin_enrollments").update({ replied_at: now.toISOString(), status: "replied" }).eq("id", enr.id);
        await db.from("activities").insert({ entity_type: "contact", entity_id: t.contact_id, kind: "email_reply", summary: "Replied to a campaign email — sequence stopped", owner_id: enr.owner_id, workspace_id: enr.workspace_id });
      }
    } catch { /* SMTP and expired mailboxes can't be checked here; the follow-up step itself fails closed */ }
  }
}

/** One sequence email from a connected mailbox. Returns false when it should wait for a free slot. */
async function sendFromCampaignMailbox(db: Db, t: Record<string, any>, camp: Record<string, any>, contact: Record<string, any>, sending: CampaignSending, now: Date, claim: () => Promise<boolean>) {
  if (!contact["email_opt_in"] || typeof contact["email"] !== "string" || !contact["email"]) throw new Error("Contact has no email consent or address");
  const { data: prior } = await db.from("linkedin_tasks").select("step_order,done_at,message,alternate_message,variant,provider_result_id,provider_chat_id").eq("campaign_id", camp["id"]).eq("contact_id", contact["id"]).eq("action", "send_email").eq("status", "done").like("provider_result_id", "mailbox:%").order("step_order");
  const last = prior?.[prior.length - 1];
  const sticky = last ? String(last.provider_result_id).slice(8) : null;
  const ids = [...new Set([...(sending.mailboxes ?? []), ...(sticky ? [sticky] : [])])];
  const { data: rows, error } = await db.from("mailboxes").select("*").in("id", ids).eq("workspace_id", camp["workspace_id"]);
  if (error) throw new Error(error.message);
  const { mailboxProjectAllowed } = await import("./agency-rules");
  const boxes = ((rows ?? []) as unknown as MailboxRowFull[]).filter(m => m.user_id === camp["owner_id"] && mailboxProjectAllowed(camp["project_id"], m.project_id));
  if (!boxes.length) throw new Error("None of the campaign's mailboxes can send: reconnect a mailbox or choose another in Sending");
  const { box, wait } = pickMailbox(boxes, sticky, now);
  if (!box) { if (wait) return false; throw new Error("The campaign's mailboxes are paused or disconnected"); }
  const { contactReplied, sendFromMailbox } = await import("./mail-senders.server");
  if (last?.done_at && camp["stop_on_reply"]) {
    // A missing reply check is not evidence of no reply: hold the follow-up for review.
    let replied: boolean;
    try { replied = await contactReplied(box, contact["email"], last.done_at); }
    catch (e) { await db.from("linkedin_tasks").update({ status: "paused", error: `Reply check unavailable: ${(e as Error).message}`.slice(0, 500) }).eq("id", t["id"]); return true; }
    if (replied) {
      const at = now.toISOString();
      await db.from("linkedin_enrollments").update({ replied_at: at, status: "replied" }).eq("campaign_id", camp["id"]).eq("contact_id", contact["id"]);
      await db.from("linkedin_tasks").update({ status: "skipped", error: "Contact replied by email — sequence stopped", done_at: at }).eq("id", t["id"]);
      await db.from("activities").insert({ entity_type: "contact", entity_id: contact["id"], kind: "email_reply", summary: "Replied to a campaign email — sequence stopped", owner_id: t["owner_id"], workspace_id: camp["workspace_id"] });
      return true;
    }
  }
  const { data: slot, error: slotError } = await db.rpc("reserve_mailbox_send", { _mailbox: box.id, _workspace: camp["workspace_id"] });
  if (slotError) throw new Error(slotError.message);
  if (!slot) return false;
  if (!(await claim())) return true;
  const { recipientContent } = await import("./personalized-outreach");
  const def = stepDef(camp["steps"], t["step_order"]);
  const individual = recipientContent(def["personalized"], contact["id"]);
  const raw = t["variant"] === "B" && t["alternate_message"] ? t["alternate_message"] : t["message"];
  const lines = personalizeMessage(String(raw ?? ""), contact).split("\n");
  let subject = individual?.subject ?? lines.shift()?.trim() ?? "";
  const body = individual?.body ?? lines.join("\n").trim();
  if (!subject || !body) throw new Error("Email requires a subject on the first line and a body below");
  const threaded = !!last?.provider_chat_id && sticky === box.id && def["newThread"] !== true;
  if (threaded) {
    const first = prior?.[0];
    const firstSubject = personalizeMessage(String((first?.variant === "B" && first?.alternate_message ? first.alternate_message : first?.message) ?? "").split("\n")[0] ?? "", contact).trim();
    if (firstSubject) subject = firstSubject.startsWith("Re:") ? firstSubject : `Re: ${firstSubject}`;
  }
  const { textToHtml, decorateEmail } = await import("./email-tracking.server");
  const sig = box.signature ? `<br><br>${/<\w+[^>]*>/.test(box.signature) ? box.signature : textToHtml(box.signature)}` : "";
  const html = await decorateEmail(`<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5">${textToHtml(body)}${sig}</div>`, t["id"], { opens: sending.track_opens, clicks: sending.track_clicks });
  const { reserveCost } = await import("./cost-controls.server");
  await reserveCost({ workspace: camp["workspace_id"], project: camp["project_id"], campaign: camp["id"], category: "email", key: `auxiliary-channel:${t["id"]}` });
  const name = `${contact["first_name"] ?? ""} ${contact["last_name"] ?? ""}`.trim();
  const ref = await sendFromMailbox(box, { email: contact["email"], name }, subject, html, threaded ? last?.provider_chat_id : null);
  await db.from("linkedin_tasks").update({ status: "done", done_at: new Date().toISOString(), provider_result_id: `mailbox:${box.id}`, provider_chat_id: ref || last?.provider_chat_id || null, error: null }).eq("id", t["id"]);
  await db.from("mailboxes").update({ last_error: null }).eq("id", box.id);
  return true;
}

export async function runDueChannelSteps(max = 10) {
  const db = await admin();
  const token = crypto.randomUUID();
  let { data: locked, error: lockError } = await db.rpc("acquire_linkedin_lease", { _token: token });
  if (lockError) throw new Error(lockError.message);
  // The LinkedIn runner holds the same lease for a few seconds at a time; try once more before giving up.
  if (!locked) { await new Promise(r => setTimeout(r, 8000)); ({ data: locked, error: lockError } = await db.rpc("acquire_linkedin_lease", { _token: token })); if (lockError) throw new Error(lockError.message); }
  if (!locked) return { processed: 0, note: "Another run is in progress" };
  let processed = 0;
  let conditions = 0;
  const results: { task: string; result: string }[] = [];
  try {
    const now = new Date();
    try { conditions = await resolveTests(db, now); } catch (e) { results.push({ task: "conditions", result: (e as Error).message }); }
    try { await sweepEmailReplies(db, now); } catch (e) { results.push({ task: "reply-check", result: (e as Error).message }); }
    const { data: due, error } = await db.from("linkedin_tasks").select("*").in("action", [...CHANNEL_ACTIONS]).eq("status", "pending").eq("automated", true).lte("due_at", now.toISOString()).order("due_at").limit(60);
    if (error) throw new Error(error.message);
    const { campaignReviewReady } = await import("./campaign-review.server");
    for (const t of due ?? []) {
      if (processed >= max) break;
      const update = async (values: Record<string, unknown>) => { const { error: e } = await db.from("linkedin_tasks").update(values as never).eq("id", t.id); if (e) throw new Error(e.message); };
      const skip = (reason: string) => update({ status: "skipped", error: reason, done_at: new Date().toISOString() });
      let claimed = false;
      try {
        const [campResult, reviewOk, allowedResult, enrResult, earlierResult] = await Promise.all([
          db.from("linkedin_campaigns").select("*").eq("id", t.campaign_id).maybeSingle(),
          campaignReviewReady("linkedin_campaigns", t.campaign_id, t.workspace_id),
          db.rpc("outreach_contact_allowed", { _contact: t.contact_id ?? "00000000-0000-0000-0000-000000000000" }),
          db.from("linkedin_enrollments").select("*").eq("campaign_id", t.campaign_id).eq("contact_id", t.contact_id ?? "").maybeSingle(),
          db.from("linkedin_tasks").select("status,done_at,step_order").eq("campaign_id", t.campaign_id).eq("contact_id", t.contact_id ?? "").lt("step_order", t.step_order).order("step_order", { ascending: false }),
        ]);
        const camp = campResult.data;
        if (!camp || camp.status !== "sent" || (camp.requires_approval && camp.approval_status !== "approved") || !isSendingWindow(camp, now) || !reviewOk) continue;
        if (allowedResult.error) throw allowedResult.error;
        if (!allowedResult.data) { await skip("Contact suppressed"); continue; }
        const enr = enrResult.data;
        if (!enr) { await skip("Lead is no longer enrolled"); continue; }
        if (["stopped", "paused"].includes(enr.status)) continue;
        if (stoppedByReply(enr, camp.stop_on_reply)) { await skip("Contact replied — sequence stopped"); continue; }
        const earlier = earlierResult.data ?? [];
        if (earlier.some(p => !["done", "skipped", "not_taken"].includes(p.status))) continue;
        const previous = earlier[0];
        if (previous?.done_at) {
          const dueAt = new Date(previous.done_at).getTime() + t.delay_days * DAY_MS;
          if (dueAt > now.getTime()) { await update({ due_at: new Date(dueAt).toISOString() }); continue; }
        }
        const { data: contact } = await db.from("contacts").select("*, companies(name)").eq("id", t.contact_id ?? "").eq("workspace_id", camp.workspace_id).maybeSingle();
        if (!contact) { await skip("Contact missing"); continue; }
        const matched = conditionMatches(t.condition, !!enr.connected_at, !!enr.replied_at);
        const target = branchTarget(matched, t.step_order, camp.steps.length, t.branch_true, t.branch_false);
        await cutPath(db, camp.id, contact.id, t.step_order, target, now.toISOString());
        if (!matched) { await update({ status: "done", done_at: now.toISOString(), error: "Moved to the No path" }); continue; }

        // Claim before the provider call: only one run can move it from pending, and an interruption leaves it paused for review.
        const claim = async () => {
          const { data } = await db.from("linkedin_tasks").update({ status: "paused", error: "Sending — if this stays, check whether it was delivered before resuming" }).eq("id", t.id).eq("status", "pending").select("id").maybeSingle();
          if (data) { claimed = true; processed++; }
          return !!data;
        };
        const sending = sendingOf(camp.ai_brief);
        if (t.action === "send_email" && sending.mailboxes?.length) {
          const done = await sendFromCampaignMailbox(db, t, camp, { ...contact, company_name: (contact as { companies?: { name?: string } | null }).companies?.name ?? "" }, sending, now, claim);
          if (!done || !claimed) continue;
        } else {
          if (!(await claim())) continue;
          const { sendOutreachChannel } = await import("./outreach-channels.server");
          const tracking = t.action === "send_email" && (sending.track_opens || sending.track_clicks) ? { opens: sending.track_opens, clicks: sending.track_clicks } : undefined;
          const providerId = await sendOutreachChannel(t.action, t.variant === "B" && t.alternate_message ? t.alternate_message : t.message, contact, camp.workspace_id, camp.id, t.id, tracking);
          await update({ status: "done", done_at: new Date().toISOString(), provider_result_id: providerId, error: null });
        }
        await db.from("activities").insert({ entity_type: "contact", entity_id: contact.id, kind: t.action, summary: `Sequence: ${t.action.replaceAll("_", " ")}`, owner_id: t.owner_id, workspace_id: camp.workspace_id });
        const { count: remaining } = await db.from("linkedin_tasks").select("id", { count: "exact", head: true }).eq("campaign_id", camp.id).eq("contact_id", contact.id).in("status", ["pending", "paused", "failed"]);
        if (!remaining) await db.from("linkedin_enrollments").update({ status: enr.replied_at ? "replied" : "completed" }).eq("id", enr.id);
        results.push({ task: t.id, result: "sent" });
      } catch (e) {
        const message = (e as Error).message.slice(0, 500);
        // Setup problems (no sender, no consent, budget caps) are known before anything is sent: fail the step with the reason.
        const beforeSend = /consent|address|sender domain|From email|Connect WhatsApp|template|parameter|subject|budget|cap|rate|mailbox/i.test(message);
        await update(claimed && !beforeSend ? { status: "paused", error: `Delivery uncertain: ${message}` } : { status: "failed", error: message, done_at: new Date().toISOString() });
        await db.from("outreach_alerts").insert({ title: t.action === "send_email" ? "Sequence email not sent" : "Sequence WhatsApp not sent", message, kind: "error", campaign_id: t.campaign_id, owner_id: t.owner_id, workspace_id: t.workspace_id });
        results.push({ task: t.id, result: message });
      }
    }
  } finally {
    await db.from("linkedin_runner_leases").delete().eq("name", "runner").eq("token", token);
  }
  return { processed, conditions, results };
}
