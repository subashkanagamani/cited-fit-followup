import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { campaignBrief, notificationSettings, reportDates, reviewChannel } from './agency-rollout';

export const campaignReviewData = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: workspace, error } = await context.supabase.rpc('current_workspace_id');
  if (error || !workspace) throw new Error('Choose a workspace');
  const results = await Promise.all([
    context.supabase.from('linkedin_campaigns').select('*').eq('workspace_id', workspace).order('created_at', { ascending: false }),
    context.supabase.from('email_sequences').select('*').eq('workspace_id', workspace).order('created_at', { ascending: false }),
    context.supabase.from('email_campaigns').select('*').eq('workspace_id', workspace).order('created_at', { ascending: false }),
    context.supabase.from('campaign_reviews').select('*').eq('workspace_id', workspace),
    context.supabase.from('client_projects').select('id,name,status').eq('workspace_id', workspace),
    context.supabase.rpc('is_manager', { _user_id: context.userId }),
  ]);
  for (const r of results) if (r.error) throw new Error(r.error.message);
  const [linkedin, sequences, marketing, reviews, projects, manager] = results;
  const campaigns = [
    ...(linkedin.data ?? []).map(c => ({ id: c.id, name: c.name, status: c.status, channel: 'linkedin_campaigns' as const, project: c.project_id, copy: c.steps.length ? c.steps.map(s => { try { return JSON.stringify(JSON.parse(s), null, 2); } catch { return s; } }).join('\n\n') : c.message })),
    ...(sequences.data ?? []).map(c => ({ id: c.id, name: c.name, status: c.status, channel: 'email_sequences' as const, project: c.project_id, copy: JSON.stringify(c.steps, null, 2) })),
    ...(marketing.data ?? []).map(c => ({ id: c.id, name: c.name, status: c.status, channel: 'email_campaigns' as const, project: c.project_id, copy: `${c.subject}\n\n${c.body}` })),
  ];
  return { campaigns, reviews: reviews.data ?? [], projects: projects.data ?? [], manager: !!manager.data };
});

export const submitCampaignReview = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ channel: reviewChannel, campaignId: z.string().uuid(), brief: campaignBrief, revision: z.number().int().min(0) }).parse(v)).handler(async ({ data, context }) => {
  const { error } = await context.supabase.rpc('save_campaign_review', { _channel: data.channel, _campaign: data.campaignId, _brief: data.brief, _revision: data.revision });
  if (error) throw new Error(error.message);
  return { ok: true };
});
export const decideCampaignReview = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ id: z.string().uuid(), revision: z.number().int().min(1), approve: z.boolean(), note: z.string().max(2000) }).parse(v)).handler(async ({ data, context }) => {
  const { error } = await context.supabase.rpc('decide_campaign_review', { _id: data.id, _revision: data.revision, _approve: data.approve, _note: data.note });
  if (error) throw new Error(error.message);
  return { ok: true };
});

export const getAgencyReport = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => reportDates.parse(v)).handler(async ({ data, context }) => {
  const { data: rows, error } = await context.supabase.rpc('agency_outreach_report', { _agency: data.agencyId, _from: data.from, _to: data.to });
  if (error) throw new Error(error.message);
  return rows ?? [];
});

export const listWorkspaceNotifications = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: workspace, error } = await context.supabase.rpc('current_workspace_id');
  if (error || !workspace) throw new Error('Choose a workspace');
  const [events, receipts, preferences] = await Promise.all([
    context.supabase.from('workspace_notifications').select('*').eq('workspace_id', workspace).order('created_at', { ascending: false }).limit(1000),
    context.supabase.from('notification_receipts').select('notification_id').eq('workspace_id', workspace).eq('user_id', context.userId),
    context.supabase.from('notification_preferences').select('*').eq('workspace_id', workspace).eq('user_id', context.userId).maybeSingle(),
  ]);
  for (const r of [events, receipts, preferences]) if (r.error) throw new Error(r.error.message);
  const prefs = preferences.data ?? { hot_lead: true, blocked_campaign: true, daily_digest: true };
  const read = new Set(receipts.data?.map(r => r.notification_id));
  return { events: (events.data ?? []).filter(e => (!e.target_user_id || e.target_user_id === context.userId) && (e.kind === 'system_alert' ? true : e.kind === 'hot_lead' ? prefs.hot_lead : prefs.blocked_campaign)).map(e => ({ ...e, read: read.has(e.id) })), preferences: { hot_lead: prefs.hot_lead, blocked_campaign: prefs.blocked_campaign, daily_digest: prefs.daily_digest }, workspace, userId: context.userId };
});
export const saveNotificationPreferences = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => notificationSettings.parse(v)).handler(async ({ data, context }) => {
  const { data: workspace, error: workspaceError } = await context.supabase.rpc('current_workspace_id');
  if (workspaceError || !workspace) throw new Error('Choose a workspace');
  const { error } = await context.supabase.from('notification_preferences').upsert({ ...data, workspace_id: workspace, user_id: context.userId });
  if (error) throw new Error(error.message);
  return { ok: true };
});
export const readNotifications = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ ids: z.array(z.string().uuid()).min(1).max(1000) }).parse(v)).handler(async ({ data, context }) => {
  const { data: workspace, error: wsError } = await context.supabase.rpc('current_workspace_id');
  if (wsError || !workspace) throw new Error('Choose a workspace');
  const { data: visible, error: visibleError } = await context.supabase.from('workspace_notifications').select('id').eq('workspace_id', workspace).in('id', data.ids);
  if (visibleError) throw new Error(visibleError.message);
  if (!visible?.length) return { ok: true };
  const { error } = await context.supabase.from('notification_receipts').upsert(visible.map(e => ({ notification_id: e.id, workspace_id: workspace, user_id: context.userId })), { onConflict: 'user_id,notification_id', ignoreDuplicates: true });
  if (error) throw new Error(error.message);
  return { ok: true };
});

export const mailboxSetupData = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: workspace, error } = await context.supabase.rpc('current_workspace_id');
  if (error || !workspace) throw new Error('Choose a workspace');
  const [setup, client] = await Promise.all([
    context.supabase.from('mailbox_setup').select('*').eq('workspace_id', workspace),
    context.supabase.from('saas_workspaces').select('company_domain').eq('id', workspace).single(),
  ]);
  if (setup.error || client.error) throw new Error(setup.error?.message ?? client.error?.message);
  return { setup: setup.data ?? [], primaryDomain: client.data?.company_domain ?? null };
});
export const configureMailboxSetup = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ mailboxId: z.string().uuid(), cold: z.boolean() }).parse(v)).handler(async ({ data, context }) => {
  const { error } = await context.supabase.rpc('configure_mailbox_setup', { _mailbox: data.mailboxId, _cold: data.cold });
  if (error) throw new Error(error.message);
  return { ok: true };
});