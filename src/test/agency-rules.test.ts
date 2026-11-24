import { describe, expect, it } from 'vitest';
import { coldDomainAllowed, healthPauseReason, knowledgeSchema, moneyMicros, mailboxProjectAllowed } from '@/lib/agency-rules';
import { projectFileLimit, validateProjectFile } from '@/lib/project-files';

describe('agency safeguards', () => {
  it('does not let an unassigned sequence bypass a mailbox project budget', () => {
    expect(mailboxProjectAllowed(null, 'project-a')).toBe(false);
    expect(mailboxProjectAllowed('project-b', 'project-a')).toBe(false);
    expect(mailboxProjectAllowed('project-a', 'project-a')).toBe(true);
    expect(mailboxProjectAllowed('project-a', null)).toBe(true);
  });
  it('accepts a 25 MB project file and rejects larger files', () => {
    expect(() => validateProjectFile({ name: 'knowledge.pdf', size: projectFileLimit })).not.toThrow();
    expect(() => validateProjectFile({ name: 'knowledge.pdf', size: projectFileLimit + 1 })).toThrow('25 MB');
  });
  it('blocks the client primary domain and its subdomains for cold email', () => {
    expect(coldDomainAllowed('person@client.com', 'https://www.client.com')).toBe(false);
    expect(coldDomainAllowed('person@sales.client.com', 'client.com')).toBe(false);
    expect(coldDomainAllowed('person@client-mail.com', 'client.com')).toBe(true);
  });
  it('pauses above 3% bounces, not at 3%', () => {
    expect(healthPauseReason(100, 3, 0)).toBeNull();
    expect(healthPauseReason(100, 4, 0)).toBe('Bounce rate exceeds 3%');
  });
  it('pauses above 0.1% complaints, not at 0.1%', () => {
    expect(healthPauseReason(1000, 0, 1)).toBeNull();
    expect(healthPauseReason(1000, 0, 2)).toBe('Complaint rate exceeds 0.1%');
  });
  it('preserves fractional provider costs and rejects negative spend', () => {
    expect(moneyMicros(0.0001)).toBe(100);
    expect(() => moneyMicros(-1)).toThrow();
  });
  it('requires a workspace project identity for every knowledge entry', () => {
    expect(knowledgeSchema.safeParse({ projectId: 'other-workspace', kind: 'fact', title: 'Pricing', body: 'Verified fact' }).success).toBe(false);
  });
});