import { z } from 'zod';
import { outreachBriefSchema } from './personalized-outreach';

export const researchChannels = ['email', 'linkedin', 'whatsapp'] as const;
export type ResearchChannel = typeof researchChannels[number];
export const researchSourceSchema = z.object({
  id: z.string(), url: z.string().url(), title: z.string(), text: z.string().max(16000),
  fetchedAt: z.string(), kind: z.enum(['company', 'profile', 'resource']),
}).strict();
export type ResearchSource = z.infer<typeof researchSourceSchema>;
export const qualificationSchema = z.object({
  companySummary: z.string(), roleSummary: z.string(),
  fit: z.enum(['buyer', 'competitor', 'poor_fit', 'unknown']), score: z.number().int().min(0).max(5),
  confidence: z.enum(['low', 'medium', 'high']), service: z.string(), rationale: z.string(),
  facts: z.array(z.object({ fact: z.string(), sourceId: z.string(), quote: z.string() }).strict()),
  opportunities: z.array(z.string()), missingDetails: z.array(z.string()),
}).strict();
export type Qualification = z.infer<typeof qualificationSchema>;
const messageSchema = z.object({ subject: z.string(), body: z.string().min(1).max(4000) }).strict();
const channelSchema = z.object({ primary: z.array(messageSchema), alternative: z.array(messageSchema) }).strict();
export const researchCopySchema = z.object({
  angle: z.string(), email: channelSchema, linkedin: channelSchema, whatsapp: channelSchema,
  checks: z.array(z.string()),
}).strict();
export type ResearchCopy = z.infer<typeof researchCopySchema>;
export const researchRequestSchema = z.object({
  name: z.string().trim().min(1).max(100), contactIds: z.array(z.string().uuid()).min(1).max(2000),
  brief: outreachBriefSchema, projectId: z.string().uuid().optional(), requestKey: z.string().uuid(),
});

/** Only public HTTPS hostnames may be submitted to a remote research service. */
export function publicResearchUrl(raw: string): string | null {
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) return null;
    if (!host.includes('.') || host.includes(':') || /^[\d.]+$/.test(host) || /(^|\.)(localhost|local|internal|test|invalid)$/.test(host)) return null;
    if (/(^|\.)(metadata\.google\.internal|nip\.io|sslip\.io|lvh\.me)$/.test(host)) return null;
    url.hash = ''; return url.toString();
  } catch { return null; }
}
const normalize = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();
export function groundedQualification(result: Qualification, sources: ResearchSource[]): Qualification {
  const facts = result.facts.filter(f => {
    const source = sources.find(s => s.id === f.sourceId);
    return source && normalize(f.quote).length >= 16 && normalize(source.text).includes(normalize(f.quote));
  });
  if (!facts.length) return { ...result, facts: [], fit: 'unknown', score: 0, confidence: 'low', missingDetails: [...result.missingDetails, 'No verifiable source excerpts'] };
  return { ...result, facts };
}
export function researchCanPitch(q: Qualification, sources: ResearchSource[], now = Date.now()) {
  return q.fit === 'buyer' && q.score >= 3 && q.confidence !== 'low' && q.facts.length > 0 &&
    sources.length > 0 && sources.every(s => Number.isFinite(Date.parse(s.fetchedAt)) && now - Date.parse(s.fetchedAt) <= 30 * 86400000);
}
export function validateResearchCopy(copy: ResearchCopy, followups: number) {
  for (const channel of researchChannels) for (const variant of ['primary', 'alternative'] as const) {
    const messages = copy[channel][variant];
    if (messages.length !== followups + 1) throw new Error('AI returned an incomplete content package');
    for (const m of messages) {
      if (/\{\{|\}\}|\[insert|\[your|<\/?(?:script|iframe)/i.test(m.body + m.subject)) throw new Error('Unresolved placeholders or unsafe content require a new draft');
      if (channel === 'email' && (m.subject.length > 100 || m.body.split(/\s+/).length > 180)) throw new Error('Email copy exceeded the review limits');
      if (channel === 'linkedin' && m.body.length > 800) throw new Error('LinkedIn copy exceeded 800 characters');
    }
  }
  return copy;
}
export function researchRecovery(status: number, attempts: number) {
  if (status === 402 || status === 403 || status === 401) return 'pause' as const;
  if ((status === 429 || status >= 500) && attempts < 3) return 'retry' as const;
  return 'failed' as const;
}