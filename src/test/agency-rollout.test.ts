import { describe, expect, it } from 'vitest';
import { campaignBrief, mailboxReadiness, reportCsv, reportDates, reportTotals, type AgencyReportRow } from '@/lib/agency-rollout';

describe('agency rollout rules', () => {
  it('requires a target buyer brief before review', () => {
    expect(campaignBrief.safeParse({ icp: 'short', geography: '', companySize: '', roles: '', exclusions: '', language: 'English' }).success).toBe(false);
  });
  it('blocks primary domains and subdomains for cold mailboxes', () => {
    const mb = { email: 'sales@client.com', status: 'ok', paused: false, provider: 'GOOGLE', daily_limit: 25 };
    expect(mailboxReadiness(mb, 'client.com', true).ready).toBe(false);
    expect(mailboxReadiness({ ...mb, email: 'sales@mail.client.com' }, 'client.com', true).ready).toBe(false);
    expect(mailboxReadiness({ ...mb, email: 'sales@outreach-client.com' }, 'client.com', true).ready).toBe(true);
  });
  it('keeps new cold mailbox recommendations at 25 and domain at 125', () => {
    expect(mailboxReadiness({ email: 'a@outreach.com', status: 'ok', paused: false, provider: 'GOOGLE', daily_limit: 25 }, 'client.com', true)).toMatchObject({ recommendedDaily: 25, domainDaily: 125 });
  });
  it('does not pretend SMTP has automatic reply checks', () => {
    expect(mailboxReadiness({ email: 'a@outreach.com', status: 'ok', paused: false, provider: 'MAIL', daily_limit: 25 }, 'client.com', true).ready).toBe(false);
  });
  it('keeps estimates separate from invoiced costs', () => {
    const row: AgencyReportRow = { workspace_id: 'w', client_name: '=unsafe', linkedin_sent: 2, linkedin_connected: 1, linkedin_replied: 1, email_sent: 3, email_replied: 2, first_touch: 1, follow_up: 2, marketing_sent: 4, bounced: 1, complained: 0, hot_leads: 1, estimated_micros: 1500000, invoiced_micros: 2000000 };
    expect(reportTotals([row])).toEqual({ sent: 9, replies: 3, estimated: 1500000, invoiced: 2000000 });
    expect(reportCsv([row])).toContain('"\'=unsafe"');
  });
  it('rejects reversed and overly long report ranges', () => {
    const agencyId = '00000000-0000-4000-8000-000000000001';
    expect(reportDates.safeParse({ agencyId, from: '2026-11-25', to: '2026-11-24' }).success).toBe(false);
    expect(reportDates.safeParse({ agencyId, from: '2025-01-01', to: '2026-11-25' }).success).toBe(false);
  });
});