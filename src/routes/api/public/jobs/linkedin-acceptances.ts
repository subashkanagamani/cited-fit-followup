import { createFileRoute } from '@tanstack/react-router';
import { authenticateCronRequest } from '@/integrations/supabase/cron-auth';

export const Route = createFileRoute('/api/public/jobs/linkedin-acceptances')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const failure = await authenticateCronRequest(request);
        if (failure) return failure;
        const { syncLinkedinAcceptances } = await import('@/lib/unipile.server');
        const { trackJob } = await import('@/lib/job-health.server');
        return Response.json({ synced: await trackJob('linkedin-acceptances', () => syncLinkedinAcceptances()) });
      },
    },
  },
});
