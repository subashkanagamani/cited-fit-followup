import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { recommendations } from './agency-recommendations';
export const weeklyRecommendations = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: ws, error } = await context.supabase.rpc('current_workspace_id'); if (error || !ws) throw new Error('Choose a workspace');
  const since = new Date(Date.now()-7*86400000).toISOString();
  const results = await Promise.all([
    context.supabase.from('contacts').select('id', { count:'exact',head:true }).eq('workspace_id',ws).eq('source','import').eq('status','active').eq('do_not_contact',false),
    context.supabase.from('lead_pipeline').select('contact_id', { count:'exact',head:true }).eq('workspace_id',ws).in('stage',['hot','demo']),
    context.supabase.from('campaign_reviews').select('id', { count:'exact',head:true }).eq('workspace_id',ws).in('state',['pending','changes_requested']),
    context.supabase.from('mailboxes').select('id', { count:'exact',head:true }).eq('workspace_id',ws).neq('status','ok'),
    context.supabase.from('workspace_notifications').select('id', { count:'exact',head:true }).eq('workspace_id',ws).eq('kind','blocked_campaign').gte('created_at',since),
    context.supabase.from('outreach_cost_rates').select('category').eq('workspace_id',ws),
    context.supabase.from('lead_import_jobs').select('id', { count:'exact',head:true }).eq('workspace_id',ws).eq('state','reviewing'),
  ]);
  for (const r of results) if (r.error) throw new Error(r.error.message);
  const [eligible,hot,reviews,reconnect,blocked,rates,imports] = results;
  const rateCount = new Set(rates.data?.map(r => r.category)).size;
  const metrics = { eligible:eligible.count ?? 0,hot:hot.count ?? 0,pendingReviews:reviews.count ?? 0,reconnect:reconnect.count ?? 0,blocked:blocked.count ?? 0,missingRates:Math.max(0,6-rateCount),readyImports:imports.count ?? 0 };
  return { recommendations: recommendations(metrics), metrics, since, at: new Date().toISOString() };
});