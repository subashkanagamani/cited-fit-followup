import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { supabaseAdmin as db } from '@/integrations/supabase/client.server';
import type { Database } from '@/integrations/supabase/types';
const database = process.env['SUPABASE_SERVICE_ROLE_KEY'] ? describe : describe.skip;
database('agency review, reporting and notification isolation', () => {
  const agency=crypto.randomUUID(), ws=crypto.randomUUID(), foreign=crypto.randomUUID(), seq=crypto.randomUUID();
  const mail=crypto.randomUUID(), mailB=crypto.randomUUID(), primary=crypto.randomUUID(), contact=crypto.randomUUID(), enrollment=crypto.randomUUID();
  const users:string[]=[], clients:SupabaseClient<Database>[]=[];
  const additional=Array.from({length:4},()=>crypto.randomUUID());
  const allWs=[ws,foreign,...additional];
  const check=(r:{error:{message:string}|null})=>{if(r.error)throw new Error(r.error.message);};
  const brief={icp:'Finance leaders in SaaS businesses',geography:'UK',companySize:'50–200',roles:'CFO',exclusions:'Competitors',language:'English'};
  async function makeUser() {
    const email=`rollout-${crypto.randomUUID()}@example.invalid`,password=crypto.randomUUID()+crypto.randomUUID();
    const r=await db.auth.admin.createUser({email,password,email_confirm:true});check(r);
    const id=r.data.user?.id;if(!id)throw new Error('Fixture user unavailable');users.push(id);
    const url=process.env['SUPABASE_URL'],key=process.env['SUPABASE_PUBLISHABLE_KEY'];if(!url||!key)throw new Error('Missing test connection');
    const client=createClient<Database>(url,key,{auth:{persistSession:false,autoRefreshToken:false,storageKey:`rollout-${id}`},global:{fetch:(input,init)=>{const h=new Headers(init?.headers);if(key.startsWith('sb_')&&h.get('Authorization')===`Bearer ${key}`)h.delete('Authorization');h.set('apikey',key);return fetch(input,{...init,headers:h});}}});
    check(await client.auth.signInWithPassword({email,password}));clients.push(client);
    return id;
  }
  function owner(){const c=clients[0];if(!c)throw new Error('Owner missing');return c;}
  function member(){const c=clients[1];if(!c)throw new Error('Member missing');return c;}
  async function review(){const r=await db.from('campaign_reviews').select('*').eq('campaign_id',seq).single();check(r);if(!r.data)throw new Error('Missing review');return r.data;}
  beforeAll(async()=>{
    const ownerId=await makeUser(),memberId=await makeUser();
    check(await db.from('agencies').insert({id:agency,name:'Rollout test',created_by:ownerId}));
    check(await db.from('agency_members').insert([{agency_id:agency,user_id:ownerId,role:'owner'},{agency_id:agency,user_id:memberId,role:'member'}]));
    check(await db.from('saas_workspaces').insert(allWs.map((id,i)=>({id,name:`Rollout client ${i}`,status:'active',agency_id:agency,company_domain:`rollout-${id}.invalid`}))));
    check(await db.from('saas_workspace_members').insert([{workspace_id:ws,user_id:ownerId,role:'owner'},{workspace_id:ws,user_id:memberId,role:'member'},...additional.map(id=>({workspace_id:id,user_id:ownerId,role:'admin'}))]));
    check(await owner().rpc('switch_workspace',{_workspace:ws}));check(await member().rpc('switch_workspace',{_workspace:ws}));
    check(await db.from('email_sequences').insert({id:seq,workspace_id:ws,name:'Review test',owner_id:ownerId,steps:[{type:'email',delay_days:0,subject:'Hello',body:'An approved offering'}],status:'paused'}));
    check(await db.from('mailboxes').insert([{id:mail,workspace_id:ws,user_id:ownerId,email:'a@separate-rollout.invalid',provider:'GOOGLE',status:'ok'},{id:mailB,workspace_id:ws,user_id:ownerId,email:'b@separate-rollout.invalid',provider:'GOOGLE',status:'ok'},{id:primary,workspace_id:ws,user_id:ownerId,email:`a@rollout-${ws}.invalid`,provider:'GOOGLE',status:'ok'}]));
    check(await db.from('contacts').insert({id:contact,workspace_id:ws,first_name:'Safety',email:'lead@example.invalid'}));
    check(await db.from('email_sequence_enrollments').insert({id:enrollment,workspace_id:ws,sequence_id:seq,mailbox_id:mail,contact_id:contact,enrolled_by:ownerId,status:'paused'}));
  },30000);
  it('preserves campaigns that have not opted into review',async()=>{
    const r=await db.rpc('campaign_review_ready',{_channel:'email_sequences',_campaign:seq,_workspace:ws});check(r);expect(r.data).toBe(true);
  });
  it('blocks dispatch until an editor-submitted campaign is approved',async()=>{
    check(await member().rpc('save_campaign_review',{_channel:'email_sequences',_campaign:seq,_brief:brief,_revision:0}));
    expect((await db.rpc('campaign_review_ready',{_channel:'email_sequences',_campaign:seq,_workspace:ws})).data).toBe(false);
    const r=await db.from('email_sequence_enrollments').update({status:'failed',last_error:'Delivery reserved — verify before resuming'}).eq('id',enrollment);
    expect(r.error?.message).toContain('awaiting manager review');
  });
  it('rejects approval from a member and rejects stale revision',async()=>{
    const r=await review();
    expect((await member().rpc('decide_campaign_review',{_id:r.id,_revision:r.revision,_approve:true,_note:''})).error?.message).toContain('Only workspace managers');
    expect((await owner().rpc('decide_campaign_review',{_id:r.id,_revision:99,_approve:true,_note:''})).error?.message).toContain('Review changed');
  });
  it('approves without activating and invalidates approval when copy changes',async()=>{
    const r=await review();check(await owner().rpc('decide_campaign_review',{_id:r.id,_revision:r.revision,_approve:true,_note:'Reviewed'}));
    expect((await db.rpc('campaign_review_ready',{_channel:'email_sequences',_campaign:seq,_workspace:ws})).data).toBe(true);
    expect((await db.from('email_sequences').select('status').eq('id',seq).single()).data?.status).toBe('paused');
    check(await db.from('email_sequences').update({steps:[{type:'email',delay_days:0,subject:'Changed',body:'Changed copy'}]}).eq('id',seq));
    expect((await db.rpc('campaign_review_ready',{_channel:'email_sequences',_campaign:seq,_workspace:ws})).data).toBe(false);
  });
  it('does not invalidate approval for activity counters or status changes',async()=>{
    const r=await review();check(await owner().rpc('decide_campaign_review',{_id:r.id,_revision:r.revision,_approve:true,_note:''}));
    check(await db.from('email_sequences').update({status:'draft'}).eq('id',seq));
    expect((await db.rpc('campaign_review_ready',{_channel:'email_sequences',_campaign:seq,_workspace:ws})).data).toBe(true);
  });
  it('blocks reviewing a foreign campaign',async()=>{
    expect((await owner().rpc('save_campaign_review',{_channel:'email_sequences',_campaign:crypto.randomUUID(),_brief:brief,_revision:0})).error?.message).toContain('Campaign not found');
  });
  it('defaults new mailboxes to 25 sends and blocks the primary domain',async()=>{
    const r=await db.from('mailboxes').select('daily_limit').eq('id',mail).single();check(r);expect(r.data?.daily_limit).toBe(25);
    expect((await db.rpc('reserve_mailbox_send',{_mailbox:primary,_workspace:ws})).data).toBe(false);
  });
  it('enforces the shared 125-per-domain cap under concurrent reservations',async()=>{
    const today=new Date().toISOString().slice(0,10);
    check(await db.from('mailboxes').update({daily_limit:125,sent_today:124,sent_day:today}).eq('id',mail));
    const r=await Promise.all([mail,mailB].map(id=>db.rpc('reserve_mailbox_send',{_mailbox:id,_workspace:ws})));
    r.forEach(check);expect(r.filter(x=>x.data).length).toBe(1);
    const rows=await db.from('mailboxes').select('sent_today').in('id',[mail,mailB]);check(rows);expect(rows.data?.reduce((a,b)=>a+b.sent_today,0)).toBe(125);
  });
  it('blocks paused client reservations',async()=>{
    check(await db.from('saas_workspaces').update({agency_paused:true}).eq('id',ws));
    expect((await db.rpc('reserve_mailbox_send',{_mailbox:mailB,_workspace:ws})).data).toBe(false);
    check(await db.from('saas_workspaces').update({agency_paused:false}).eq('id',ws));
  });
  it('shows five authorized clients but not an associated client without membership',async()=>{
    const r=await owner().rpc('agency_outreach_report',{_agency:agency,_from:'2026-11-01',_to:'2026-11-30'});check(r);
    expect(r.data?.length).toBe(5);expect(r.data?.map(x=>x.workspace_id)).not.toContain(foreign);
    const denied=await member().rpc('agency_outreach_report',{_agency:agency,_from:'2026-11-01',_to:'2026-11-30'});check(denied);expect(denied.data).toEqual([]);
  });
  it('uses per-user notification receipts and prevents foreign preference writes',async()=>{
    const event=crypto.randomUUID();
    check(await db.from('workspace_notifications').insert({id:event,workspace_id:ws,kind:'hot_lead',event_key:'receipt-test',title:'Hot test',message:'Visible only to owner',target_user_id:users[0] ?? null}));
    const hidden=await member().from('workspace_notifications').select('id').eq('id',event);check(hidden);expect(hidden.data).toEqual([]);
    const own=await owner().from('workspace_notifications').select('id').eq('id',event);check(own);expect(own.data?.length).toBe(1);
    const bad=await member().from('notification_preferences').insert({workspace_id:ws,user_id:users[0] ?? '',hot_lead:false});expect(bad.error?.code).toBe('42501');
    check(await owner().from('notification_receipts').insert({workspace_id:ws,notification_id:event,user_id:users[0] ?? ''}));
    expect((await member().from('notification_receipts').select('*').eq('notification_id',event)).data).toEqual([]);
  });
  it('captures blocked-campaign alerts once for repeated unchanged failure',async()=>{
    check(await db.from('email_sequence_enrollments').update({status:'failed',last_error:'Provider disconnected'}).eq('id',enrollment));
    check(await db.from('email_sequence_enrollments').update({status:'failed',last_error:'Provider disconnected'}).eq('id',enrollment));
    const r=await db.from('workspace_notifications').select('id').eq('workspace_id',ws).eq('kind','blocked_campaign').eq('message','Provider disconnected');check(r);expect(r.data?.length).toBe(1);
  });
  it('only workspace owners can choose report delivery recipients',async()=>{
    const args={_enabled:true,_recipients:['owner@example.invalid'],_frequency:'daily',_hour:9,_weekday:1,_timezone:'Asia/Kolkata',_digest:true};
    expect((await member().rpc('save_workspace_report_settings',args)).error?.message).toContain('Only this workspace owner');
    check(await owner().rpc('save_workspace_report_settings',args));
    const r=await db.from('workspace_report_settings').select('recipients,configured_by').eq('workspace_id',ws).single();check(r);expect(r.data).toEqual({recipients:['owner@example.invalid'],configured_by:users[0]});
  });
  it('queues exactly one local-time report per recipient and period with no duplicate on replay',async()=>{
    check(await db.rpc('queue_workspace_reports',{_at:'2026-11-25T03:30:00Z'}));
    check(await db.rpc('queue_workspace_reports',{_at:'2026-11-25T03:45:00Z'}));
    const r=await db.from('workspace_report_deliveries').select('*').eq('workspace_id',ws);check(r);expect(r.data?.length).toBe(1);
    expect(r.data?.[0]?.recipient).toBe('owner@example.invalid');expect(r.data?.[0]?.period_key).toBe('daily:2026-11-25');
    expect(r.data?.[0]?.snapshot).toMatchObject({client_name:'Rollout client 0',timezone:'Asia/Kolkata'});
  });
  it('allows a single concurrent report claim and never retries an uncertain delivery',async()=>{
    const r=await db.from('workspace_report_deliveries').select('id').eq('workspace_id',ws).single();check(r);if(!r.data)throw new Error('Report missing');
    const claims=await Promise.all([db.rpc('claim_workspace_report',{_id:r.data.id}),db.rpc('claim_workspace_report',{_id:r.data.id})]);claims.forEach(check);expect(claims.filter(c=>c.data).length).toBe(1);
    check(await db.from('workspace_report_deliveries').update({status:'uncertain'}).eq('id',r.data.id));
    expect((await owner().rpc('retry_workspace_report',{_id:r.data.id})).error?.message).toContain('Only blocked unsent');
  });
  it('cancels queued reports when the owner changes recipients',async()=>{
    check(await db.rpc('queue_workspace_reports',{_at:'2026-11-26T03:30:00Z'}));
    check(await owner().rpc('save_workspace_report_settings',{_enabled:false,_recipients:['new-owner@example.invalid'],_frequency:'weekly',_hour:9,_weekday:1,_timezone:'Asia/Kolkata',_digest:true}));
    const r=await db.from('workspace_report_deliveries').select('status').eq('workspace_id',ws).eq('period_key','daily:2026-11-26').single();check(r);expect(r.data?.status).toBe('cancelled');
  });
  afterAll(async()=>{
    for(const table of ['workspace_report_deliveries','workspace_report_settings','notification_receipts','notification_preferences','workspace_notifications','campaign_reviews','email_sequence_messages','email_sequence_enrollments','mailbox_setup','mailboxes','email_sequences','contacts','activities','saas_usage_events'] as const)check(await db.from(table).delete().in('workspace_id',allWs));
    check(await db.from('platform_audit_log').delete().in('actor_id',users));
    check(await db.from('user_workspace_preferences').delete().in('workspace_id',allWs));
    check(await db.from('saas_workspace_members').delete().in('workspace_id',allWs));check(await db.from('saas_workspaces').delete().in('id',allWs));
    check(await db.from('agency_members').delete().eq('agency_id',agency));check(await db.from('agencies').delete().eq('id',agency));
    for(const id of users)check(await db.auth.admin.deleteUser(id));
  },30000);
});