import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';

export const listAgencyData = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const [agencies, memberships, workspaces, current] = await Promise.all([
    context.supabase.from('agencies').select('*').order('name'),
    context.supabase.from('agency_members').select('*').eq('user_id', context.userId),
    context.supabase.from('saas_workspace_members').select('workspace_id,role,saas_workspaces(id,name,status,agency_id,company_domain,client_details,archived_at,agency_paused)').eq('user_id', context.userId),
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
export const setClientState = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ id: z.string().uuid(), paused: z.boolean(), archived: z.boolean() }).parse(v)).handler(async ({ data, context }) => {
  const { error } = await context.supabase.rpc('set_agency_client_state', { _workspace: data.id, _paused: data.paused, _archived: data.archived });
  if (error) throw error;
  return { ok: true };
});
export const listAgencyExclusions = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.from('agency_exclusions').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
});
export const addAgencyExclusion = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ agencyId: z.string().uuid(), field: z.enum(['email', 'domain', 'linkedin_url']), value: z.string().trim().min(1).max(500), reason: z.string().max(1000) }).parse(v)).handler(async ({ data, context }) => {
  const value = data.value.toLowerCase().replace(/\/$/, '');
  if (data.field === 'email' && !z.string().email().safeParse(value).success) throw new Error('Enter a valid email');
  if (data.field === 'domain' && !/^([a-z0-9-]+\.)+[a-z]{2,63}$/.test(value)) throw new Error('Enter a domain without https or a path');
  if (data.field === 'linkedin_url' && !/^https:\/\/(www\.)?linkedin\.com\/in\/[^\s/]+$/.test(value)) throw new Error('Enter a LinkedIn profile URL');
  const { error } = await context.supabase.from('agency_exclusions').insert({ agency_id: data.agencyId, match_field: data.field, match_value: value, reason: data.reason });
  if (error) throw error;
  return { ok: true };
});
export const deleteAgencyExclusion = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ id: z.string().uuid() }).parse(v)).handler(async ({ data, context }) => {
  const { error } = await context.supabase.from('agency_exclusions').delete().eq('id', data.id);
  if (error) throw error;
  return { ok: true };
});
export const listAgencyStaff = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ agencyId: z.string().uuid() }).parse(v)).handler(async ({ data, context }) => {
  const { data: rows, error } = await context.supabase.rpc('list_agency_staff', { _agency: data.agencyId });
  if (error) throw new Error(error.message);
  return rows ?? [];
});

export const offboardAgencyMember = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ agencyId: z.string().uuid(), userId: z.string().uuid(), transferTo: z.string().uuid() }).parse(v)).handler(async ({ data, context }) => {
  const { data: moved, error } = await context.supabase.rpc('offboard_agency_member', { _agency: data.agencyId, _user: data.userId, _transfer_to: data.transferTo });
  if (error) throw new Error(error.message);
  return { ownershipTransferred: moved ?? 0 };
});
