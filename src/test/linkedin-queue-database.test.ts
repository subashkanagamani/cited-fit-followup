import { expect, it } from 'vitest';
import { supabaseAdmin as db } from '@/integrations/supabase/client.server';
import { isSendingWindow, orderLinkedinQueue } from '@/lib/linkedin-rules';

const databaseTest = process.env['SUPABASE_SERVICE_ROLE_KEY'] ? it : it.skip;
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
}, 30000);