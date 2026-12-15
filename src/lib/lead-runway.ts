import { dailyCap, sendingDayStart } from './sending-limits';

/*
 * Run-out projection for a LinkedIn account's connection-request queue. Walks forward day by day with the rules the
 * sender enforces (sending-limits.ts): daily limit with weekend/warm-up cuts, rolling 7-day weekly limit, pauses.
 */
export const DAY = 86400000;
export const dayKey = (t: number) => new Date(sendingDayStart(new Date(t))).toISOString().slice(0, 10);

/** Days until `remaining` requests are sent, from today, at the account's limits. null = cannot finish (paused or zero limits). */
export function projectRunOut(remaining: number, acc: { daily_invites: number; weekly_invites: number | null; ramp_days?: number | null; ramp_started_at?: string | null; invites_paused_until?: string | null }, sentByDay: Map<string, number>, now = new Date()) {
  if (remaining <= 0) return { days: 0, date: now.toISOString() };
  if (acc.daily_invites <= 0 || (acc.weekly_invites ?? 1) <= 0) return null;
  const sent = new Map(sentByDay);
  const pausedUntil = acc.invites_paused_until ? Date.parse(acc.invites_paused_until) : 0;
  const start = sendingDayStart(now).getTime();
  let left = remaining;
  for (let i = 0; i < 400; i++) {
    const t = start + i * DAY;
    const key = dayKey(t);
    if (t + DAY <= pausedUntil) continue;
    const cap = dailyCap(acc.daily_invites, acc, new Date(t + DAY / 2));
    let weekUsed = 0;
    for (let b = 1; b < 7; b++) weekUsed += sent.get(dayKey(t - b * DAY)) ?? 0;
    const already = sent.get(key) ?? 0;
    const room = Math.max(0, Math.min(cap - already, (acc.weekly_invites ?? Infinity) - weekUsed - already));
    const today = Math.min(room, left);
    sent.set(key, already + today);
    left -= today;
    if (left <= 0) return { days: i, date: new Date(t + DAY / 2).toISOString() };
  }
  return null;
}

