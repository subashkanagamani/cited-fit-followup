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
export const listProviderInvoices = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: workspace, error } = await context.supabase.rpc('current_workspace_id');
  if (error) throw error;
  if (!workspace) throw new Error('Select a workspace');
  const since = new Date(); since.setUTCMonth(since.getUTCMonth() - 12); since.setUTCDate(1);
  const [invoices, events] = await Promise.all([
    context.supabase.from('provider_invoices').select('*').eq('workspace_id', workspace).order('period_month', { ascending: false }),
    context.supabase.from('outreach_cost_events').select('created_at,category,estimated_micros').eq('workspace_id', workspace).gte('created_at', since.toISOString()).limit(50000),
  ]);
  for (const r of [invoices, events]) if (r.error) throw r.error;
  return { invoices: invoices.data ?? [], events: events.data ?? [] };
});
export const saveProviderInvoice = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ category: categories, month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), amount: z.number().min(0).max(100000000), reference: z.string().max(200), notes: z.string().max(2000) }).parse(v)).handler(async ({ data, context }) => {
  const { error } = await context.supabase.from('provider_invoices').insert({ category: data.category, period_month: `${data.month}-01`, amount_micros: moneyMicros(data.amount), reference: data.reference, notes: data.notes });
  if (error) throw new Error(error.message);
  return { ok: true };
});
export const deleteProviderInvoice = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ id: z.string().uuid() }).parse(v)).handler(async ({ data, context }) => {
  const { error, count } = await context.supabase.from('provider_invoices').delete({ count: 'exact' }).eq('id', data.id);
  if (error) throw new Error(error.message);
  if (!count) throw new Error('Only workspace owners or admins can delete invoices');
  return { ok: true };
});
