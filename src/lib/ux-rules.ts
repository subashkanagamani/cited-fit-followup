/** Shared display rules so every screen words numbers, alerts and activity the same way. */

/** Smallest previous-period count for which a % change is meaningful. */
export const MIN_CHANGE_BASE = 10;

/** % change against the previous period, or null when the previous period is too small to compare. */
export function periodChange(current: number, previous: number): number | null {
  if (previous < MIN_CHANGE_BASE) return null;
  return Math.round(((current - previous) / previous) * 100);
}

export type AlertEvent = { id: string; kind: string; title: string; message: string; created_at: string; read: boolean };
export type AlertGroup = { key: string; kind: string; title: string; message: string; count: number; latest: string; ids: string[]; unread: number };

const CAUSES: [RegExp, string][] = [
  [/sending paused/i, 'Sending paused — a daily or weekly sending limit was reached'],
  [/dispatch reserved/i, 'A send was interrupted — check it reached the prospect before retrying'],
  [/character limit/i, 'A message is too long for LinkedIn'],
  [/error 5\d\d/i, 'LinkedIn was temporarily unavailable'],
];

/** Plain-language cause for a blocked-outreach message. */
export function alertCause(message: string) {
  const text = message.trim();
  return CAUSES.find(([pattern]) => pattern.test(text))?.[1] ?? text;
}

/** One alert per cause per day: identical alerts on the same day collapse into a single counted group. */
export function groupAlerts(events: AlertEvent[]): AlertGroup[] {
  const groups = new Map<string, AlertGroup>();
  for (const e of events) {
    // Only blocked-outreach alerts are grouped by cause; leads, chats and system alerts are individual events.
    const single = e.kind !== 'blocked_campaign';
    const cause = single ? e.message : alertCause(e.message);
    const key = single ? e.id : `${e.kind}|${cause}|${e.created_at.slice(0, 10)}`;
    const g = groups.get(key);
    if (g) { g.count++; g.ids.push(e.id); if (!e.read) g.unread++; if (e.created_at > g.latest) g.latest = e.created_at; }
    else groups.set(key, { key, kind: e.kind, title: e.title, message: cause, count: 1, latest: e.created_at, ids: [e.id], unread: e.read ? 0 : 1 });
  }
  return [...groups.values()].sort((a, b) => b.latest.localeCompare(a.latest));
}

const ACTIVITY: [RegExp, string][] = [
  [/^LinkedIn reply:/i, 'replied on LinkedIn'],
  [/^Accepted your LinkedIn connection request/i, 'accepted your connection request'],
  [/(view[_ ]profile)/i, 'had their LinkedIn profile viewed'],
  [/(send[_ ]invitation)/i, 'was sent a connection request'],
  [/(send[_ ]message)/i, 'was sent a LinkedIn message'],
  [/(withdraw[_ ]invitation)/i, 'had a connection request withdrawn'],
  [/^Replied to a sales sequence email/i, 'replied to your email'],
  [/^Sequence email sent/i, 'was sent an email'],
  [/^Email sent/i, 'was sent an email'],
  [/^WhatsApp sent/i, 'was sent a WhatsApp message'],
];

/** Activity in plain words with the person's name; null for system records nobody needs to read. */
export function activityText(kind: string, summary: string, name?: string | null): string | null {
  if (kind === 'audit' || /^[a-z0-9_]+ (updated|created|deleted)$/.test(summary.trim())) return null;
  const match = ACTIVITY.find(([pattern]) => pattern.test(summary));
  if (!match) return name ? `${name}: ${summary}` : summary;
  return `${name || 'A prospect'} ${match[1]}`;
}
