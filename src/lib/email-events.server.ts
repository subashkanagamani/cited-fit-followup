export async function processEmailEvent(eventId:string,event:{type:string;created_at?:string|undefined;data?:{email_id?:string|undefined}|undefined}){
 const messageId=event.data?.email_id;if(!messageId)return;const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');const {data:r,error}=await db.from('campaign_recipients').select('*').eq('channel','email').eq('provider_message_id',messageId).maybeSingle();if(error)throw error;if(!r)return;
 const {error:insertError}=await db.from('email_delivery_events').insert({id:eventId,workspace_id:r.workspace_id,recipient_id:r.id,kind:event.type,occurred_at:event.created_at??new Date().toISOString()});if(insertError&&insertError.code!=='23505')throw insertError;
 const status=event.type==='email.delivered'?'delivered':event.type==='email.bounced'?'bounced':event.type==='email.complained'?'complained':null;if(status){const {error}=await db.from('campaign_recipients').update({status}).eq('id',r.id).not('status','in','(bounced,complained)');if(error)throw error;}
 if(r.contact_id&&['email.bounced','email.complained'].includes(event.type)){const {error}=await db.from('contacts').update({email_opt_in:false}).eq('id',r.contact_id).eq('workspace_id',r.workspace_id);if(error)throw error;}
 const {error:counterError}=await db.rpc('refresh_email_engagement',{_campaign:r.campaign_id});if(counterError)throw counterError;
}
