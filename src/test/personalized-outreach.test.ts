import { describe, expect, it } from 'vitest';
import { offeringProfileSchema, outreachBriefSchema, personalizedEmailSteps, recipientContent, validateDraftBatch, type OutreachDraft } from '@/lib/personalized-outreach';
const a: OutreachDraft = { contactId: 'a', angle: '', evidence: [], missingDetails: [], approved: true, messages: [{ subject: 'For Acme', body: 'Acme-specific idea' }, { subject: 'Follow-up', body: 'Acme next step' }] };
const b: OutreachDraft = { ...a, contactId: 'b', messages: [{ subject: 'For Beta', body: 'Beta-specific idea' }, { subject: 'Follow-up', body: 'Beta next step' }] };
describe('uploaded-lead personalized outreach', () => {
  it('keeps initial and follow-up content specific to each uploaded lead', () => {
    const steps = personalizedEmailSteps([a,b], 3);
    expect(recipientContent(steps[0]?.personalized, 'a')?.body).toBe('Acme-specific idea');
    expect(recipientContent(steps[0]?.personalized, 'b')?.body).toBe('Beta-specific idea');
    expect(recipientContent(steps[1]?.personalized, 'a')?.body).toBe('Acme next step');
    expect(steps[1]?.delay_days).toBe(3);
  });
  it('does not replace an absent personalized lead with shared copy', () => {
    expect(() => recipientContent({ a: a.messages[0] }, 'b')).toThrow('missing');
    expect(recipientContent(undefined, 'b')).toBeNull();
    expect(() => recipientContent(null, 'b')).toThrow('missing');
  });
  it('cannot create campaigns from unapproved drafts', () => {
    expect(() => personalizedEmailSteps([{ ...a, approved: false }], 3)).toThrow('approve');
  });
  it('only generates for the supplied leads, with complete follow-ups', () => {
    expect(() => validateDraftBatch([a,b], ['a'], 2)).toThrow('unexpected');
    expect(() => validateDraftBatch([a], ['a','b'], 2)).toThrow('every lead');
    expect(() => validateDraftBatch([a], ['a'], 3)).toThrow('incomplete');
    expect(validateDraftBatch([a,b], ['a','b'], 2)).toHaveLength(2);
  });
  it('carries a structured offering profile for offer-vs-lead comparison', () => {
    const brief = outreachBriefSchema.parse({ offer: 'Compliance automation', audience: '', goal: 'Book a call', tone: 'Professional', language: 'English', channel: 'email', followups: 1, delayDays: 3, offering: { company: 'RevoLogic', website: 'https://example.com', offering: 'Compliance automation platform', valueProps: 'Cuts audit prep time', differentiators: 'Done-for-you setup', proofPoints: '50 finance teams', location: 'Chennai, India', companySize: '11-50', industry: 'B2B software', targetMarket: 'Finance teams', pricing: 'From $500/mo' } });
    expect(brief.offering?.differentiators).toBe('Done-for-you setup');
    expect(brief.offering?.location).toBe('Chennai, India');
    expect(brief.offering?.companySize).toBe('11-50');
    expect(offeringProfileSchema.safeParse({ company: 'x' }).success).toBe(false);
    expect(offeringProfileSchema.safeParse({ company: 'x', location: 'y' }).success).toBe(false);
    expect(outreachBriefSchema.safeParse({ offer: 'O', audience: '', goal: 'G', tone: 'T', language: 'L', channel: 'email', followups: 0, delayDays: 1 }).success).toBe(true);
  });
});