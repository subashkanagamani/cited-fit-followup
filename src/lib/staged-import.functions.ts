import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { stageImportSchema, startImportSchema } from './staged-import';
const jobSchema = z.object({ id: z.string().uuid() });
export const startLeadImport = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => startImportSchema.parse(v)).handler(async ({ data, context }) => {
  const r = await context.supabase.rpc('start_lead_import', { _source: data.source, _total: data.total, ...(data.listId ? { _list: data.listId } : {}), _list_name: data.listName });
  if (r.error) throw new Error(r.error.message);
  return r.data;
});
export const stageLeadImport = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => stageImportSchema.parse(v)).handler(async ({ data, context }) => {
  const r = await context.supabase.rpc('stage_lead_import', { _job: data.id, _offset: data.offset, _rows: data.rows });
  if (r.error) throw new Error(r.error.message);
  return r.data;
});
export const listLeadImports = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const r = await context.supabase.from('lead_import_jobs').select('*').order('created_at', { ascending: false }).limit(100);
  if (r.error) throw new Error(r.error.message);
  return r.data ?? [];
});
export const leadImportRows = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => jobSchema.extend({ page: z.number().int().min(1).default(1), size: z.number().int().min(10).max(100).default(25), state: z.enum(['all','ready','invalid','excluded','imported','duplicate','suppressed']).default('all') }).parse(v)).handler(async ({ data, context }) => {
  let q = context.supabase.from('lead_import_rows').select('*', { count: 'exact' }).eq('job_id', data.id);
  if (data.state !== 'all') q = q.eq('state', data.state);
  const r = await q.order('row_number').range((data.page - 1) * data.size, data.page * data.size - 1);
  if (r.error) throw new Error(r.error.message);
  return { rows: r.data ?? [], total: r.count ?? 0 };
});
export const reviewLeadImport = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => jobSchema.extend({ rows: z.array(z.number().int().min(1).max(30000)).min(1).max(250), exclude: z.boolean() }).parse(v)).handler(async ({ data, context }) => {
  const r = await context.supabase.rpc('review_lead_import_rows', { _job: data.id, _rows: data.rows, _exclude: data.exclude });
  if (r.error) throw new Error(r.error.message);
  return { ok: true };
});
export const commitLeadImport = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => jobSchema.parse(v)).handler(async ({ data, context }) => {
  const r = await context.supabase.rpc('commit_lead_import', { _job: data.id });
  if (r.error) throw new Error(r.error.message);
  return z.object({ remaining: z.number(), contactIds: z.array(z.string()) }).parse(r.data);
});
export const exportLeadImport = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => jobSchema.extend({ offset: z.number().int().min(0).max(30000) }).parse(v)).handler(async ({ data, context }) => {
  const r = await context.supabase.from('lead_import_rows').select('row_number,state,reason,contact_id,payload').eq('job_id', data.id).order('row_number').range(data.offset, data.offset + 999);
  if (r.error) throw new Error(r.error.message);
  return r.data ?? [];
});