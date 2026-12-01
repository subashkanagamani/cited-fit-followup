import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { offeringProfileSchema, outreachBriefSchema } from './personalized-outreach';
import { researchRequestSchema, researchCopySchema, researchSourceSchema, publicResearchUrl, validateResearchCopy } from './lead-research';
import type { Json } from '@/integrations/supabase/types';

export const listLeadResearch = createServerFn({ method:'GET' }).middleware([requireSupabaseAuth]).handler(async({context})=>{
  const {data:workspace,error}=await context.supabase.rpc('current_workspace_id');if(error||!workspace)throw new Error('Select a workspace');
  const jobs=await context.supabase.from('lead_research_jobs').select('*').eq('workspace_id',workspace).eq('user_id',context.userId).order('created_at',{ascending:false}).limit(50);
  if(jobs.error)throw jobs.error;return jobs.data;
});
export const leadResearchItems = createServerFn({ method:'GET' }).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({jobId:z.string().uuid(),page:z.number().int().min(1).default(1),state:z.enum(['all','review','blocked','failed','pending']).default('all')}).parse(v)).handler(async({data,context})=>{
  let query=context.supabase.from('lead_research_items').select('*,contacts(first_name,last_name,job_title,companies(name))',{count:'exact'}).eq('job_id',data.jobId);
  if(data.state==='pending')query=query.in('state',['queued','scrape','qualify','write']);else if(data.state!=='all')query=query.eq('state',data.state);
  const r=await query.order('created_at').order('id').range((data.page-1)*25,data.page*25-1);if(r.error)throw r.error;
  const all=await context.supabase.from('lead_research_items').select('state,approved,selected_variant,feedback').eq('job_id',data.jobId).limit(2000);if(all.error)throw all.error;
  return {rows:r.data,total:r.count??0,summary:all.data};
});
export const startLeadResearch = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>researchRequestSchema.parse(v)).handler(async({data,context})=>{
  const {data:workspace,error}=await context.supabase.rpc('current_workspace_id');if(error||!workspace)throw new Error('Select a workspace');
  const settings=await context.supabase.from('outreach_settings').select('ai_paused_reason,offering_profile,offering_sources').eq('workspace_id',workspace).maybeSingle();if(settings.error)throw settings.error;
  if(settings.data?.ai_paused_reason)throw new Error(settings.data.ai_paused_reason);
  let profile=settings.data?.offering_profile, sellerSources=settings.data?.offering_sources;
  if(data.projectId){const p=await context.supabase.from('client_projects').select('profile,status,offering_sources').eq('id',data.projectId).eq('workspace_id',workspace).single();if(p.error||!p.data||['archived','failed'].includes(p.data.status))throw new Error('Project not available');profile=p.data.profile;sellerSources=p.data.offering_sources;}
  const offering=offeringProfileSchema.safeParse(profile);
  if(!offering.success||!offering.data.offering.trim())throw new Error('Review and save your service offering before researching leads');
  if(!offering.data.website.trim())throw new Error('Add your company website and learn your services before starting lead research');
  const sources=z.array(researchSourceSchema).safeParse(sellerSources);
  const safeWebsite=publicResearchUrl(offering.data.website);
  if(!safeWebsite||!sources.success||!sources.data.some(s=>new URL(s.url).hostname===new URL(safeWebsite).hostname))throw new Error('Learn from your company website, review the findings and save your offering first');
  const brief={...data.brief,offering:offering.data};
  const r=await context.supabase.rpc('start_lead_research',{_name:data.name,_brief:brief as unknown as NonNullable<Json>,_contacts:data.contactIds,...(data.projectId?{_project:data.projectId}:{}),_key:data.requestKey});
  if(r.error)throw new Error(r.error.message);return {id:r.data};
});
export const controlLeadResearch = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({jobId:z.string().uuid(),action:z.enum(['pause','resume','cancel'])}).parse(v)).handler(async({data,context})=>{
  const r=await context.supabase.rpc('control_lead_research',{_job:data.jobId,_action:data.action});if(r.error)throw new Error(r.error.message);return {ok:true};
});
export const reviewLeadResearch = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({id:z.string().uuid(),revision:z.number().int().min(0),copy:researchCopySchema,approved:z.boolean(),variant:z.enum(['primary','alternative']),feedback:z.enum(['','interested','meeting','not_interested','no_reply'])}).parse(v)).handler(async({data,context})=>{
  const item=await context.supabase.from('lead_research_items').select('job_id').eq('id',data.id).single();if(item.error)throw new Error('Research draft not available');
  const job=await context.supabase.from('lead_research_jobs').select('brief').eq('id',item.data.job_id).single();if(job.error)throw job.error;
  const brief=outreachBriefSchema.parse(job.data.brief);validateResearchCopy(data.copy,brief.followups);
  const r=await context.supabase.rpc('review_lead_research',{_item:data.id,_revision:data.revision,_copy:data.copy as unknown as NonNullable<Json>,_approved:data.approved,_variant:data.variant,_feedback:data.feedback});if(r.error)throw new Error(r.error.message);return {revision:r.data};
});
export const learnResearchOffering = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({website:z.string().trim().min(1).max(500)}).parse(v)).handler(async({data,context})=>{
  const {data:workspace,error}=await context.supabase.rpc('current_workspace_id');if(error||!workspace)throw new Error('Select a workspace');
  const role=await context.supabase.rpc('workspace_role',{_workspace:workspace});if(role.error||!['owner','admin'].includes(role.data??''))throw new Error('Workspace owner or admin permission required to learn the offering');
  const settings=await context.supabase.from('outreach_settings').select('ai_paused_reason').eq('workspace_id',workspace).maybeSingle();if(settings.error)throw settings.error;if(settings.data?.ai_paused_reason)throw new Error(settings.data.ai_paused_reason);
  const {reserveCost}=await import('./cost-controls.server');const key=crypto.randomUUID();await reserveCost({workspace,category:'website_research',quantity:4,key:`offering:${key}`});await reserveCost({workspace,category:'ai_draft',key:`offering-ai:${key}`});
  const {learnDeepOffering}=await import('./lead-research.server');
  try{return await learnDeepOffering(data.website);}catch(e){
    const {ResearchProviderError}=await import('./lead-research.server');
    if(e instanceof ResearchProviderError&&[401,402,403].includes(e.status)){
      const {supabaseAdmin}=await import('@/integrations/supabase/client.server');await supabaseAdmin.from('outreach_settings').upsert({workspace_id:workspace,ai_paused_reason:e.message},{onConflict:'workspace_id'});
    }
    throw e;
  }
});
export const saveResearchOffering=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({profile:offeringProfileSchema,sources:z.array(researchSourceSchema).max(3),projectId:z.string().uuid().optional()}).parse(v)).handler(async({data,context})=>{
  const {data:workspace,error}=await context.supabase.rpc('current_workspace_id');if(error||!workspace)throw new Error('Select a workspace');
  const role=await context.supabase.rpc('workspace_role',{_workspace:workspace});if(role.error||!['owner','admin'].includes(role.data??''))throw new Error('Workspace owner or admin permission required');
  const website=publicResearchUrl(data.profile.website);
  if(data.sources.some(s=>!website||!publicResearchUrl(s.url)||new URL(s.url).hostname!==new URL(website).hostname))throw new Error('Offering sources must belong to your company website');
  const values={offering_sources:data.sources as unknown as NonNullable<Json>,offering_learned_at:data.sources.length?new Date().toISOString():null};
  const r=data.projectId?await context.supabase.from('client_projects').update({...values,profile:data.profile as unknown as NonNullable<Json>}).eq('workspace_id',workspace).eq('id',data.projectId).select('id').single():await context.supabase.from('outreach_settings').upsert({...values,workspace_id:workspace,offering_profile:data.profile as unknown as NonNullable<Json>},{onConflict:'workspace_id'});
  if(r.error)throw r.error;return {saved:true};
});
export const approvedResearchDrafts = createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({jobId:z.string().uuid(),channel:z.enum(['email','linkedin'])}).parse(v)).handler(async({data,context})=>{
  const job=await context.supabase.from('lead_research_jobs').select('brief,project_id,name').eq('id',data.jobId).single();if(job.error)throw new Error('Research job not available');
  const r=await context.supabase.from('lead_research_items').select('*').eq('job_id',data.jobId).eq('approved',true).eq('state','review').limit(2000);if(r.error)throw r.error;
  const {qualificationSchema,researchCopySchema,researchSourceSchema,researchCanPitch}=await import('./lead-research');
  const drafts=r.data.map(i=>{
    const q=qualificationSchema.parse(i.qualification),sources=z.array(researchSourceSchema).parse(i.sources);if(!researchCanPitch(q,sources))throw new Error('Approved research is stale; start fresh research');
    const copy=researchCopySchema.parse(i.copy);
    return {contactId:i.contact_id,angle:copy.angle,evidence:q.facts.map(f=>`${f.fact} — ${sources.find(s=>s.id===f.sourceId)?.url??''}`),missingDetails:q.missingDetails,approved:true,messages:copy[data.channel][i.selected_variant as 'primary'|'alternative'],researchItemId:i.id,researchVariant:i.selected_variant as 'primary'|'alternative'};
  });
  return {drafts,brief:{...outreachBriefSchema.parse(job.data.brief),channel:data.channel},projectId:job.data.project_id,name:job.data.name};
});