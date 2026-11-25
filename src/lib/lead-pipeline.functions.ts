import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { defaultPipelineStages, pipelineListSchema, pipelineSaveSchema } from './lead-pipeline';
export const pipelineSetup = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: ws, error } = await context.supabase.rpc('current_workspace_id');
  if (error || !ws) throw new Error('Choose a workspace');
  const [stages, members, role] = await Promise.all([context.supabase.from('lead_pipeline_stages').select('key,label').eq('workspace_id',ws), context.supabase.from('saas_workspace_members').select('user_id,role').eq('workspace_id',ws), context.supabase.rpc('workspace_role', { _workspace: ws })]);
  for (const r of [stages,members,role]) if (r.error) throw new Error(r.error.message);
  const userIds = members.data?.map(m => m.user_id) ?? [];
  const profiles = userIds.length ? await context.supabase.from('profiles').select('id,full_name').in('id',userIds) : { data: [], error: null };
  if (profiles.error) throw new Error(profiles.error.message);
  return { stages: [...defaultPipelineStages,...(stages.data ?? [])], members: (members.data ?? []).map(m => ({ id: m.user_id, label: profiles.data?.find(p => p.id === m.user_id)?.full_name || `Member ${m.user_id.slice(0,8)}` })), role: role.data };
});
export const listPipeline = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ search: z.string().max(200).default(''), stage: z.string().max(40).default('all'), page: z.number().int().min(1).default(1), size: z.number().int().min(10).max(100).default(25) }).parse(v)).handler(async ({ data, context }) => {
  const r = await context.supabase.rpc('list_lead_pipeline', { _search: data.search, _stage: data.stage, _page: data.page, _size: data.size });
  if (r.error) throw new Error(r.error.message); return pipelineListSchema.parse(r.data);
});
export const savePipeline = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => pipelineSaveSchema.parse(v)).handler(async ({ data, context }) => {
  const r = await context.supabase.rpc('save_lead_pipeline', { _contact: data.contactId, _revision: data.revision, _stage: data.stage, _assignee: data.assigneeId as unknown as string, _next_step: data.nextStep, _follow_up: data.followUp as unknown as string, _note: data.note });
  if (r.error) throw new Error(r.error.message); return r.data;
});
export const addPipelineStage = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ key: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/), label: z.string().trim().min(1).max(60) }).parse(v)).handler(async ({ data, context }) => {
  const r = await context.supabase.rpc('add_lead_pipeline_stage', { _key: data.key, _label: data.label });
  if (r.error) throw new Error(r.error.message); return { ok: true };
});
export const pipelineHistory = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ contactId: z.string().uuid(), page: z.number().int().min(1).default(1) }).parse(v)).handler(async ({ data, context }) => {
  const r = await context.supabase.from('lead_pipeline_history').select('*', { count: 'exact' }).eq('contact_id',data.contactId).order('created_at', { ascending: false }).range((data.page-1)*25,data.page*25-1);
  if (r.error) throw new Error(r.error.message); return { rows: r.data ?? [], total: r.count ?? 0 };
});