export const DAY_MS = 86_400_000;
export type SequenceCondition = "always" | "connected" | "not_connected" | "no_reply" | "replied";
export type SendingSchedule = { timezone: string; work_days: number[]; start_hour: number; end_hour: number; scheduled_start?: string | null };

export function isSendingWindow(schedule: SendingSchedule, now = new Date()) {
  if (schedule.scheduled_start && now.getTime() < new Date(schedule.scheduled_start).getTime()) return false;
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: schedule.timezone, weekday: "short", hour: "numeric", hourCycle: "h23" }).formatToParts(now);
    const weekday = parts.find((p) => p.type === "weekday")?.value;
    const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(weekday ?? "");
    const hour = Number(parts.find((p) => p.type === "hour")?.value);
    return schedule.work_days.includes(day) && hour >= schedule.start_hour && hour < schedule.end_hour;
  } catch { return false; }
}

export function conditionMatches(condition: string, connected: boolean, replied: boolean) {
  if (condition === "connected") return connected;
  if (condition === "not_connected") return !connected;
  if (condition === "no_reply") return !replied;
  if (condition === "replied") return replied;
  return condition === "always";
}

/** Company name for a prospect; "your company" when none is on record, so a message never goes out with a blank or a raw placeholder. */
export function companyOf(contact: Record<string, unknown> | null) {
  const linked = contact?.["companies"];
  const name = linked && typeof linked === "object" && "name" in linked ? (linked as { name?: unknown }).name : contact?.["company_name"];
  return String(name ?? "").trim() || "your company";
}

/**
 * Spintax, as in lemlist and Instantly: `{{RANDOM | Hi | Hello}}` or `{Hi|Hello}` picks one option.
 * The pick is fixed per lead (from the contact id), so the preview, a test send and the real send agree,
 * while different leads get different wording.
 */
export function spin(text: string, seed: string) {
  let n = 0;
  const pick = (options: string[]) => {
    let h = 2166136261;
    for (const ch of `${seed}:${n++}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return options[Math.abs(h) % options.length]?.trim() ?? "";
  };
  return text
    .replace(/\{\{\s*RANDOM\s*\|([^{}]*)\}\}/gi, (_m, body: string) => pick(body.split("|")))
    .replace(/(?<!\{)\{([^{}|\n]*\|[^{}\n]*)\}(?!\})/g, (_m, body: string) => pick(body.split("|")));
}

export function personalizeMessage(text: string, contact: Record<string, unknown> | null) {
  text = spin(text, String(contact?.["id"] ?? ""));
  return text.replace(/\{\{\s*(first_name|last_name|job_title|city|country|email|company)\s*\}\}/g, (_match, key: string) => key === "company" ? companyOf(contact) : String(contact?.[key] ?? ""));
}

export function isConnectedProfile(profile: Record<string, unknown>) {
  return ["FIRST_DEGREE", "DISTANCE_1", 1].includes(profile["network_distance"] as string | number) || profile["is_relationship"] === true;
}

export function profileSlug(url: string) {
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== "linkedin.com" && !parsed.hostname.endsWith(".linkedin.com")) return null;
    const match = /^\/in\/([^/?#]+)/i.exec(parsed.pathname);
    return match?.[1] ? decodeURIComponent(match[1]) : null;
  } catch { return null; }
}
export function branchTarget(matched:boolean,step:number,total:number,yes?:number|null,no?:number|null){
 const target=matched?yes:no;
 return target&&target>step&&target<=total+1?target:step+1;
}

export const INVITATION_VIEW_GAP_MS = 2 * 60_000;
export function invitationReadyAt(viewedAt: number) { return viewedAt + INVITATION_VIEW_GAP_MS; }
/** LinkedIn refused a connection request because the account hit its weekly invitation limit. */
export const INVITE_LIMIT_PAUSE_MS = 7 * DAY_MS;
export const INVITE_LIMIT_PAUSE_NOTE = "Requests paused: LinkedIn weekly invitation limit";
export function isInvitationLimitError(action: string, message: string) {
  if (!action.startsWith("send_invitation")) return false;
  return /cannot_resend_yet|cannot resend yet/i.test(message) || (/error 4\d\d:/.test(message) && /limit|too many invitations/i.test(message));
}
export function actionKind(action: string) {
  return action === "view_profile" ? "view" : action.startsWith("send_invitation") || action === "withdraw_invitation" ? "invite" : "message";
}
type QueueTask = { id: string; campaign_id: string; sender_account_id: string | null; action: string };
type QueueEvent = { account_id: string | null; campaign_id: string | null; kind: string; created_at: string };

/**
 * Campaign turns are shared per account; messages win within each turn, other actions alternate.
 * The view/invite alternation is tracked per campaign (falling back to the account's last action
 * for a campaign with no history). Tracking it only per account locked campaigns into a fixed
 * rhythm: with two campaigns taking turns, one always got the "view" slot and the other always
 * the "invite" slot, so one campaign visited profiles every day but never sent a request.
 */
export function orderLinkedinQueue<T extends QueueTask>(tasks: T[], events: QueueEvent[]): T[] {
  const campaignTurn = new Map<string, number>();
  const lastKind = new Map<string, string>();
  const latest = new Map<string, number>();
  const campaignLatest = new Map<string, number>();
  for (const e of events) {
    if (!e.account_id) continue;
    const time = new Date(e.created_at).getTime();
    if (e.campaign_id) {
      const key = `${e.account_id}:${e.campaign_id}`;
      campaignTurn.set(key, Math.max(campaignTurn.get(key) ?? 0, time));
      if (time > (campaignLatest.get(key) ?? 0)) { campaignLatest.set(key, time); lastKind.set(key, e.kind); }
    }
    if (time > (latest.get(e.account_id) ?? 0)) { latest.set(e.account_id, time); lastKind.set(e.account_id, e.kind); }
  }
  const remaining = [...tasks];
  const result: T[] = [];
  let turn = Math.max(0, ...events.map(e => new Date(e.created_at).getTime())) + 1;
  while (remaining.length) {
    let best = 0;
    const score = (t: T): [number, number] => {
      const account = t.sender_account_id ?? "";
      const key = `${account}:${t.campaign_id}`;
      const kind = actionKind(t.action);
      const previous = lastKind.get(key) ?? lastKind.get(account);
      return [campaignTurn.get(key) ?? 0, kind === "message" ? 0 : kind === previous ? 2 : 1];
    };
    for (let i = 1; i < remaining.length; i++) {
      const candidate = remaining[i], current = remaining[best];
      if (!candidate || !current) continue;
      const a = score(candidate), b = score(current);
      if (a[0] < b[0] || (a[0] === b[0] && a[1] < b[1])) best = i;
    }
    const [chosen] = remaining.splice(best, 1);
    if (!chosen) break;
    result.push(chosen);
    const account = chosen.sender_account_id ?? "";
    campaignTurn.set(`${account}:${chosen.campaign_id}`, turn++);
    lastKind.set(`${account}:${chosen.campaign_id}`, actionKind(chosen.action));
    lastKind.set(account, actionKind(chosen.action));
  }
  return result;
}

type ReplyEvidence = { campaign_id: string; provider_chat_id?: string | null };
/**
 * Campaign credited with a LinkedIn reply: the campaign whose message started that chat, else the only campaign
 * that messaged the lead, else the only campaign whose connection request (with its note) reached the lead.
 * Ambiguous evidence credits no campaign.
 */
export function replyCampaign(chatId: unknown, messages: ReplyEvidence[], invitations: ReplyEvidence[]): string | null {
  const byChat = typeof chatId === "string" && chatId ? messages.filter((m) => m.provider_chat_id === chatId) : [];
  for (const pool of [byChat, messages, invitations]) {
    const ids = [...new Set(pool.map((m) => m.campaign_id))];
    if (ids.length > 1) return null;
    if (ids[0]) return ids[0];
  }
  return null;
}

/** A replied lead gets no further campaign steps when the campaign stops on reply. */
export function stoppedByReply(enrollment: { replied_at: string | null; status: string }, stopOnReply: boolean) {
  return stopOnReply && (!!enrollment.replied_at || enrollment.status === "replied");
}
