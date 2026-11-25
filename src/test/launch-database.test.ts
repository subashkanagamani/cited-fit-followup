import { expect, it } from 'vitest';
import { supabaseAdmin as db } from '@/integrations/supabase/client.server';
import { createHash } from 'node:crypto';

const databaseTest = process.env['SUPABASE_SERVICE_ROLE_KEY'] ? it : it.skip;
databaseTest('enforces unsubscribe isolation, mailbox caps and queue fairness', async () => {
  const ws = crypto.randomUUID(), otherWs = crypto.randomUUID(), contact = crypto.randomUUID(), otherContact = crypto.randomUUID(), campaign = crypto.randomUUID(), queuedCampaign = crypto.randomUUID(), recipient = crypto.randomUUID(), mailbox = crypto.randomUUID(), oldQueue = crypto.randomUUID(), newQueue = crypto.randomUUID();
  const check = (result: { error: { message: string } | null }) => { if (result.error) throw new Error(result.error.message); };
  try {
    check(await db.from('saas_workspaces').insert([{ id: ws, name: 'Launch verification only', status: 'active', access_mode: 'unlimited' }, { id: otherWs, name: 'Isolation verification only', status: 'active', access_mode: 'unlimited' }]));
    check(await db.from('contacts').insert([{ id: contact, workspace_id: ws, first_name: 'Verification', email: 'launch-test@example.invalid' }, { id: otherContact, workspace_id: otherWs, first_name: 'Verification', email: 'launch-test@example.invalid' }]));
    check(await db.from('email_campaigns').insert([{ id: campaign, workspace_id: ws, name: 'Verification only' }, { id: queuedCampaign, workspace_id: ws, name: 'Queued verification only' }]));
    const token = crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', '');
    const hash = createHash('sha256').update(token).digest('hex');
    check(await db.from('campaign_recipients').insert([{ id: recipient, workspace_id: ws, campaign_id: campaign, contact_id: contact, channel: 'email', address: 'launch-test@example.invalid', status: 'sent', unsubscribe_token_hash: hash }, { id: crypto.randomUUID(), workspace_id: ws, campaign_id: queuedCampaign, contact_id: contact, channel: 'email', address: 'launch-test@example.invalid', status: 'queued', unsubscribe_token_hash: null }]));
    const forged = await db.rpc('unsubscribe_marketing_recipient', { _hash: 'b'.repeat(64) }); check(forged); expect(forged.data).toBe(false);
    const confirmation = await fetch(`http://localhost:8080/api/public/email/unsubscribe?token=${token}`);
    expect(confirmation.status).toBe(200);
    expect((await db.from('contacts').select('email_opt_in').eq('id', contact).single()).data?.email_opt_in).toBe(true);
    const unsubscribe = await fetch(`http://localhost:8080/api/public/email/unsubscribe?token=${token}`, { method: 'POST', body: new URLSearchParams({ 'List-Unsubscribe': 'One-Click' }) });
    expect(unsubscribe.status).toBe(200);
    expect(await unsubscribe.text()).toContain('You are unsubscribed');
    expect((await db.from('contacts').select('email_opt_in').eq('id', contact).single()).data?.email_opt_in).toBe(false);
    expect((await db.from('contacts').select('email_opt_in').eq('id', otherContact).single()).data?.email_opt_in).toBe(true);
    expect((await db.from('campaign_recipients').select('status').eq('campaign_id', queuedCampaign).single()).data?.status).toBe('skipped');
    check(await db.rpc('unsubscribe_marketing_recipient', { _hash: hash }));
    expect((await db.from('email_delivery_events').select('id', { count: 'exact', head: true }).eq('recipient_id', recipient)).count).toBe(1);
    check(await db.from('mailboxes').insert({ id: mailbox, workspace_id: ws, user_id: crypto.randomUUID(), unipile_account_id: crypto.randomUUID(), email: 'launch-test@example.invalid', status: 'ok', daily_limit: 1 }));
    // New mailboxes default to cold-outreach safeguards; this fixture checks the per-mailbox cap only.
    check(await db.from('mailbox_setup').update({ cold_outreach: false }).eq('mailbox_id', mailbox));
    const reservations = await Promise.all([db.rpc('reserve_mailbox_send', { _mailbox: mailbox, _workspace: ws }), db.rpc('reserve_mailbox_send', { _mailbox: mailbox, _workspace: ws })]);
    reservations.forEach(check); expect(reservations.filter(r => r.data).length).toBe(1);
    check(await db.from('mailboxes').update({ next_send_at: '2020-01-01' }).eq('id', mailbox));
    const capped = await db.rpc('reserve_mailbox_send', { _mailbox: mailbox, _workspace: ws }); check(capped); expect(capped.data).toBe(false);
    const foreign = await db.rpc('reserve_mailbox_send', { _mailbox: mailbox, _workspace: otherWs }); check(foreign); expect(foreign.data).toBe(false);
    expect((await db.from('mailboxes').select('sent_today').eq('id', mailbox).single()).data?.sent_today).toBe(1);
    // No sender account exists, so even a concurrent cron cannot dispatch these fixtures.
    check(await db.from('linkedin_campaigns').insert([{ id: oldQueue, workspace_id: ws, name: 'Old queue verification', status: 'sent' }, { id: newQueue, workspace_id: ws, name: 'New queue verification', status: 'sent' }]));
    for (let i = 0; i < 1100; i += 500) check(await db.from('linkedin_tasks').insert(Array.from({ length: Math.min(500, 1100 - i) }, () => ({ workspace_id: ws, campaign_id: oldQueue, step_order: 1, action: 'view_profile', automated: true, due_at: '2020-01-01' }))));
    check(await db.from('linkedin_tasks').insert({ workspace_id: ws, campaign_id: newQueue, step_order: 1, action: 'send_message', automated: true }));
    const ready = await db.rpc('fair_linkedin_candidates', {}); check(ready);
    // Disconnected fixtures must never occupy candidate lanes or crowd out real connected campaigns.
    expect(ready.data?.some(r => r.campaign_id === newQueue || r.campaign_id === oldQueue)).toBe(false);
  } finally {
    for (const workspace of [ws, otherWs]) {
      check(await db.from('linkedin_tasks').delete().eq('workspace_id', workspace));
      check(await db.from('linkedin_campaigns').delete().eq('workspace_id', workspace));
      check(await db.from('email_delivery_events').delete().eq('workspace_id', workspace));
      check(await db.from('campaign_recipients').delete().eq('workspace_id', workspace));
      check(await db.from('email_campaigns').delete().eq('workspace_id', workspace));
      check(await db.from('mailboxes').delete().eq('workspace_id', workspace));
      check(await db.from('contacts').delete().eq('workspace_id', workspace));
      check(await db.from('saas_workspaces').delete().eq('id', workspace));
    }
  }
}, 60000);