import type { SequenceStep } from "./sequence-graph";

export type LeadStatus = "finished" | "waiting" | "continuing" | "queued";
export type LeadStatusCounts = Record<LeadStatus, number>;
type Enrollment = { contact_id: string; status: string; connected_at?: string | null; replied_at?: string | null };
type Task = { contact_id: string | null; status: string; action: string; condition: string; step_order: number };
const terminal = new Set(["completed", "stopped", "failed", "skipped", "excluded", "blacklisted", "unenrolled"]);
const open = new Set(["pending", "paused", "processing", "in_progress", "running", "review", "needs_review"]);

export function classifyCampaignLead(enrollment: Enrollment, tasks: Task[], steps: SequenceStep[], campaignPaused = false, stopOnReply = true): LeadStatus {
  if (terminal.has(enrollment.status) || (stopOnReply && (enrollment.replied_at || enrollment.status === "replied"))) return "finished";
  const remaining = tasks.filter(task => open.has(task.status));
  if (tasks.length && !remaining.length) return "finished";
  if (enrollment.status === "paused" || campaignPaused) return "waiting";
  if (!tasks.some(task => task.status === "done")) return "queued";
  const next = remaining.reduce<Task | undefined>((first, task) => !first || task.step_order < first.step_order ? task : first, undefined);
  if (next) {
    const step = steps[next.step_order - 1];
    const condition = step?.condition ?? next.condition;
    const awaitingConnection = !enrollment.connected_at && ((step?.conditionOnly && ["connected", "not_connected"].includes(condition)) || (next.action === "send_message" && condition === "connected"));
    const awaitingReply = !enrollment.replied_at && step?.conditionOnly && ["replied", "no_reply"].includes(condition);
    if (next.status === "paused" || awaitingConnection || awaitingReply) return "waiting";
  }
  return "continuing";
}

export function campaignLeadStatusCounts(enrollments: Enrollment[], tasks: Task[], steps: SequenceStep[], campaignPaused = false, stopOnReply = true): LeadStatusCounts {
  const byContact = new Map<string, Task[]>();
  for (const task of tasks) {
    if (!task.contact_id) continue;
    const list = byContact.get(task.contact_id) ?? [];
    list.push(task);
    byContact.set(task.contact_id, list);
  }
  const counts: LeadStatusCounts = { finished: 0, waiting: 0, continuing: 0, queued: 0 };
  const seen = new Set<string>();
  for (const enrollment of enrollments) {
    if (seen.has(enrollment.contact_id)) continue;
    seen.add(enrollment.contact_id);
    counts[classifyCampaignLead(enrollment, byContact.get(enrollment.contact_id) ?? [], steps, campaignPaused, stopOnReply)]++;
  }
  return counts;
}