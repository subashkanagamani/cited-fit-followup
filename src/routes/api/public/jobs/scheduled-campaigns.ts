import { createFileRoute } from '@tanstack/react-router';
import { authenticateCronRequest } from '@/integrations/supabase/cron-auth';

// Called by the scheduler every few minutes; sends email campaigns and WhatsApp broadcasts whose send time has passed.
export const Route = createFileRoute('/api/public/jobs/scheduled-campaigns')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const failure = await authenticateCronRequest(request);
        if (failure) return failure;
        const { runScheduledCampaigns } = await import('@/lib/scheduled-campaigns.server');
        return Response.json(await runScheduledCampaigns(3));
      },
    },
  },
});
