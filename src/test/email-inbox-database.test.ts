import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { supabaseAdmin as db } from '@/integrations/supabase/client.server';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';

const database = process.env['SUPABASE_SERVICE_ROLE_KEY'] ? describe : describe.skip;
database('email inbox tenant and dispatch rules', () => {
  const workspace = crypto.randomUUID(), other = crypto.randomUUID(), actor = crypto.randomUUID(), stranger = crypto.randomUUID(), mailbox = crypto.randomUUID(), contact = crypto.randomUUID(), sequence = crypto.randomUUID(), enrollment = crypto.randomUUID(), thread = crypto.randomUUID();
  const revision = '2026-11-25T04:00:00.000Z';
  const check = (r: { error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); };
  const reserve = (who = actor, rev = revision) => db.rpc('reserve_email_inbox_reply', { _thread: thread, _actor: who, _body: 'An approved test reply; never dispatched', _revision: rev, _key: crypto.randomUUID() });
  beforeAll(async () => {
    check(await db.from('saas_workspaces').insert([{ id: workspace, name: 'Inbox safety fixture only', status: 'active' }, { id: other, name: 'Inbox foreign fixture only', status: 'active' }]));
    check(await db.from('saas_workspace_members').insert({ workspace_id: workspace, user_id: actor, role: 'owner' }));
    check(await db.from('mailboxes').insert({ id: mailbox, workspace_id: workspace, user_id: actor, provider: 'GOOGLE', email: 'sender@example.invalid', status: 'ok', daily_limit: 25 }));
    // Inbox replies use an established non-cold mailbox; cold-primary-domain checks are tested separately.
    check(await db.from('mailbox_setup').update({cold_outreach:false}).eq('mailbox_id',mailbox));
    check(await db.from('contacts').insert({ id: contact, workspace_id: workspace, first_name: 'Buyer', email: 'buyer@example.invalid', email_opt_in: true }));
    check(await db.from('email_sequences').insert({ id: sequence, workspace_id: workspace, owner_id: actor, name: 'Inbox test — never send', status: 'draft' }));
    check(await db.from('email_sequence_enrollments').insert({ id: enrollment, workspace_id: workspace, sequence_id: sequence, mailbox_id: mailbox, contact_id: contact, enrolled_by: actor, status: 'replied', thread_ref: '{"tid":"fixture-thread"}' }));
    check(await db.from('email_reply_threads').insert({ id: thread, workspace_id: workspace, mailbox_id: mailbox, enrollment_id: enrollment, contact_id: contact, provider_thread_id: 'fixture-thread', last_inbound_at: revision }));
    check(await db.from('outreach_cost_rates').insert({ workspace_id: workspace, category: 'email', unit_micros: 10000 }));
    check(await db.from('outreach_cost_limits').insert({ workspace_id: workspace, scope: 'workspace', resource_id: workspace, daily_micros: 10000 }));
  });
  it('rejects a conversation pointing to another workspace', async () => {
    const r = await db.from('email_reply_threads').insert({ workspace_id: other, mailbox_id: mailbox, enrollment_id: enrollment, contact_id: contact, provider_thread_id: 'foreign', last_inbound_at: revision });
    expect(r.error?.message).toContain('tenant link mismatch');
  });
  it('rejects assignment to a non-member', async () => {
    const r = await db.from('email_reply_threads').update({ assignee_id: stranger }).eq('id', thread);
    expect(r.error?.message).toContain('Assignee must belong');
  });
  it('rejects replies by an unrelated user before consuming budget', async () => expect((await reserve(stranger)).error?.message).toContain('Mailbox permission'));
  it('rejects a stale draft after another inbound message', async () => expect((await reserve(actor, '2026-11-25T03:00:00Z')).error?.message).toContain('new reply arrived'));
  it('does not regress inbound timestamps during an older concurrent sync', async () => {
    check(await db.from('email_reply_threads').update({last_inbound_at:'2026-11-25T03:00:00Z',preview:'older'}).eq('id',thread));
    const r=await db.from('email_reply_threads').select('last_inbound_at').eq('id',thread).single();check(r);
    expect(Date.parse(r.data?.last_inbound_at ?? '')).toBe(Date.parse(revision));
  });
  it('rejects inbound evidence from a different recipient', async () => {
    const r=await db.from('email_reply_messages').insert({workspace_id:workspace,thread_id:thread,provider_id:'wrong-sender',direction:'inbound',body:'Foreign message',sender_email:'other@example.invalid',message_at:revision,status:'received'});
    expect(r.error?.message).toContain('sender does not match');
  });
  it('suppresses reviewed unsubscribe atomically with the conversation outcome', async () => {
    check(await db.from('email_reply_threads').update({classification:'unsubscribe'}).eq('id',thread));
    const r=await db.from('contacts').select('email_opt_in,do_not_contact').eq('id',contact).single();check(r);
    expect(r.data).toEqual({email_opt_in:false,do_not_contact:true});
    check(await db.from('email_reply_threads').update({classification:'unclassified'}).eq('id',thread));
    check(await db.from('contacts').update({email_opt_in:true,do_not_contact:false}).eq('id',contact));
  });
  it('blocks unsubscribe at send time', async () => {
    check(await db.from('contacts').update({ email_opt_in: false }).eq('id', contact));
    expect((await reserve()).error?.message).toContain('suppressed');
    check(await db.from('contacts').update({ email_opt_in: true }).eq('id', contact));
  });
  it('blocks replies while the agency workspace is paused', async () => {
    check(await db.from('saas_workspaces').update({ agency_paused: true }).eq('id', workspace));
    expect((await reserve()).error?.message).toMatch(/paused|suppressed/);
    check(await db.from('saas_workspaces').update({ agency_paused: false }).eq('id', workspace));
  });
  it('stops follow-ups atomically on an actual sender-matched inbound', async () => {
    check(await db.from('email_sequence_enrollments').update({status:'active'}).eq('id',enrollment));
    check(await db.from('email_reply_messages').insert({workspace_id:workspace,thread_id:thread,provider_id:'buyer-inbound',direction:'inbound',body:'A real sender-matched fixture reply',sender_email:'buyer@example.invalid',message_at:revision,status:'received'}));
    const r=await db.from('email_sequence_enrollments').select('status').eq('id',enrollment).single();check(r);
    expect(r.data?.status).toBe('replied');
  });
  it('enforces mailbox visibility and read-only grants for real authenticated sessions', async () => {
    const email=`inbox-rls-${crypto.randomUUID()}@example.invalid`, password=crypto.randomUUID()+crypto.randomUUID();
    const created=await db.auth.admin.createUser({email,password,email_confirm:true});check(created);
    const id=created.data.user?.id;if(!id)throw new Error('Could not create isolated permission test');
    try{
      const url=process.env['SUPABASE_URL'],key=process.env['SUPABASE_PUBLISHABLE_KEY'];if(!url||!key)throw new Error('Test configuration unavailable');
      const client=createClient<Database>(url,key,{auth:{persistSession:false,autoRefreshToken:false,storageKey:`inbox-${id}`},global:{fetch:(input,init)=>{const h=new Headers(init?.headers);if(key.startsWith('sb_')&&h.get('Authorization')===`Bearer ${key}`)h.delete('Authorization');h.set('apikey',key);return fetch(input,{...init,headers:h});}}});
      check(await client.auth.signInWithPassword({email,password}));
      check(await db.from('saas_workspace_members').insert({workspace_id:workspace,user_id:id,role:'member'}));
      check(await db.from('user_workspace_preferences').upsert({user_id:id,workspace_id:workspace}));
      const hidden=await client.from('email_reply_threads').select('id').eq('id',thread);check(hidden);expect(hidden.data).toEqual([]);
      const hiddenMessages=await client.from('email_reply_messages').select('id').eq('thread_id',thread);check(hiddenMessages);expect(hiddenMessages.data).toEqual([]);
      check(await db.from('saas_workspace_members').update({role:'admin'}).eq('workspace_id',workspace).eq('user_id',id));
      const visible=await client.from('email_reply_threads').select('id').eq('id',thread);check(visible);expect(visible.data).toEqual([{id:thread}]);
      await client.from('email_reply_threads').update({stage:'won'}).eq('id',thread);
      const unchanged=await db.from('email_reply_threads').select('stage').eq('id',thread).single();check(unchanged);expect(unchanged.data?.stage).toBe('new');
      check(await db.from('saas_workspace_members').insert({workspace_id:other,user_id:id,role:'owner'}));
      check(await db.from('user_workspace_preferences').update({workspace_id:other}).eq('user_id',id));
      const wrongWorkspace=await client.from('email_reply_threads').select('id').eq('id',thread);check(wrongWorkspace);expect(wrongWorkspace.data).toEqual([]);
    }finally{
      check(await db.from('user_workspace_preferences').delete().eq('user_id',id));
      check(await db.from('saas_workspace_members').delete().eq('user_id',id));
      check(await db.auth.admin.deleteUser(id));
    }
  },30000);
  it('atomically permits only one concurrent dispatch and keeps the full estimated charge', async () => {
    const results = await Promise.all([reserve(), reserve()]);
    expect(results.filter(r => !r.error && r.data)).toHaveLength(1);
    expect(results.filter(r => r.error?.message.includes('Previous delivery needs review'))).toHaveLength(1);
    const events = await db.from('outreach_cost_events').select('estimated_micros').eq('workspace_id', workspace); check(events);
    expect(events.data?.map(e => e.estimated_micros)).toEqual([10000]);
    const messages = await db.from('email_reply_messages').select('status').eq('thread_id', thread); check(messages);
    expect(messages.data?.filter(m=>m.status==='reserved')).toEqual([{ status: 'reserved' }]);
  });
  afterAll(async () => {
    for (const table of ['notification_receipts','workspace_notifications','email_reply_messages', 'email_reply_threads', 'email_sequence_messages', 'email_sequence_enrollments', 'email_sequences', 'mailboxes', 'outreach_cost_events', 'outreach_cost_limits', 'outreach_cost_rates', 'activities', 'contacts', 'outreach_settings', 'saas_workspace_members'] as const) check(await db.from(table).delete().in('workspace_id', [workspace, other]));
    check(await db.from('saas_workspaces').delete().in('id', [workspace, other]));
  });
});