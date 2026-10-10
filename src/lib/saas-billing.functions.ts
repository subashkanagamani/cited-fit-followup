import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

export const getSaasBilling = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: memberships, error } = await context.supabase.from('saas_workspace_members').select('workspace_id,role').eq('user_id', context.userId);
  if (error) throw error;
  // No implicit choice when multi-workspace selection is introduced.
  if (!memberships || memberships.length !== 1) return { workspace: null, subscription: null, usage: [], documents: [], paymentsEnabled: false as const };
  const membership = memberships[0];
  if (!membership) throw new Error('Workspace membership required');
  const start = new Date(); start.setUTCDate(1); start.setUTCHours(0, 0, 0, 0);
  const [workspace, subscription, usage, documents] = await Promise.all([
    context.supabase.from('saas_workspaces').select('id,name,status').eq('id', membership.workspace_id).single(),
    context.supabase.from('saas_subscriptions').select('plan_key,status,seats,billing_interval,current_period_end,trial_ends_at').eq('workspace_id', membership.workspace_id).maybeSingle(),
    context.supabase.from('saas_usage_events').select('meter,quantity').eq('workspace_id', membership.workspace_id).gte('created_at', start.toISOString()),
    context.supabase.from('saas_billing_documents').select('id,kind,status,currency,amount_minor,occurred_at').eq('workspace_id', membership.workspace_id).order('occurred_at', { ascending: false }).limit(100),
  ]);
  for (const result of [workspace, subscription, usage, documents]) if (result.error) throw result.error;
  return { workspace: workspace.data, subscription: subscription.data, usage: usage.data ?? [], documents: documents.data ?? [], paymentsEnabled: false as const };
});