import { format } from 'date-fns';

/**
 * Mirrors the sending limiter in the database (`outreach_reserve_action`) so every screen shows
 * the limit that is really enforced: a sending day runs midnight to midnight UTC, the limit is
 * halved on Saturday and Sunday (India time) and scaled down while an account warms up.
 */
type Ramp = { ramp_days?: number | null; ramp_started_at?: string | null };

/** Start of the current sending day. */
export const sendingDayStart = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

/** The number that can really be sent today for a configured daily limit. */
export function dailyCap(limit: number, account: Ramp, now = new Date()): number {
  let factor = 1;
  const days = account.ramp_days ?? 0;
  if (days > 0 && account.ramp_started_at) {
    const day = Math.floor((sendingDayStart(now).getTime() - Date.parse(`${account.ramp_started_at}T00:00:00Z`)) / 86400000) + 1;
    factor = Math.min(1, Math.max(0.25, day / days));
  }
  const weekday = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', weekday: 'short' }).format(now);
  if (weekday === 'Sat' || weekday === 'Sun') factor *= 0.5;
  return Math.max(1, Math.floor(limit * factor));
}

/** Clock time, in the viewer's own timezone, at which today's count starts again. */
export const countResetsAt = (now = new Date()) => format(new Date(sendingDayStart(now).getTime() + 86400000), 'HH:mm');
