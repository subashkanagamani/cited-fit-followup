import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
const suite=process.env['TEST_SESSION_FILE']?describe:describe.skip;
suite('research queue database isolation',()=>{
  let client:SupabaseClient<Database>,contact:string,workspace:string;
  const brief={offer:'Accessibility audits',audience:'Retail buyers',goal:'Introductory call',tone:'Professional',language:'English',channel:'email',followups:0,delayDays:3};
  beforeAll(async()=>{
    const path=process.env['TEST_SESSION_FILE'],url=process.env['VITE_SUPABASE_URL'],key=process.env['VITE_SUPABASE_PUBLISHABLE_KEY'];if(!path||!url||!key)throw new Error('Missing verification configuration');
    const session=JSON.parse(readFileSync(path,'utf8')) as {session:{access_token:string;refresh_token:string}};
    client=createClient<Database>(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(input,init)=>{const h=new Headers(init?.headers);if(key.startsWith('sb_')&&h.get('Authorization')===`Bearer ${key}`)h.delete('Authorization');h.set('apikey',key);return fetch(input,{...init,headers:h});}}});
    const login=await client.auth.setSession(session.session);if(login.error)throw login.error;
    const ws=await client.rpc('current_workspace_id');if(ws.error||!ws.data)throw new Error('Workspace unavailable');workspace=ws.data;
    const lead=await client.from('contacts').select('id').eq('email','research-verify-20261125@example.invalid').single();if(lead.error)throw lead.error;contact=lead.data.id;
  });
  it('replays identical requests once and rejects altered replay',async()=>{
    const key=crypto.randomUUID(),input={_name:'Research database verification',_brief:brief,_contacts:[contact],_key:key};
    const first=await client.rpc('start_lead_research',input);expect(first.error).toBeNull();expect(first.data).toMatch(/^[a-f0-9-]{36}$/);
    const replay=await client.rpc('start_lead_research',input);expect(replay.data).toBe(first.data);
    expect((await client.rpc('start_lead_research',{...input,_name:'Changed'})).error?.message).toContain('different content');
    if(first.data)await client.rpc('control_lead_research',{_job:first.data,_action:'cancel'});
  });
  it('rejects unknown or foreign recipients',async()=>{expect((await client.rpc('start_lead_research',{_name:'Foreign research',_brief:brief,_contacts:[crypto.randomUUID()],_key:crypto.randomUUID()})).error?.message).toContain('unavailable');});
  it('enforces the bounded 2000-lead request',async()=>{expect((await client.rpc('start_lead_research',{_name:'Oversized',_brief:brief,_contacts:Array.from({length:2001},()=>contact),_key:crypto.randomUUID()})).error?.message).toContain('Invalid research request');});
  it('never allows signed-in users to claim service worker leases',async()=>{expect((await client.rpc('claim_lead_research_work',{})).error).not.toBeNull();expect((await client.rpc('finish_lead_research_work',{_job:crypto.randomUUID(),_token:crypto.randomUUID()})).error).not.toBeNull();});
  it('denies direct unreviewed edits to persisted research results',async()=>{
    const result=await client.from('lead_research_items').update({approved:true}).eq('workspace_id',workspace).select('id');
    expect(result.error!==null||result.data?.length===0).toBe(true);
    const read=await client.from('lead_research_items').select('approved').eq('workspace_id',workspace);expect(read.error).toBeNull();expect(read.data?.every(i=>!i.approved)).toBe(true);
  });
  it('denies controlling another users job',async()=>{expect((await client.rpc('control_lead_research',{_job:crypto.randomUUID(),_action:'resume'})).error?.message).toContain('not available');});
});