import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { projectSchema, knowledgeSchema } from './agency-rules';
import type { Json } from '@/integrations/supabase/types';
import { offeringProfileSchema } from './personalized-outreach';

export const listProjectData = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: workspace, error } = await context.supabase.rpc('current_workspace_id');
  if (error) throw error;
  if (!workspace) throw new Error('Select a workspace');
  const { data: memberRole, error: memberError } = await context.supabase.rpc('workspace_role', { _workspace: workspace });
  if (memberError) throw memberError;
  if (!memberRole) throw new Error('Workspace membership required');
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const [projects, knowledge, email, linkedin, marketing, mailboxes, role] = await Promise.all([
    context.supabase.from('client_projects').select('*').eq('workspace_id', workspace).order('created_at', { ascending: false }),
    context.supabase.from('project_knowledge').select('*').eq('workspace_id', workspace).order('created_at', { ascending: false }),
    context.supabase.from('email_sequences').select('id,name,status,project_id').eq('workspace_id', workspace),
    context.supabase.from('linkedin_campaigns').select('id,name,status,project_id').eq('workspace_id', workspace),
    context.supabase.from('email_campaigns').select('id,name,status,project_id').eq('workspace_id', workspace),
    supabaseAdmin.from('mailboxes').select('id,email,name,project_id,status').eq('workspace_id', workspace).eq('user_id', context.userId),
    context.supabase.rpc('workspace_role', { _workspace: workspace }),
  ]);
  for (const result of [projects, knowledge, email, linkedin, marketing, mailboxes, role]) if (result.error) throw result.error;
  return { workspace, role: role.data, projects: projects.data ?? [], knowledge: knowledge.data ?? [], email: email.data ?? [], linkedin: linkedin.data ?? [], marketing: marketing.data ?? [], mailboxes: mailboxes.data ?? [] };
});

export const saveProject = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => projectSchema.parse(v)).handler(async ({ data, context }) => {
  const { id, ...values } = data;
  const payload = { ...values, profile: values.profile as NonNullable<Json>, personas: values.personas as NonNullable<Json> };
  const result = id ? await context.supabase.from('client_projects').update(payload).eq('id', id).select('id').single() : await context.supabase.from('client_projects').insert(payload).select('id').single();
  if (result.error) throw result.error;
  return result.data;
});
export const saveProjectOfferingProfile = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ id: z.string().uuid(), profile: offeringProfileSchema }).parse(v)).handler(async ({ data, context }) => {
  const { error } = await context.supabase.from('client_projects').update({ profile: data.profile as NonNullable<Json> }).eq('id', data.id).select('id').single();
  if (error) throw error;
  return { saved: true };
});

export const saveProjectKnowledge = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => knowledgeSchema.parse(v)).handler(async ({ data, context }) => {
  const { id, projectId, file_path, byte_size, ...values } = data;
  const payload = { ...values, project_id: projectId, ...(file_path === undefined ? {} : { file_path }), ...(byte_size === undefined ? {} : { byte_size }) };
  const result = id ? await context.supabase.from('project_knowledge').update(payload).eq('id', id).eq('project_id', projectId).select('id').single() : await context.supabase.from('project_knowledge').insert(payload).select('id').single();
  if (result.error) throw result.error;
  return result.data;
});

export const deleteProjectKnowledge = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ id: z.string().uuid() }).parse(v)).handler(async ({ data, context }) => {
  const { data: entry, error: entryError } = await context.supabase.from('project_knowledge').select('file_path').eq('id', data.id).single();
  if (entryError) throw entryError;
  if (entry.file_path) {
    const { error } = await context.supabase.storage.from('project-knowledge').remove([entry.file_path]);
    if (error) throw error;
  }
  const { error } = await context.supabase.from('project_knowledge').delete().eq('id', data.id);
  if (error) throw error;
  return { ok: true };
});

export const assignProjectResource = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ projectId: z.string().uuid().nullable(), id: z.string().uuid(), kind: z.enum(['email_sequences', 'linkedin_campaigns', 'email_campaigns', 'mailboxes']) }).parse(v)).handler(async ({ data, context }) => {
  const { data: workspace, error: wsError } = await context.supabase.rpc('current_workspace_id');
  if (wsError) throw wsError;
  if (!workspace) throw new Error('Select a workspace');
  const { data: role, error: roleError } = await context.supabase.rpc('workspace_role', { _workspace: workspace });
  if (roleError) throw roleError;
  if (!role || !['owner', 'admin'].includes(role)) throw new Error('Only a workspace owner or admin can assign campaigns and mailboxes');
  if (data.kind === 'mailboxes') {
    if (data.projectId) {
      const { error } = await context.supabase.from('client_projects').select('id').eq('id', data.projectId).eq('workspace_id', workspace).single();
      if (error) throw error;
    }
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { error } = await supabaseAdmin.from('mailboxes').update({ project_id: data.projectId }).eq('id', data.id).eq('workspace_id', workspace).eq('user_id', context.userId).select('id').single();
    if (error) throw error;
    return { ok: true };
  }
  const { error } = await context.supabase.from(data.kind).update({ project_id: data.projectId }).eq('id', data.id).eq('workspace_id', workspace).select('id').single();
  if (error) throw error;
  return { ok: true };
});