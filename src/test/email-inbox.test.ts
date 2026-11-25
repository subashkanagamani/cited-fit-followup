import { describe, expect, it } from 'vitest';
import { emailReviewSchema, matchingInbound, reviewedReturnAt, threadReference, type ThreadMessage } from '@/lib/email-inbox';
import { mergeInbox } from '@/lib/unified-inbox';

describe('email reply evidence and review', () => {
  it('accepts database timestamps with UTC offsets for stale-reply protection', () => expect(emailReviewSchema.safeParse({id:'a2b6fc27-9c00-44c1-b5fc-af6fa2d47129',revision:'2026-11-25T03:00:00+00:00',classification:'out_of_office',stage:'hot',nextStep:'Review',returnAt:null,draft:'Draft',assigneeId:null}).success).toBe(true));
  const messages: ThreadMessage[] = [
    { providerId: 'self', from: 'sender@example.invalid', inbound: false, at: '2026-11-25T03:00:00Z', body: 'sent', subject: 'hello', messageId: null },
    { providerId: 'lead', from: 'Buyer <BUYER@example.invalid>', inbound: true, at: '2026-11-25T04:00:00Z', body: 'interested', subject: 'hello', messageId: null },
    { providerId: 'other', from: 'other@example.invalid', inbound: true, at: '2026-11-25T05:00:00Z', body: 'other person', subject: 'hello', messageId: null },
  ];
  it('only credits actual replies by the enrolled recipient', () => expect(matchingInbound(messages, 'buyer@example.invalid', '2026-11-25T00:00:00Z').map(m => m.providerId)).toEqual(['lead']));
  it('does not credit an earlier message as a new campaign reply', () => expect(matchingInbound(messages, 'buyer@example.invalid', '2026-11-25T04:30:00Z')).toEqual([]));
  it('keeps an unknown absence date for human review instead of inventing seven days', () => expect(reviewedReturnAt('out_of_office', null)).toBeNull());
  it('rejects a past reviewed absence date', () => expect(() => reviewedReturnAt('out_of_office', '2026-11-24T00:00:00Z', new Date('2026-11-25T00:00:00Z'))).toThrow('future'));
  it('preserves an explicitly reviewed return date', () => expect(reviewedReturnAt('out_of_office', '2026-12-01T09:00:00Z', new Date('2026-11-25T00:00:00Z'))).toBe('2026-12-01T09:00:00.000Z'));
  it('does not schedule a reviewed referral automatically', () => expect(reviewedReturnAt('referral', '2026-12-01T09:00:00Z')).toBeNull());
  it('fails closed without a valid provider thread identifier', () => { expect(threadReference('not json')).toBeNull(); expect(threadReference('{"mid":"one"}')).toBeNull(); expect(threadReference('{"tid":"thread1","mid":"m1"}')).toEqual({ tid: 'thread1', mid: 'm1' }); });
  it('classifies actual interested email replies as hot', () => { const rows = mergeInbox({ linkedin: [], whatsapp: [], email: [{ id: 'enrollment', threadId: 'thread', contact_id: 'lead', replied_at: '2026-11-25T00:00:00Z', name: 'Buyer', classification: 'interested', preview: 'Please send details' }] }); expect(rows[0]?.hot).toBe(true); expect(rows[0]?.key).toBe('em:thread'); });
});