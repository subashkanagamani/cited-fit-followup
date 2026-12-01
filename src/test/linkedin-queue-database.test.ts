import { expect, it } from 'vitest';
import { supabaseAdmin as db } from '@/integrations/supabase/client.server';
import { isSendingWindow, orderLinkedinQueue } from '@/lib/linkedin-rules';

const databaseTest = process.env['SUPABASE_SERVICE_ROLE_KEY'] ? it : it.skip;
databaseTest('persists the requested 30 daily invitations for the established account', async () => {
  const { data, error } = await db.from('unipile_accounts').select('daily_invites').eq('id', 'cae5be77-70bc-45d9-838d-8292dc4a235a').single();
  if (error) throw error;
  expect(data.daily_invites).toBe(30);
});
databaseTest('keeps messages and every campaign selectable under a large view backlog', async () => {
  const ws = crypto.randomUUID(), account = crypto.randomUUID(), contact = crypto.randomUUID();
  const campaigns = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()] as const;
  const owner = crypto.randomUUID();
  const check = (r: { error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); };
  try {
    check(await db.from('saas_workspaces').insert({ id: ws, name: 'Queue verification only', status: 'active', access_mode: 'unlimited' }));
    // Fake provider ID and a different task owner with no sender grant: even cron cannot dispatch these fixtures.
    check(await db.from('unipile_accounts').insert({ id: account, workspace_id: ws, user_id: crypto.randomUUID(), unipile_account_id: `verification-${account}`, status: 'ok' }));
    check(await db.from('contacts').insert({ id: contact, workspace_id: ws, first_name: 'Queue verification' }));
    check(await db.from('linkedin_campaigns').insert(campaigns.map((id, i) => ({ id, workspace_id: ws, name: `Queue verification ${i}`, status: 'sent', timezone: 'UTC', start_hour: 0, end_hour: 24, work_days: [0,1,2,3,4,5,6] }))));
    check(await db.from('linkedin_enrollments').insert(campaigns.map(campaign_id => ({ workspace_id: ws, campaign_id, contact_id: contact, sender_account_id: account, connected_at: '2026-01-01' }))));
    for (let i = 0; i < 1100; i += 100) check(await db.from('linkedin_tasks').insert(Array.from({ length: Math.min(100,1100-i) }, () => ({ workspace_id: ws, owner_id: owner, campaign_id: campaigns[0], contact_id: contact, sender_account_id: account, step_order: 1, action: 'view_profile', automated: true, due_at: '2020-01-01' }))));
    check(await db.from('linkedin_tasks').insert(campaigns.slice(1).map((campaign_id, i) => ({ workspace_id: ws, owner_id: owner, campaign_id, contact_id: contact, sender_account_id: account, step_order: 1, action: i === 0 ? 'send_message' : 'send_invitation', automated: true, due_at: '2020-01-01' }))));
    const ready = await db.rpc('fair_linkedin_candidates', {}); check(ready);
    const ours = (ready.data ?? []).filter(t => t.workspace_id === ws);
    expect(new Set(ours.map(t => t.campaign_id)).size).toBe(3);
    expect(ours.filter(t => t.action === 'view_profile').length).toBe(20);
    expect(ours.some(t => t.action === 'send_message')).toBe(true);
    const ordered = orderLinkedinQueue(ours, []);
    expect(new Set(ordered.slice(0, 3).map(t => t.campaign_id)).size).toBe(3);
  } finally {
    for (const table of ['linkedin_tasks','linkedin_enrollments','linkedin_campaigns','contacts','unipile_accounts'] as const) check(await db.from(table).delete().eq('workspace_id',ws));
    check(await db.from('saas_workspaces').delete().eq('id',ws));
  }
}, 60000);
databaseTest('reads the live queue without dispatch and excludes ineligible sending accounts and campaigns', async () => {
  const now = new Date();
  const { data: tasks, error } = await db.rpc('fair_linkedin_candidates', {});
  if (error) throw error;
  const { data: campaigns, error: campaignError } = await db.from('linkedin_campaigns').select('*');
  if (campaignError) throw campaignError;
  const { data: accounts, error: accountError } = await db.from('unipile_accounts').select('*');
  if (accountError) throw accountError;
  for (const t of tasks ?? []) {
    const campaign = campaigns?.find(c => c.id === t.campaign_id);
    const account = accounts?.find(a => a.id === t.sender_account_id);
    expect(campaign?.status).toBe('sent');
    expect(account?.status).toBe('ok');
    expect(account?.paused).toBe(false);
    if (!campaign || !account) throw new Error('Missing active sender or campaign');
    expect(isSendingWindow(campaign, now)).toBe(true);
    expect(!account.next_action_at || new Date(account.next_action_at) <= now).toBe(true);
  }
  const { data: events, error: eventError } = await db.from('outreach_action_events').select('account_id,campaign_id,kind,created_at').in('status', ['reserved','sent','uncertain']).order('created_at', { ascending: false }).limit(5000);
  if (eventError) throw eventError;
  const ordered = orderLinkedinQueue(tasks ?? [], events ?? []);
  expect(new Set(ordered.map(t => t.id)).size).toBe(tasks?.length ?? 0);
  console.log('Read-only queue checked:', ordered.length, 'candidates across', new Set(ordered.map(t => t.campaign_id)).size, 'campaigns; no dispatch');
}, 30000);databaseTest('uses each account\'s own weekly request limit, capped at 200', async () => {
  const ws = crypto.randomUUID(), account = crypto.randomUUID(), owner = crypto.randomUUID();
  const check = (r: { error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); };
  try {
    check(await db.from('saas_workspaces').insert({ id: ws, name: 'Weekly limit verification only', status: 'active', access_mode: 'unlimited' }));
    check(await db.from('unipile_accounts').insert({ id: account, workspace_id: ws, user_id: owner, unipile_account_id: `verification-${account}`, status: 'ok', daily_invites: 35, weekly_invites: 2 }));
    const twoDaysAgo = new Date(Date.now() - 2 * 86400000).toISOString();
    check(await db.from('outreach_action_events').insert([0, 1].map(() => ({ account_id: account, kind: 'invite', status: 'sent', owner_id: owner, created_at: twoDaysAgo }))));
    const blocked = await db.rpc('outreach_reserve_action', { _account: account, _kind: 'invite' });
    expect(blocked.error?.message).toContain('Weekly invitation budget reached');
    check(await db.from('unipile_accounts').update({ weekly_invites: 3 }).eq('id', account));
    const allowed = await db.rpc('outreach_reserve_action', { _account: account, _kind: 'invite' });
    expect(allowed.error).toBeNull();
    const tooHigh = await db.from('unipile_accounts').update({ weekly_invites: 201 }).eq('id', account);
    expect(tooHigh.error).not.toBeNull();
  } finally {
    check(await db.from('outreach_action_events').delete().eq('account_id', account));
    check(await db.from('activities').delete().eq('workspace_id', ws));
    check(await db.from('saas_usage_events').delete().eq('workspace_id', ws));
    check(await db.from('unipile_accounts').delete().eq('id', account));
    check(await db.from('saas_workspaces').delete().eq('id', ws));
  }
}, 30000);
databaseTest('blocks new connection requests during a LinkedIn limit pause but still allows views and withdrawals', async () => {
  const ws = crypto.randomUUID(), account = crypto.randomUUID(), owner = crypto.randomUUID(), campaign = crypto.randomUUID(), contact = crypto.randomUUID(), task = crypto.randomUUID();
  const check = (r: { error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); };
  try {
    check(await db.from('saas_workspaces').insert({ id: ws, name: 'Invite pause verification only', status: 'active', access_mode: 'unlimited' }));
    check(await db.from('unipile_accounts').insert({ id: account, workspace_id: ws, user_id: owner, unipile_account_id: `verification-${account}`, status: 'ok', invites_paused_until: new Date(Date.now() + 86400000).toISOString() }));
    check(await db.from('contacts').insert({ id: contact, workspace_id: ws, first_name: 'Invite pause verification' }));
    check(await db.from('linkedin_campaigns').insert({ id: campaign, workspace_id: ws, name: 'Invite pause verification', status: 'draft' }));
    check(await db.from('linkedin_tasks').insert({ id: task, workspace_id: ws, owner_id: owner, campaign_id: campaign, contact_id: contact, sender_account_id: account, step_order: 1, action: 'send_invitation', automated: true, status: 'pending', due_at: '2099-01-01' }));
    const invite = await db.rpc('outreach_reserve_action', { _account: account, _kind: 'invite', _contact: contact, _campaign: campaign, _task: task });
    expect(invite.error?.message).toContain('LinkedIn weekly limit');
    const withdraw = await db.rpc('outreach_reserve_action', { _account: account, _kind: 'invite' });
    expect(withdraw.error).toBeNull();
    check(await db.from('unipile_accounts').update({ next_action_at: null }).eq('id', account));
    const view = await db.rpc('outreach_reserve_action', { _account: account, _kind: 'view', _contact: contact });
    expect(view.error).toBeNull();
  } finally {
    check(await db.from('outreach_action_events').delete().eq('account_id', account));
    for (const table of ['linkedin_tasks','linkedin_campaigns','contacts','activities','saas_usage_events','unipile_accounts'] as const) check(await db.from(table).delete().eq('workspace_id', ws));
    check(await db.from('saas_workspaces').delete().eq('id', ws));
  }
}, 30000);
