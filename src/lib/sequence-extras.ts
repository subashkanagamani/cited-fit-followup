// Outreach features added on top of the database-backed step types, kept in the step JSON so the
// existing sequence RPCs and task rows need no schema change:
// - `test` on a condition step: a data or email-engagement check, resolved by runDueChannelSteps
//   (the LinkedIn runner leaves these steps alone). The task row keeps a known condition value.
// - `do` on a view_profile step: an extra LinkedIn touch done during the visit (like a post, InMail).
// - Campaign sending options live in `ai_brief.sending`.

export type StepTest = "has_email" | "has_linkedin" | "has_phone" | "opened" | "clicked";
export type StepExtra = "like_post" | "inmail";

export const STEP_TESTS: Record<StepTest, { label: string; hint: string; waits: boolean }> = {
  opened: { label: "If email opened", hint: "Yes when the lead opened an earlier email of this campaign. Needs open tracking.", waits: true },
  clicked: { label: "If link clicked", hint: "Yes when the lead clicked a link in an earlier email of this campaign. Needs click tracking.", waits: true },
  has_email: { label: "If email available", hint: "Yes when the lead has an email address and email consent.", waits: false },
  has_linkedin: { label: "If LinkedIn URL available", hint: "Yes when the lead has a LinkedIn profile URL.", waits: false },
  has_phone: { label: "If WhatsApp available", hint: "Yes when the lead has a mobile number and WhatsApp consent.", waits: false },
};

export const STEP_EXTRAS: Record<StepExtra, { label: string; hint: string; writes: boolean }> = {
  like_post: { label: "Like latest post", hint: "Visits the profile and likes the lead's most recent post. Counts as a profile view.", writes: false },
  inmail: { label: "InMail", hint: "Messages people you are not connected with. Needs Premium or Sales Navigator InMail credits; connected leads get a normal message.", writes: true },
};

/** The carrier condition stored on the task row for `test` steps (a value every database version accepts). */
export const TEST_CARRIER = "no_reply" as const;

export type CampaignSending = {
  /** Mailbox ids to send email steps from, in rotation. Empty or missing: the workspace sender domain (Resend). */
  mailboxes?: string[];
  /** LinkedIn accounts the leads are shared across at launch (rotation). The campaign's sender is the first. */
  linkedin_accounts?: string[];
  track_opens?: boolean;
  track_clicks?: boolean;
};

export function sendingOf(brief: unknown): CampaignSending {
  const s = brief && typeof brief === "object" ? (brief as { sending?: unknown }).sending : undefined;
  if (!s || typeof s !== "object") return {};
  const v = s as Record<string, unknown>;
  const ids = (x: unknown) => Array.isArray(x) ? x.filter((i): i is string => typeof i === "string" && /^[0-9a-f-]{36}$/i.test(i)) : [];
  return { mailboxes: ids(v["mailboxes"]), linkedin_accounts: ids(v["linkedin_accounts"]), track_opens: v["track_opens"] === true, track_clicks: v["track_clicks"] === true };
}

/** Data checks answered from the contact record. */
export function dataTestMatches(test: StepTest, c: Record<string, unknown>): boolean | null {
  if (test === "has_email") return typeof c["email"] === "string" && !!c["email"] && c["email_opt_in"] !== false;
  if (test === "has_linkedin") return typeof c["linkedin_url"] === "string" && /linkedin\.com\/(in|sales)\//i.test(c["linkedin_url"]);
  if (test === "has_phone") return typeof c["mobile"] === "string" && !!c["mobile"] && c["whatsapp_opt_in"] === true;
  return null;
}

/** Split leads across LinkedIn accounts in turn, so each account gets an even share. */
export function rotateLeads<T>(leads: T[], accounts: string[]): Map<string, T[]> {
  const out = new Map<string, T[]>(accounts.map(a => [a, []]));
  if (!accounts.length) return out;
  leads.forEach((lead, i) => out.get(accounts[i % accounts.length] as string)?.push(lead));
  return out;
}

/** Pick the mailbox for the next email: the one already used for this lead, else the least used today. */
export function pickMailbox<M extends { id: string; sent_today: number; sent_day: string | null; daily_limit: number; paused: boolean; status: string; next_send_at: string | null }>(boxes: M[], sticky: string | null, now = new Date()): { box: M | null; wait: boolean } {
  const today = now.toISOString().slice(0, 10);
  const used = (m: M) => (m.sent_day === today ? m.sent_today : 0);
  const usable = (m: M) => !m.paused && m.status === "ok";
  const free = (m: M) => usable(m) && used(m) < m.daily_limit && !(m.next_send_at && new Date(m.next_send_at) > now);
  if (sticky) {
    const own = boxes.find(m => m.id === sticky);
    // Follow-ups stay in the same inbox and thread; wait for it rather than switching sender.
    if (own && usable(own)) return free(own) ? { box: own, wait: false } : { box: null, wait: true };
  }
  const ready = boxes.filter(free).sort((a, b) => used(a) / a.daily_limit - used(b) / b.daily_limit);
  return { box: ready[0] ?? null, wait: !ready.length && boxes.some(usable) };
}
