import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { z } from 'zod';
export const getAgencyInvite = createServerFn({ method: 'GET' }).inputValidator((v: unknown) => z.object({ token: z.string().regex(/^[a-f0-9]{64}$/) }).parse(v)).handler(async ({ data }) => {
  const url = process.env['SUPABASE_URL'], key = process.env['SUPABASE_PUBLISHABLE_KEY'];
  if (!url || !key) throw new Error('Invitation service unavailable');
  const publicClient = createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (input, init) => { const headers = new Headers(init?.headers); if (key.startsWith('sb_') && headers.get('Authorization') === `Bearer ${key}`) headers.delete('Authorization'); headers.set('apikey', key); return fetch(input, { ...init, headers }); } } });
  const { data: invite, error } = await publicClient.rpc('get_agency_invite', { _token: data.token });
  if (error) throw new Error('Could not load invitation');
  return invite?.[0] ?? null;
});
export const listAgencyInvites = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.from('agency_invites').select('id,agency_id,workspace_id,email,role,status,expires_at').order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
});
export const createAgencyStaffInvite = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ agencyId: z.string().uuid(), workspaceId: z.string().uuid(), email: z.string().email().max(254), role: z.enum(['admin', 'member']) }).parse(v)).handler(async ({ data, context }) => {
  const { data: token, error } = await context.supabase.rpc('create_agency_invite', { _agency: data.agencyId, _workspace: data.workspaceId, _email: data.email, _role: data.role });
  if (error) throw error;
  return { token };
});
export const revokeAgencyStaffInvite = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ id: z.string().uuid() }).parse(v)).handler(async ({ data, context }) => {
  const { error } = await context.supabase.rpc('revoke_agency_invite', { _id: data.id });
  if (error) throw error;
  return { ok: true };
});