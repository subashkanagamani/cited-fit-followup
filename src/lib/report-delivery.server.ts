import { deliveryHtml } from './report-delivery';
export async function runWorkspaceReports() {
  const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');
  const queued=await db.rpc('queue_workspace_reports',{_at:new Date().toISOString()});if(queued.error)throw new Error(queued.error.message);
  // Interrupted dispatches stay uncertain, never automatically return to the queue.
  await db.from('workspace_report_deliveries').update({status:'uncertain',error:'Interrupted delivery; verify receipt before taking any action'}).eq('status','reserved').lt('updated_at',new Date(Date.now()-10*60000).toISOString());
  const {data:due,error}=await db.from('workspace_report_deliveries').select('*').eq('status','queued').order('created_at').limit(5);if(error)throw new Error(error.message);
  let sent=0,blocked=0;
  for(const row of due??[]){
    const claim=await db.rpc('claim_workspace_report',{_id:row.id});if(claim.error)throw new Error(claim.error.message);if(!claim.data)continue;
    let started=false;
    try {
      const {loadIntegration}=await import('./providers.server');
      const integration=await loadIntegration<{api_key?:string}>('resend',row.workspace_id);
      if(!integration?.config['from_email'])throw new Error('Verify an Email sender domain before report delivery');
      const fromEmail=integration.config['from_email'];
      if(integration.config['mode']==='managed'&&integration.config['status']!=='verified')throw new Error('Email sender domain is not verified');
      const domains=(integration.config['domains']??'').split(',').map(d=>d.trim().toLowerCase()).filter(Boolean);
      const domain=fromEmail.split('@')[1]?.toLowerCase()??'';
      if(integration.config['mode']!=='managed'&&!domains.some(d=>domain===d||domain.endsWith(`.${d}`)))throw new Error('Email sender verification is unavailable');
      const key=integration.secret.api_key??(integration.config['mode']==='managed'?process.env['RESEND_API_KEY']:undefined);if(!key)throw new Error('Email report delivery is not configured');
      const {reserveCost}=await import('./cost-controls.server');await reserveCost({workspace:row.workspace_id,category:'email',key:`report:${row.id}`});
      // Read owner configuration again after provider/cost preflight, before any network dispatch.
      const {data:settings,error:settingsError}=await db.from('workspace_report_settings').select('*').eq('workspace_id',row.workspace_id).single();
      if(settingsError||!settings.enabled||settings.revision!==row.settings_revision||!settings.recipients.includes(row.recipient))throw new Error('Delivery settings changed before dispatch');
      const {data:owner,error:ownerError}=await db.from('saas_workspace_members').select('role').eq('workspace_id',row.workspace_id).eq('user_id',settings.configured_by).maybeSingle();
      if(ownerError||owner?.role!=='owner')throw new Error('Report configuration owner no longer has access');
      started=true;
      const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${key}`,'content-type':'application/json','Idempotency-Key':`workspace-report-${row.id}`},body:JSON.stringify({from:fromEmail,to:[row.recipient],subject:`RevoLogic workspace report · ${row.period_key}`,html:deliveryHtml(row.snapshot)})});
      if(!response.ok)throw new Error('Email provider did not confirm report delivery');
      const result=await response.json() as {id?:string};if(!result.id)throw new Error('Email provider receipt missing');
      const saved=await db.from('workspace_report_deliveries').update({status:'sent',provider_id:result.id,error:null,updated_at:new Date().toISOString()}).eq('id',row.id).eq('status','reserved');if(saved.error)throw saved.error;
      sent++;
    }catch(e){
      console.error('Workspace report delivery failed',e);
      const updated=await db.from('workspace_report_deliveries').update({status:started?'uncertain':'blocked',error:started?'Provider receipt uncertain; automatic retry disabled':(e as Error).message.slice(0,500),updated_at:new Date().toISOString()}).eq('id',row.id).eq('status','reserved');if(updated.error)throw updated.error;blocked++;
    }
  }
  return {queued:queued.data,sent,blocked};
}