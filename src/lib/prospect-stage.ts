/**
 * The one stage set. A prospect's stage is worked out from what actually happened
 * (sent → Contacted, accepted → Connected, reply → Replied) plus the outcome marked in the Inbox,
 * so Prospects, Pipeline, Inbox and Reports can never disagree.
 */
export type Stage = 'not_contacted' | 'contacted' | 'connected' | 'replied' | 'interested' | 'meeting' | 'won' | 'lost';

export const STAGE_LABEL: Record<Stage, string> = { not_contacted: 'Not contacted', contacted: 'Contacted', connected: 'Connected', replied: 'Replied', interested: 'Interested', meeting: 'Meeting', won: 'Won', lost: 'Not interested' };
export const BOARD_STAGES = ['contacted', 'connected', 'replied', 'interested', 'meeting', 'won'] as const satisfies readonly Stage[];
export const STAGE_RANK: Record<Stage, number> = { not_contacted: 0, contacted: 1, connected: 2, replied: 3, interested: 4, meeting: 5, won: 6, lost: 7 };

const has = (list: string[], v?: string | null) => !!v && list.includes(v);

export function stageOf(p: { contacted: boolean; connected_at?: string | null; replied_at?: string | null; outcome?: string | null; classification?: string | null }): Stage {
  if (has(['won'], p.outcome)) return 'won';
  // 'unqualified' is the value every enrollment starts with, so it means "no outcome yet", never lost.
  if (has(['lost', 'not_interested'], p.outcome) || p.classification === 'not_interested') return 'lost';
  if (has(['booked'], p.outcome) || p.classification === 'booked') return 'meeting';
  if (has(['interested', 'qualified'], p.outcome) || p.classification === 'interested') return 'interested';
  if (p.replied_at) return 'replied';
  if (p.connected_at) return 'connected';
  return p.contacted ? 'contacted' : 'not_contacted';
}

/** Outcome buttons in the Inbox → the value stored on the conversation and on the campaign enrollment. */
export const OUTCOMES = { interested: { classification: 'interested', outcome: 'interested', label: 'Interested' }, not_interested: { classification: 'not_interested', outcome: 'lost', label: 'Not interested' }, booked: { classification: 'booked', outcome: 'booked', label: 'Meeting booked' } } as const;
export type OutcomeKey = keyof typeof OUTCOMES;
