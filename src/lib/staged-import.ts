import { z } from 'zod';

export const IMPORT_MAX_ROWS = 30000;
export const IMPORT_BATCH_ROWS = 250;
export const importContactSchema = z.object({
  first_name: z.string().max(1000).default(''), last_name: z.string().max(1000).optional(),
  email: z.string().max(1000).optional(), linkedin_url: z.string().max(1000).optional(),
  mobile: z.string().max(1000).optional(), phone: z.string().max(1000).optional(),
  job_title: z.string().max(1000).optional(), headline: z.string().max(1000).optional(),
  company: z.string().max(1000).optional(), city: z.string().max(1000).optional(),
  state: z.string().max(1000).optional(), country: z.string().max(1000).optional(),
  time_zone: z.string().max(100).optional(), tags: z.array(z.string().max(100)).max(100).default([]),
  outreach_context: z.string().max(1000).optional(),
  company_website: z.string().max(1000).optional(),
  company_size: z.string().max(1000).optional(),
  company_services: z.string().max(1000).optional(),
  resource_urls: z.string().max(1000).optional(),
});
export const startImportSchema = z.object({ source: z.string().trim().min(1).max(200), total: z.number().int().min(1).max(IMPORT_MAX_ROWS), listId: z.string().uuid().nullable().default(null), listName: z.string().trim().max(120).default('') });
export const stageImportSchema = z.object({ id: z.string().uuid(), offset: z.number().int().min(0).max(IMPORT_MAX_ROWS - 1), rows: z.array(importContactSchema).min(1).max(IMPORT_BATCH_ROWS) });
export const importIdentity = (email: string, linkedin: string) => ({ email: email.trim().toLowerCase(), linkedin: linkedin.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[?#]/)[0]?.replace(/\/+$/, '') ?? '' });
export function importProblem(row: z.infer<typeof importContactSchema>) {
  if (!row.first_name.trim()) return 'First name is required';
  if (row.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email.trim())) return 'Invalid email syntax (not externally verified)';
  if (row.time_zone) { try { new Intl.DateTimeFormat('en', { timeZone: row.time_zone }); } catch { return 'Invalid time zone'; } }
  return null;
}