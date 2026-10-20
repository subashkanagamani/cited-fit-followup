export function campaignReplyMetrics<T extends { campaign_id: string; replied_at: string | null; outcome: string }>(rows: T[], campaignId: string | undefined) {
  const leads = rows.filter(row => row.campaign_id === campaignId);
  const replied = leads.filter(row => row.replied_at);
  return { leads, replied: replied.length, replyRate: leads.length ? 100 * replied.length / leads.length : 0,
    positiveReplyRate: replied.length ? 100 * replied.filter(row => ['interested', 'booked'].includes(row.outcome)).length / replied.length : 0 };
}