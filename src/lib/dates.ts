import { format } from 'date-fns';

/** The one date style: "21:31" for today, "Yesterday", otherwise "4 Dec". Never seconds. */
export function shortWhen(value: string | Date | null | undefined, now = new Date()): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  if (d.toDateString() === now.toDateString()) return format(d, 'HH:mm');
  if (d.toDateString() === new Date(now.getTime() - 86400000).toDateString()) return 'Yesterday';
  return format(d, d.getFullYear() === now.getFullYear() ? 'd MMM' : 'd MMM yyyy');
}

/** "2 min ago", "3 hours ago", then the short date. */
export function ago(value: string | null | undefined, now = new Date()): string {
  if (!value) return '—';
  const ms = now.getTime() - new Date(value).getTime();
  if (Number.isNaN(ms)) return '—';
  if (ms < 60000) return 'Just now';
  if (ms < 3600000) return `${Math.floor(ms / 60000)} min ago`;
  if (ms < 86400000 && new Date(value).toDateString() === now.toDateString()) { const h = Math.floor(ms / 3600000); return `${h} ${h === 1 ? 'hour' : 'hours'} ago`; }
  return shortWhen(value, now);
}

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase() || '?';
