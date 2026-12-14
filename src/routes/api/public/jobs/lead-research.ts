import { createFileRoute } from '@tanstack/react-router';
import { authenticateCronRequest } from '@/integrations/supabase/cron-auth';
import { z } from 'zod';

export const Route=createFileRoute('/api/public/jobs/lead-research')({server:{handlers:{POST:async({request})=>{
  const cronFailure=await authenticateCronRequest(request);
  const body=z.object({jobId:z.string().uuid().optional(),steps:z.number().int().min(1).max(6).default(6)}).safeParse(await request.json().catch(()=>({})));
  if(!body.success)return Response.json({error:'Invalid research request'},{status:400});
  if(cronFailure){
    if(!body.data.jobId)return cronFailure;
    const bearer=request.headers.get('Authorization');if(!bearer?.startsWith('Bearer '))return cronFailure;
    const {createClient}=await import('@supabase/supabase-js');
    const url=process.env['SUPABASE_URL'],key=process.env['SUPABASE_PUBLISHABLE_KEY'];if(!url||!key)return Response.json({error:'Authentication unavailable'},{status:503});
    const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:bearer},fetch:(input,init)=>{const headers=new Headers(init?.headers);headers.set('apikey',key);return fetch(input,{...init,headers});}}});
    const user=await client.auth.getUser(bearer.slice(7));if(user.error||!user.data.user)return cronFailure;
    const job=await client.from('lead_research_jobs').select('id,user_id').eq('id',body.data.jobId).eq('user_id',user.data.user.id).single();
    if(job.error||!job.data)return Response.json({error:'Research job not available'},{status:403});
  }
  const {runLeadResearch}=await import('@/lib/lead-research.server');
  // Scheduled runs (no jobId) must finish their work before answering: the scheduler hands them to a background task
  // that ends when the response does, and a stream ends at once. Only a browser request for one job streams progress.
  if(!body.data.jobId){
    try{const result=await runLeadResearch(undefined,body.data.steps);return Response.json({status:'complete',...result});}
    catch(e){console.error('Lead research worker failed',e);return Response.json({status:'error',message:e instanceof Error?e.message:'Research failed'},{status:500});}
  }
  const encoder=new TextEncoder();
  const stream=new ReadableStream({async start(controller){
    let connected=true;
    const send=(value:unknown)=>{if(!connected)return;try{controller.enqueue(encoder.encode(`${JSON.stringify(value)}\n`));}catch{connected=false;}};
    send({status:'started'});
    const heartbeat=setInterval(()=>send({status:'working'}),10000);
    try{const result=await runLeadResearch(body.data.jobId,body.data.steps);send({status:'complete',...result});}
    catch(e){console.error('Lead research worker failed',e);const message=e instanceof Error?e.message:typeof e==='object'&&e!==null&&'message' in e?String(e.message):'Research failed';send({status:'error',message});}
    finally{clearInterval(heartbeat);if(connected)controller.close();}
  }});
  return new Response(stream,{headers:{'Content-Type':'application/x-ndjson','Cache-Control':'no-store'}});
}}}});