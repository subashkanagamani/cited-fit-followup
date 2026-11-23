import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { moneyMicros } from './agency-rules';
const categories = z.enum(['ai_draft', 'website_research', 'email', 'linkedin', 'whatsapp', 'verification']);
export const listCostControls = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: workspace, error } = await context.supabase.rpc('current_workspace_id');
  if (error) throw error;
  if (!workspace) throw new Error('Select a workspace');
  const [rates, limits, events, role] = await Promise.all([
    context.supabase.from('outreach_cost_rates').select('*').eq('workspace_id', workspace),
    context.supabase.from('outreach_cost_limits').select('*').eq('workspace_id', workspace),
    context.supabase.from('outreach_cost_events').select('*').eq('workspace_id', workspace).order('created_at', { ascending: false }).limit(1000),
    context.supabase.rpc('workspace_role', { _workspace: workspace }),
  ]);
  for (const r of [rates, limits, events, role]) if (r.error) throw r.error;
  return { workspace, rates: rates.data ?? [], limits: limits.data ?? [], events: events.data ?? [], role: role.data };
});
export const saveCostRate = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ category: categories, amount: z.number().min(0).max(100000000) }).parse(v)).handler(async ({ data, context }) => {
  const { error } = await context.supabase.from('outreach_cost_rates').upsert({ category: data.category, unit_micros: moneyMicros(data.amount), updated_at: new Date().toISOString() });
  if (error) throw error;
  return { ok: true };
});
export const saveCostLimit = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ scope: z.enum(['workspace', 'project', 'campaign']), resourceId: z.string().uuid(), daily: z.number().min(0).max(100000000).nullable(), monthly: z.number().min(0).max(100000000).nullable(), paused: z.boolean() }).parse(v)).handler(async ({ data, context }) => {
  const { error } = await context.supabase.from('outreach_cost_limits').upsert({ scope: data.scope, resource_id: data.resourceId, daily_micros: data.daily === null ? null : moneyMicros(data.daily), monthly_micros: data.monthly === null ? null : moneyMicros(data.monthly), paused: data.paused, updated_at: new Date().toISOString() }, { onConflict: 'workspace_id,scope,resource_id' });
  if (error) throw error;
  return { ok: true };
});