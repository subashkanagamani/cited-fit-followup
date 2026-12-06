import { branchTarget, conditionMatches, DAY_MS, isSendingWindow, stoppedByReply } from "./linkedin-rules";

// Email and WhatsApp steps of outreach sequences. They send through the workspace's Resend sender
// and WhatsApp Business number, so they don't need — or use up — a LinkedIn account's budget.
// The LinkedIn runner leaves these steps to this function. Both share the runner lease, so a step
// is never processed twice at the same time. Each step is marked "paused" before the provider call
// and only marked done after it, so an interrupted send waits for review instead of resending.

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export const CHANNEL_ACTIONS = ["send_email", "send_whatsapp"] as const;

export async function runDueChannelSteps(max = 10) {
  const db = await admin();
  const token = crypto.randomUUID();
  let { data: locked, error: lockError } = await db.rpc("acquire_linkedin_lease", { _token: token });
  if (lockError) throw new Error(lockError.message);
  // The LinkedIn runner holds the same lease for a few seconds at a time; try once more before giving up.
  if (!locked) { await new Promise(r => setTimeout(r, 8000)); ({ data: locked, error: lockError } = await db.rpc("acquire_linkedin_lease", { _token: token })); if (lockError) throw new Error(lockError.message); }
  if (!locked) return { processed: 0, note: "Another run is in progress" };
  let processed = 0;
  const results: { task: string; result: string }[] = [];
  try {
    const now = new Date();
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
        if (target > t.step_order + 1) await db.from("linkedin_tasks").update({ status: "not_taken", done_at: now.toISOString(), error: "Not on this lead's path" }).eq("campaign_id", camp.id).eq("contact_id", contact.id).gt("step_order", t.step_order).lt("step_order", target).in("status", ["pending", "paused"]);
        if (!matched) { await update({ status: "done", done_at: now.toISOString(), error: "Moved to the No path" }); continue; }

        // Claim before the provider call: only one run can move it from pending, and an interruption leaves it paused for review.
        const { data: claim } = await db.from("linkedin_tasks").update({ status: "paused", error: "Sending — if this stays, check whether it was delivered before resuming" }).eq("id", t.id).eq("status", "pending").select("id").maybeSingle();
        if (!claim) continue;
        claimed = true;
        processed++;
        const { sendOutreachChannel } = await import("./outreach-channels.server");
        const providerId = await sendOutreachChannel(t.action, t.variant === "B" && t.alternate_message ? t.alternate_message : t.message, contact, camp.workspace_id, camp.id, t.id);
        await update({ status: "done", done_at: new Date().toISOString(), provider_result_id: providerId, error: null });
        await db.from("activities").insert({ entity_type: "contact", entity_id: contact.id, kind: t.action, summary: `Sequence: ${t.action.replaceAll("_", " ")}`, owner_id: t.owner_id, workspace_id: camp.workspace_id });
        const { count: remaining } = await db.from("linkedin_tasks").select("id", { count: "exact", head: true }).eq("campaign_id", camp.id).eq("contact_id", contact.id).in("status", ["pending", "paused", "failed"]);
        if (!remaining) await db.from("linkedin_enrollments").update({ status: enr.replied_at ? "replied" : "completed" }).eq("id", enr.id);
        results.push({ task: t.id, result: "sent" });
      } catch (e) {
        const message = (e as Error).message.slice(0, 500);
        // Setup problems (no sender, no consent, budget caps) are known before anything is sent: fail the step with the reason.
        const beforeSend = /consent|address|sender domain|From email|Connect WhatsApp|template|parameter|subject|budget|cap|rate/i.test(message);
        await update(claimed && !beforeSend ? { status: "paused", error: `Delivery uncertain: ${message}` } : { status: "failed", error: message, done_at: new Date().toISOString() });
        await db.from("outreach_alerts").insert({ title: t.action === "send_email" ? "Sequence email not sent" : "Sequence WhatsApp not sent", message, kind: "error", campaign_id: t.campaign_id, owner_id: t.owner_id, workspace_id: t.workspace_id });
        results.push({ task: t.id, result: message });
      }
    }
  } finally {
    await db.from("linkedin_runner_leases").delete().eq("name", "runner").eq("token", token);
  }
  return { processed, results };
}
