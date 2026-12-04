import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

/**
 * The one definition of each outreach number. Home, Campaigns and Reports all read from here,
 * so the same metric over the same period always shows the same value.
 */
export type OutreachTotals = { contacted: number; requests: number; accepted: number; replied: number; meetings: number; interested?: number };

/** Both rates use one base everywhere: prospects contacted. */
export function outreachRates(t: OutreachTotals) {
  return {
    acceptance: t.contacted ? (100 * t.accepted) / t.contacted : 0,
    reply: t.contacted ? (100 * t.replied) / t.contacted : 0,
  };
}

type EventRow = { kind: string; contact_id: string | null; created_at: string };
type EnrollmentRow = { connected_at: string | null; replied_at: string | null; outcome: string };

/** Requests sent that nobody has accepted yet. */
export const pendingInvites = (t: OutreachTotals) => Math.max(0, t.requests - t.accepted);

/** "13.4%" with one decimal, "0%" when there is nothing to divide by. */
export const rate = (part: number, whole: number) => !whole ? '0%' : `${(Math.round((1000 * part) / whole) / 10).toString()}%`;

/** Counts for one period; `since` omitted means all time. */
export function countOutreach(events: EventRow[], enrollments: EnrollmentRow[], since?: string): OutreachTotals {
  const within = (at: string | null) => !!at && (!since || at >= since);
  const sent = events.filter(e => within(e.created_at) && (e.kind === 'invite' || e.kind === 'message'));
  return {
    contacted: new Set(sent.map(e => e.contact_id).filter(Boolean)).size,
    requests: sent.filter(e => e.kind === 'invite').length,
    accepted: enrollments.filter(e => within(e.connected_at)).length,
    replied: enrollments.filter(e => within(e.replied_at)).length,
    meetings: enrollments.filter(e => e.outcome === 'booked' && (!since || within(e.replied_at) || within(e.connected_at))).length,
    interested: enrollments.filter(e => ['interested', 'qualified', 'booked', 'won'].includes(e.outcome) && (!since || within(e.replied_at) || within(e.connected_at))).length,
  };
}

export function periodLabel(days: number | null) { return days ? `Last ${days} days` : 'All time'; }

export function useOutreachTotals(days: number | null) {
  return useQuery({
    queryKey: ['outreach-totals', days],
    staleTime: 60000,
    queryFn: async () => {
      const since = days ? new Date(Date.now() - days * 86400000).toISOString() : undefined;
      let events = supabase.from('outreach_action_events').select('kind,contact_id,created_at').in('kind', ['invite', 'message']).in('status', ['sent', 'uncertain']).limit(20000);
      if (since) events = events.gte('created_at', since);
      const [e, n] = await Promise.all([events, supabase.from('linkedin_enrollments').select('connected_at,replied_at,outcome').limit(20000)]);
      if (e.error) throw e.error; if (n.error) throw n.error;
      return countOutreach(e.data ?? [], n.data ?? [], since);
    },
  });
}
