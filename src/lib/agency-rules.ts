import { z } from 'zod';
import { emptyOffering, offeringProfileSchema } from './personalized-outreach';

export const projectSchema = z.object({
  id: z.string().uuid().optional(), name: z.string().trim().min(1).max(200),
  website: z.union([z.string().url().max(500), z.literal('')]),
  status: z.enum(['draft', 'ready', 'failed', 'archived']),
  profile: offeringProfileSchema,
  competitors: z.array(z.string().trim().min(1).max(253)).max(100),
  booking_url: z.union([z.string().url().max(1000), z.literal('')]),
  reply_cc: z.array(z.string().email()).max(20),
  personas: z.array(z.object({ name: z.string().max(100), title: z.string().max(200), signature: z.string().max(5000) })).max(20),
});
export type ProjectInput = z.infer<typeof projectSchema>;
export const emptyProject: ProjectInput = { name: '', website: '', status: 'draft', profile: emptyOffering, competitors: [], booking_url: '', reply_cc: [], personas: [] };
export const knowledgeSchema = z.object({ id: z.string().uuid().optional(), projectId: z.string().uuid(), kind: z.enum(['fact', 'document', 'file']), title: z.string().trim().min(1).max(200), body: z.string().trim().min(1).max(100000), file_path: z.string().max(1000).optional(), byte_size: z.number().int().min(0).max(25 * 1024 * 1024).optional() });

export function moneyMicros(value: number) {
  if (!Number.isFinite(value) || value < 0 || value > 100000000) throw new Error('Enter a valid nonnegative amount');
  return Math.round(value * 1000000);
}
export function mailboxProjectAllowed(sequenceProject: string | null, mailboxProject: string | null) {
  return mailboxProject === null || mailboxProject === sequenceProject;
}
export function healthPauseReason(sent: number, bounces: number, complaints: number) {
  if (sent <= 0) return null;
  if (complaints / sent > 0.001) return 'Complaint rate exceeds 0.1%';
  if (bounces / sent > 0.03) return 'Bounce rate exceeds 3%';
  return null;
}
export function coldDomainAllowed(sender: string, primary: string) {
  const clean = (value: string) => value.toLowerCase().replace(/^https?:\/\//, '').split('/')[0]?.replace(/^www\./, '') ?? '';
  const domain = clean(sender.split('@')[1] ?? '');
  const company = clean(primary);
  return !!domain && !!company && domain !== company && !domain.endsWith(`.${company}`);
}