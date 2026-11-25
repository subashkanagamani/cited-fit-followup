import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { deliverySettingsSchema } from './report-delivery';
export const reportDeliveryData = createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
  const {data:w,error}=await context.supabase.rpc('current_workspace_id');if(error||!w)throw new Error('Choose a workspace');
  const {data:role,error:roleError}=await context.supabase.rpc('workspace_role',{_workspace:w});if(roleError)throw new Error(roleError.message);
  if(role!=='owner')return {owner:false,settings:null,deliveries:[]};
  const [settings,deliveries]=await Promise.all([context.supabase.from('workspace_report_settings').select('*').eq('workspace_id',w).maybeSingle(),context.supabase.from('workspace_report_deliveries').select('id,recipient,period_key,status,attempts,provider_id,error,created_at').eq('workspace_id',w).order('created_at',{ascending:false}).limit(200)]);
  if(settings.error||deliveries.error)throw new Error(settings.error?.message??deliveries.error?.message);
  return {owner:true,settings:settings.data,deliveries:deliveries.data??[]};
});
export const saveReportDelivery = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>deliverySettingsSchema.parse(v)).handler(async({data,context})=>{
  const {error}=await context.supabase.rpc('save_workspace_report_settings',{_enabled:data.enabled,_recipients:data.recipients,_frequency:data.frequency,_hour:data.hour,_weekday:data.weekday,_timezone:data.timezone,_digest:data.digest});
  if(error)throw new Error(error.message);return {ok:true};
});
export const retryReportDelivery = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({id:z.string().uuid()}).parse(v)).handler(async({data,context})=>{
  const {error}=await context.supabase.rpc('retry_workspace_report',{_id:data.id});if(error)throw new Error(error.message);return {ok:true};
});