import { z } from 'zod';

export const replyOutcome = z.enum(['unclassified', 'interested', 'booked', 'later', 'out_of_office', 'referral', 'not_interested', 'unsubscribe', 'automated', 'bounce']);
export const leadStage = z.enum(['new', 'hot', 'demo', 'won', 'lost', 'unqualified']);
export const emailReviewSchema = z.object({
  id: z.string().uuid(), revision: z.string().datetime({ offset: true }), classification: replyOutcome, stage: leadStage,
  nextStep: z.string().max(2000), returnAt: z.string().datetime().nullable(),
  draft: z.string().max(16000), assigneeId: z.string().uuid().nullable(),
});
export type ThreadMessage = { providerId: string; at: string; from: string; body: string; subject: string; inbound: boolean; messageId: string | null };
export const normalizedEmail = (s: string) => (s.match(/<([^<>]+)>/)?.[1] ?? s).trim().toLowerCase();
export function matchingInbound(messages: ThreadMessage[], email: string, since: string) {
  return messages.filter(m => m.inbound && normalizedEmail(m.from) === normalizedEmail(email) && Date.parse(m.at) >= Date.parse(since));
}
export function reviewedReturnAt(classification: string, value: string | null, now = new Date()) {
  if (!['out_of_office', 'later'].includes(classification)) return null;
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime()) || date <= now) throw new Error('Choose a future return or follow-up date');
  return date.toISOString();
}
export function plainReplyHtml(s: string) {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c).replace(/\n/g, '<br>');
}
export function threadReference(ref: string | null) {
  if (!ref) return null;
  try {
    const v: unknown = JSON.parse(ref);
    return z.object({ tid: z.string().min(1), mid: z.string().optional() }).parse(v);
  } catch { return null; }
}