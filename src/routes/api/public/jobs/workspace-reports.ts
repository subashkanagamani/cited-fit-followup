import {createFileRoute} from '@tanstack/react-router';
import {authenticateCronRequest} from '@/integrations/supabase/cron-auth';
export const Route=createFileRoute('/api/public/jobs/workspace-reports')({server:{handlers:{POST:async({request})=>{
  const failure=await authenticateCronRequest(request);if(failure)return failure;
  const {runWorkspaceReports}=await import('@/lib/report-delivery.server');
  const {trackJob}=await import('@/lib/job-health.server');
  return Response.json(await trackJob('workspace-reports',()=>runWorkspaceReports()));
}}}});