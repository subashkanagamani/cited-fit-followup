import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

export const getSaasBilling = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: workspaceId, error } = await context.supabase.rpc('current_workspace_id');
  if (error) throw error;
  if (!workspaceId) throw new Error('Active workspace membership required');
  const start = new Date(); start.setUTCDate(1); start.setUTCHours(0, 0, 0, 0);
  const [workspace, subscription, usage, documents] = await Promise.all([
    context.supabase.from('saas_workspaces').select('id,name,status,trial_ends_at').eq('id', workspaceId).single(),
    context.supabase.from('saas_subscriptions').select('plan_key,status,seats,billing_interval,current_period_end,trial_ends_at').eq('workspace_id', workspaceId).maybeSingle(),
    context.supabase.from('saas_usage_events').select('meter,quantity').eq('workspace_id', workspaceId).gte('created_at', start.toISOString()),
    context.supabase.from('saas_billing_documents').select('id,kind,status,currency,amount_minor,occurred_at').eq('workspace_id', workspaceId).order('occurred_at', { ascending: false }).limit(100),
  ]);
  for (const result of [workspace, subscription, usage, documents]) if (result.error) throw result.error;
  return { workspace: workspace.data, subscription: subscription.data, usage: usage.data ?? [], documents: documents.data ?? [], paymentsEnabled: false as const };
});