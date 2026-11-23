import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';

export const listAgencyData = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const [agencies, memberships, workspaces, current] = await Promise.all([
    context.supabase.from('agencies').select('*').order('name'),
    context.supabase.from('agency_members').select('*').eq('user_id', context.userId),
    context.supabase.from('saas_workspace_members').select('workspace_id,role,saas_workspaces(id,name,status,agency_id,company_domain,client_details,archived_at)').eq('user_id', context.userId),
    context.supabase.rpc('current_workspace_id'),
  ]);
  for (const result of [agencies, memberships, workspaces, current]) if (result.error) throw result.error;
  return { agencies: agencies.data ?? [], memberships: memberships.data ?? [], workspaces: workspaces.data ?? [], current: current.data };
});
export const createAgency = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ name: z.string().trim().min(1).max(200) }).parse(v)).handler(async ({ data, context }) => {
  const { data: id, error } = await context.supabase.rpc('create_agency', { _name: data.name });
  if (error) throw error;
  return { id };
});
export const attachAgencyWorkspace = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ agencyId: z.string().uuid(), workspaceId: z.string().uuid() }).parse(v)).handler(async ({ data, context }) => {
  const { error } = await context.supabase.rpc('attach_agency_workspace', { _agency: data.agencyId, _workspace: data.workspaceId });
  if (error) throw error;
  return { ok: true };
});
export const createAgencyClient = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ agencyId: z.string().uuid(), name: z.string().trim().min(1).max(200), website: z.string().url(), timezone: z.string().min(1).max(100) }).parse(v)).handler(async ({ data, context }) => {
  const { data: id, error } = await context.supabase.rpc('create_agency_client', { _agency: data.agencyId, _name: data.name, _website: data.website, _timezone: data.timezone });
  if (error) throw error;
  return { id };
});