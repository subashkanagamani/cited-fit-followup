import { z } from 'zod';

/** Structured picture of what WE sell, saved per workspace and compared against each lead's own services. */
export const offeringProfileSchema = z.object({
  company: z.string().max(200),
  website: z.string().max(500),
  offering: z.string().max(3000),
  valueProps: z.string().max(2000),
  differentiators: z.string().max(2000),
  proofPoints: z.string().max(2000),
  location: z.string().max(500),
  companySize: z.string().max(200),
  industry: z.string().max(300),
  targetMarket: z.string().max(1000),
  pricing: z.string().max(1000),
});
export type OfferingProfile = z.infer<typeof offeringProfileSchema>;
export const emptyOffering: OfferingProfile = { company: '', website: '', offering: '', valueProps: '', differentiators: '', proofPoints: '', location: '', companySize: '', industry: '', targetMarket: '', pricing: '' };

export const outreachBriefSchema = z.object({
  offer: z.string().trim().min(1).max(5000),
  offering: offeringProfileSchema.optional(),
  audience: z.string().max(2000),
  goal: z.string().trim().min(1).max(1000),
  tone: z.string().min(1).max(200),
  language: z.string().min(1).max(100),
  channel: z.enum(['email', 'linkedin']),
  followups: z.number().int().min(0).max(3),
  delayDays: z.number().int().min(1).max(30),
});
export type OutreachBrief = z.infer<typeof outreachBriefSchema>;
export const outreachDraftSchema = z.object({
  contactId: z.string().uuid(),
  angle: z.string().max(2000),
  evidence: z.array(z.string().max(1000)).max(20),
  missingDetails: z.array(z.string().max(500)).max(20),
  messages: z.array(z.object({ subject: z.string().max(200), body: z.string().trim().min(1).max(4000) })).min(1).max(4),
  approved: z.boolean(),
  researchItemId: z.string().uuid().optional(),
  researchVariant: z.enum(['primary', 'alternative']).optional(),
});
export type OutreachDraft = z.infer<typeof outreachDraftSchema>;
export type PersonalizedContent = Record<string, { subject: string; body: string }>;

/** A personalized campaign must never fall back to another recipient's copy. */
export function recipientContent(map: unknown, contactId: string): { subject: string; body: string } | null {
  if (map === undefined) return null;
  if (map === null) throw new Error('Personalized message missing for this lead — review campaign content');
  const parsed = z.record(z.object({ subject: z.string(), body: z.string().min(1) })).safeParse(map);
  if (!parsed.success || !parsed.data[contactId]) throw new Error('Personalized message missing for this lead — review campaign content');
  return parsed.data[contactId];
}

export function validateDraftBatch(drafts: OutreachDraft[], ids: string[], count: number) {
  const allowed = new Set(ids);
  const seen = new Set<string>();
  for (const draft of drafts) {
    if (!allowed.has(draft.contactId) || seen.has(draft.contactId)) throw new Error('AI returned an unexpected or duplicate lead');
    if (draft.messages.length !== count) throw new Error('AI returned an incomplete sequence. Your existing drafts are unchanged.');
    seen.add(draft.contactId);
  }
  if (seen.size !== allowed.size) throw new Error('AI did not return a draft for every lead. Your existing drafts are unchanged.');
  return drafts;
}

export function personalizedEmailSteps(drafts: OutreachDraft[], delayDays: number) {
  if (!drafts.length || drafts.some(d => !d.approved)) throw new Error('Review and approve the selected drafts first');
  const count = drafts[0]?.messages.length ?? 0;
  if (!count || drafts.some(d => d.messages.length !== count)) throw new Error('Every lead needs the same number of sequence steps');
  return Array.from({ length: count }, (_, i) => ({
    type: 'email' as const, delay_days: i === 0 ? 0 : delayDays, new_thread: i === 0,
    subject: '{{first_name}}', body: 'Hi {{first_name}},',
    personalized: Object.fromEntries(drafts.map(d => [d.contactId, d.messages[i]])) as PersonalizedContent,
  }));
}