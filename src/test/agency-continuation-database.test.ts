import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
const enabled = process.env['TEST_SESSION_FILE'] && process.env['TEST_WORKSPACE_ID'] && process.env['TEST_FOREIGN_CONTACT'];
const suite = enabled ? describe : describe.skip;
suite('agency continuation database isolation and replay', () => {
  let client: SupabaseClient<Database>;
  const check = (r: { error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); };
  async function start(total = 1) {
    const r = await client.rpc('start_lead_import', { _source:'Database verification',_total:total }); check(r); if (!r.data) throw new Error('Import ID missing'); return r.data;
  }
  async function stage(id: string, rows: { first_name: string; email?: string; linkedin_url?: string }[]) {
    const r = await client.rpc('stage_lead_import', { _job:id,_offset:0,_rows:rows }); check(r); return r.data;
  }
  beforeAll(async () => {
    const path = process.env['TEST_SESSION_FILE'], ws = process.env['TEST_WORKSPACE_ID'];
    const url = process.env['VITE_SUPABASE_URL'], key = process.env['VITE_SUPABASE_PUBLISHABLE_KEY'];
    if (!path || !ws || !url || !key) throw new Error('Missing isolated verification context');
    const session = JSON.parse(readFileSync(path,'utf8')) as { session: { access_token: string; refresh_token: string } };
    client = createClient<Database>(url,key,{ auth:{ persistSession:false,autoRefreshToken:false,storageKey:'agency-verification-client' },global:{ fetch:(input,init) => { const h = new Headers(init?.headers); if (key.startsWith('sb_') && h.get('Authorization') === `Bearer ${key}`) h.delete('Authorization'); h.set('apikey',key); return fetch(input,{ ...init,headers:h }); } } });
    check(await client.auth.setSession(session.session)); check(await client.rpc('switch_workspace', { _workspace:ws }));
  });
  afterAll(async () => {
    const original = process.env['TEST_ORIGINAL_WORKSPACE_ID'];
    if (original) check(await client.rpc('switch_workspace', { _workspace:original }));
  });
  it('enforces the 30,000-row upload limit in the database',async () => {
    expect(await start(30000)).toMatch(/^[a-f0-9-]{36}$/);
    expect((await client.rpc('start_lead_import', { _source:'Too many',_total:30001 })).error).not.toBe(null);
  });
  it('rejects staging more than 250 rows and approval before upload completion',async () => {
    const id = await start(251);
    expect((await client.rpc('stage_lead_import', { _job:id,_offset:0,_rows:Array.from({ length:251 }, () => ({ first_name:'Bounded' })) })).error?.message).toContain('Invalid upload batch');
    expect((await client.rpc('commit_lead_import', { _job:id })).error?.message).toContain('Finish uploading');
  });
  it('replays identical upload rows safely and rejects altered replay content',async () => {
    const id = await start(2); const rows = [{ first_name:'Replay',email:`replay-${crypto.randomUUID()}@example.invalid` }];
    expect(await stage(id,rows)).toBe(1); expect(await stage(id,rows)).toBe(1);
    expect((await client.rpc('stage_lead_import', { _job:id,_offset:0,_rows:[{ first_name:'Different' }] })).error?.message).toContain('different content');
  });
  it('deduplicates concurrent uploads atomically within a workspace',async () => {
    const email = `concurrent-${crypto.randomUUID()}@example.invalid`, a = await start(), b = await start();
    await stage(a,[{ first_name:'Concurrent A',email }]); await stage(b,[{ first_name:'Concurrent B',email:email.toUpperCase() }]);
    const results = await Promise.all([client.rpc('commit_lead_import', { _job:a }),client.rpc('commit_lead_import', { _job:b })]); results.forEach(check);
    const contacts = await client.from('contacts').select('id').eq('email',email); check(contacts); expect(contacts.data).toHaveLength(1);
    const outcomes = await client.from('lead_import_rows').select('state,contact_id').in('job_id',[a,b]); check(outcomes);
    expect(outcomes.data?.map(r => r.state).sort()).toEqual(['duplicate','imported']);
    const rerun = await client.rpc('commit_lead_import', { _job:a }); check(rerun); expect(rerun.data).toMatchObject({ remaining:0,contactIds:[] });
  });
  it('rejects foreign contacts and foreign assignee IDs',async () => {
    const foreign = process.env['TEST_FOREIGN_CONTACT']; if (!foreign) throw new Error('Foreign fixture missing');
    const denied = await client.rpc('save_lead_pipeline', { _contact:foreign,_revision:0,_stage:'hot',_assignee:null as unknown as string,_next_step:'denied',_follow_up:null as unknown as string });
    expect(denied.error?.message).toContain('Lead not available');
    const contact = await client.from('contacts').select('id').eq('first_name','Maya').single(); check(contact); if (!contact.data) throw new Error('Lead missing');
    const p = await client.from('lead_pipeline').select('revision').eq('contact_id',contact.data.id).single(); check(p);
    const r = await client.rpc('save_lead_pipeline', { _contact:contact.data.id,_revision:p.data?.revision ?? 0,_stage:'hot',_assignee:crypto.randomUUID(),_next_step:'denied',_follow_up:null as unknown as string });
    expect(r.error?.message).toContain('Assignee is not');
  });
  it('rejects stale pipeline revisions and direct unaudited writes',async () => {
    const contact = await client.from('contacts').select('id').eq('first_name','Maya').single(); check(contact); if (!contact.data) throw new Error('Lead missing');
    expect((await client.rpc('save_lead_pipeline', { _contact:contact.data.id,_revision:0,_stage:'lost',_assignee:null as unknown as string,_next_step:'stale',_follow_up:null as unknown as string })).error?.message).toContain('Lead changed');
    expect((await client.from('lead_pipeline_history').insert({ contact_id:contact.data.id,workspace_id:process.env['TEST_WORKSPACE_ID'] ?? '',actor_id:crypto.randomUUID(),kind:'note',stage:'hot',body:'Forged' })).error).not.toBe(null);
  });
  it('keeps setup inactive and rejects secret material even through direct RPC',async () => {
    const existing = await client.from('agency_integration_setup').select('revision').eq('provider','hubspot').single(); check(existing);
    const rev = existing.data?.revision ?? 0;
    expect((await client.rpc('save_agency_integration_setup', { _provider:'hubspot',_revision:rev,_settings:{ active:true } })).error?.message).toContain('Only nonsensitive inactive');
    expect((await client.rpc('save_agency_integration_setup', { _provider:'hubspot',_revision:rev,_settings:{ token:'private' } })).error?.message).toContain('Only nonsensitive inactive');
    expect((await client.rpc('save_agency_integration_setup', { _provider:'hubspot',_revision:0,_settings:{} })).error?.message).toContain('Setup changed');
    const rows = await client.from('agency_integration_setup').select('active'); check(rows); expect(rows.data).toHaveLength(6); expect(rows.data?.every(r => !r.active)).toBe(true);
  });
  it('never exposes privileged manual-send reservation functions to signed-in callers',async () => {
    const ws = process.env['TEST_WORKSPACE_ID'] ?? '';
    expect((await client.rpc('reserve_whatsapp_manual_reply', { _workspace:ws,_actor:crypto.randomUUID(),_contact:crypto.randomUUID(),_phone:'123',_address:'123456789',_body:'test',_key:crypto.randomUUID() })).error).not.toBe(null);
    expect((await client.rpc('reserve_mailbox_test', { _workspace:ws,_mailbox:crypto.randomUUID(),_actor:crypto.randomUUID(),_recipient:'other@example.invalid',_key:crypto.randomUUID() })).error).not.toBe(null);
  });
  it('does not grant anonymous access to upload or pipeline functions',async () => {
    const url = process.env['VITE_SUPABASE_URL'],key = process.env['VITE_SUPABASE_PUBLISHABLE_KEY']; if (!url || !key) throw new Error('Missing test URL');
    const anon = createClient<Database>(url,key,{ auth:{ persistSession:false,storageKey:'agency-verification-anonymous' } });
    expect((await anon.rpc('list_lead_pipeline',{})).error).not.toBe(null);
    expect((await anon.rpc('start_lead_import',{ _source:'Anonymous',_total:1 })).error).not.toBe(null);
  });
});