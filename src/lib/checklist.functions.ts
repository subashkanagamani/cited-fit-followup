import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
export const submitContactInquiry=createServerFn({method:'POST'}).inputValidator((v:unknown)=>z.object({name:z.string().trim().min(1).max(200),email:z.string().email().max(254),message:z.string().trim().min(10).max(3000),website:z.string().max(100).default('')}).parse(v)).handler(async({data})=>{
 if(data.website)return {ok:true};const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');
 const {count,error}=await db.from('contact_inquiries').select('id',{count:'exact',head:true}).eq('email',data.email).gte('created_at',new Date(Date.now()-3600000).toISOString());if(error)throw error;if((count??0)>=3)throw new Error('Please wait before sending another enquiry.');const {error:saveError}=await db.from('contact_inquiries').insert({name:data.name,email:data.email,message:data.message});if(saveError)throw saveError;return {ok:true};
});
export const getPlatformOverview=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 const {data:allowed,error}=await context.supabase.rpc('is_platform_admin');if(error)throw error;if(!allowed)throw new Error('Platform administrator access required');
 const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');const [workspaces,members,inquiries]=await Promise.all([db.from('saas_workspaces').select('id,name,status,created_at').order('created_at',{ascending:false}),db.from('saas_workspace_members').select('workspace_id'),db.from('contact_inquiries').select('*').order('created_at',{ascending:false}).limit(100)]);for(const r of [workspaces,members,inquiries])if(r.error)throw r.error;
 return {workspaces:(workspaces.data??[]).map(w=>({...w,members:members.data?.filter(m=>m.workspace_id===w.id).length??0})),inquiries:inquiries.data??[]};
});
export const setPlatformWorkspaceStatus=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({id:z.string().uuid(),status:z.enum(['active','suspended'])}).parse(v)).handler(async({data,context})=>{
 const {data:allowed,error}=await context.supabase.rpc('is_platform_admin');if(error)throw error;if(!allowed)throw new Error('Platform administrator access required');const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');const {error:saveError}=await db.from('saas_workspaces').update({status:data.status}).eq('id',data.id);if(saveError)throw saveError;return {ok:true};
});
