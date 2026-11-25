import { z } from 'zod';

export const reviewChannel = z.enum(['linkedin_campaigns', 'email_sequences', 'email_campaigns']);
export const campaignBrief = z.object({
  icp: z.string().trim().min(10).max(3000),
  geography: z.string().max(1000),
  companySize: z.string().max(500),
  roles: z.string().max(1000),
  exclusions: z.string().max(2000),
  language: z.string().trim().min(1).max(100),
});
export type CampaignBrief = z.infer<typeof campaignBrief>;
export const emptyBrief: CampaignBrief = { icp: '', geography: '', companySize: '', roles: '', exclusions: '', language: 'English' };
export const notificationSettings = z.object({ hot_lead: z.boolean(), blocked_campaign: z.boolean(), daily_digest: z.boolean() });
export const reportDates = z.object({ agencyId: z.string().uuid(), from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).refine(v => {
  const days = (Date.parse(v.to) - Date.parse(v.from)) / 86400000;
  return Number.isFinite(days) && days >= 0 && days <= 366;
}, 'Choose a date range of at most 366 days');

export function mailboxReadiness(m: { email: string; status: string; paused: boolean; provider: string; daily_limit: number }, primaryDomain: string | null, cold: boolean) {
  const domain = m.email.split('@')[1]?.toLowerCase() ?? '';
  const primary = primaryDomain?.toLowerCase();
  const reasons: string[] = [];
  if (m.status !== 'ok') reasons.push('Reconnect this mailbox');
  if (m.paused) reasons.push('Mailbox is paused');
  if (cold && (!primary || !domain || domain === primary || domain.endsWith(`.${primary}`))) reasons.push('Use a separate outreach domain');
  if (cold && m.provider === 'MAIL') reasons.push('Automatic reply checks unavailable for SMTP');
  return { ready: reasons.length === 0, reasons, domain, recommendedDaily: 25, domainDaily: 125 };
}

export type AgencyReportRow = {
  workspace_id: string; client_name: string; linkedin_sent: number; linkedin_connected: number; linkedin_replied: number;
  email_sent: number; email_replied: number; first_touch: number; follow_up: number; marketing_sent: number;
  bounced: number; complained: number; hot_leads: number; estimated_micros: number; invoiced_micros: number;
};
export function reportTotals(rows: AgencyReportRow[]) {
  return rows.reduce((a, r) => ({ sent: a.sent + r.linkedin_sent + r.email_sent + r.marketing_sent, replies: a.replies + r.linkedin_replied + r.email_replied, estimated: a.estimated + r.estimated_micros, invoiced: a.invoiced + r.invoiced_micros }), { sent: 0, replies: 0, estimated: 0, invoiced: 0 });
}
export function reportCsv(rows: AgencyReportRow[]) {
  const keys: (keyof AgencyReportRow)[] = ['client_name','linkedin_sent','linkedin_connected','linkedin_replied','email_sent','email_replied','first_touch','follow_up','marketing_sent','bounced','complained','hot_leads','estimated_micros','invoiced_micros'];
  const cell = (v: string | number) => `"${String(v).replace(/^[=+@-]/, "'$&").replaceAll('"', '""')}"`;
  return [keys.join(','), ...rows.map(r => keys.map(k => cell(r[k])).join(','))].join('\r\n');
}