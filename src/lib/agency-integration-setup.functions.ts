import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { integrationPreparationSchema } from './agency-integration-setup';
export const integrationPreparation = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: ws, error } = await context.supabase.rpc('current_workspace_id'); if (error || !ws) throw new Error('Choose a workspace');
  const [settings,history,role] = await Promise.all([context.supabase.from('agency_integration_setup').select('*').eq('workspace_id',ws),context.supabase.from('agency_integration_setup_history').select('*').eq('workspace_id',ws).order('created_at', { ascending: false }).limit(100),context.supabase.rpc('workspace_role', { _workspace: ws })]);
  for (const r of [settings,history,role]) if (r.error) throw new Error(r.error.message);
  return { settings: settings.data ?? [], history: history.data ?? [], role: role.data, workspace: ws };
});
export const saveIntegrationPreparation = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => integrationPreparationSchema.parse(v)).handler(async ({ data,context }) => {
  const r = await context.supabase.rpc('save_agency_integration_setup', { _provider: data.provider, _settings: data.settings, _revision: data.revision });
  if (r.error) throw new Error(r.error.message); return { revision: r.data, active: false };
});