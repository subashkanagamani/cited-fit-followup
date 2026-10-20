import { expect, it } from 'vitest';
import { campaignReplyMetrics } from '@/lib/campaign-metrics';

it('counts replies only in the selected campaign', () => {
  const rows = [{ campaign_id: 'a', replied_at: '2026-10-20', outcome: 'interested' }, { campaign_id: 'a', replied_at: null, outcome: 'none' }, { campaign_id: 'b', replied_at: '2026-10-20', outcome: 'booked' }];
  expect(campaignReplyMetrics(rows, 'a').replyRate).toBe(50);
  expect(campaignReplyMetrics(rows, 'a').positiveReplyRate).toBe(100);
  expect(campaignReplyMetrics(rows, 'missing').replied).toBe(0);
});