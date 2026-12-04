import { useMemo } from 'react';
import { useOutreachBoard } from './outreach-board';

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

/** Totals for a period, worked out from the same cached read every other screen uses. */
export function useOutreachTotals(days: number | null) {
  const board = useOutreachBoard();
  const data = useMemo(() => board.data ? countOutreach(board.data.events, board.data.enrollments, days ? new Date(Date.now() - days * 86400000).toISOString() : undefined) : undefined, [board.data, days]);
  return { data, isPending: board.isPending, error: board.error };
}
