import {loadIntegration,resendSend,waSendTemplate,waTemplates} from './providers.server';
import {personalizeMessage} from './linkedin-rules';
export async function sendOutreachChannel(action:string,raw:string,contact:Record<string,unknown>,workspaceId:string,campaignId:string,operationKey:string,tracking?:{opens?:boolean|undefined;clicks?:boolean|undefined}){
 const bill = async (category: 'email'|'whatsapp') => {
  const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');
  const campaign=await db.from('linkedin_campaigns').select('project_id').eq('id',campaignId).eq('workspace_id',workspaceId).single();
  if(campaign.error||!campaign.data)throw new Error('Campaign not available');
  const {reserveCost}=await import('./cost-controls.server');
  await reserveCost({workspace:workspaceId,project:campaign.data.project_id,campaign:campaignId,category,key:`auxiliary-channel:${operationKey}`});
 };
 if(action==='send_email'){
  if(!contact['email_opt_in']||typeof contact['email']!=='string'||!contact['email'])throw new Error('Contact has no email consent or address');
  const config=await loadIntegration<{api_key:string}>('resend',workspaceId);if(!config)throw new Error('Add a sender domain before running email steps');const email=config.config['from_email'],name=config.config['from_name'];if(!email)throw new Error('Verify a sender domain and choose a From email');if(config.config['mode']==='managed'&&config.config['status']!=='verified')throw new Error('Sender domain is not verified');const key=config.secret.api_key||process.env['RESEND_API_KEY'];if(!key)throw new Error('Email sending is not enabled');const from=name?`${name} <${email}>`:email;
  const lines=personalizeMessage(raw,contact).split('\n');const subject=lines.shift()?.trim();if(!subject||!lines.join('\n').trim())throw new Error('Email requires a subject on the first line and a body below');
  const {textToHtml,decorateEmail}=await import('./email-tracking.server');const html=tracking?await decorateEmail(textToHtml(lines.join('\n')),operationKey,tracking):textToHtml(lines.join('\n'));const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');
  const {data:r,error}=await db.from('campaign_recipients').insert({workspace_id:workspaceId,campaign_id:campaignId,contact_id:typeof contact['id']==='string'?contact['id']:null,channel:'email',address:contact['email'],status:'needs_review'}).select('id').single();if(error)throw error;
  const {prepareMarketingEmail}=await import('./marketing-unsubscribe.server');const prepared=await prepareMarketingEmail(r.id,html);
  await bill('email');
  const id=await resendSend(key,from,contact['email'],subject,prepared.html,prepared.headers);
  const {error:saveError}=await db.from('campaign_recipients').update({status:'sent',provider_message_id:id,sent_at:new Date().toISOString()}).eq('id',r.id);if(saveError)throw saveError;return id;
 }
 if(action==='send_whatsapp'){
  if(!contact['whatsapp_opt_in']||typeof contact['mobile']!=='string'||!contact['mobile'])throw new Error('Contact has no WhatsApp consent or mobile number');
  const config=await loadIntegration('whatsapp',workspaceId);const token=config?.secret['access_token'],phone=config?.config['phone_number_id'],waba=config?.config['business_account_id'];if(!token||!phone||!waba)throw new Error('Connect WhatsApp Business with a template account');
  const lines=raw.split('\n');const [name,language]=String(lines.shift()??'').trim().split('|');if(!name||!language)throw new Error('Use template_name|language on the first line');const templates=await waTemplates(token,waba);const t=templates.find(t=>t.name===name&&t.language===language&&t.status==='APPROVED');if(!t)throw new Error('Choose an approved WhatsApp template');
  const params=lines.filter(Boolean).map(p=>personalizeMessage(p,contact));const required=new Set([...t.body.matchAll(/\{\{(\d+)\}\}/g)].map(m=>m[1])).size;if(params.length!==required)throw new Error(`Template needs ${required} parameter lines`);
  await bill('whatsapp');
  return waSendTemplate(token,phone,contact['mobile'].replace(/\D/g,''),name,language,params);
 }
 throw new Error('Unsupported channel');
}
