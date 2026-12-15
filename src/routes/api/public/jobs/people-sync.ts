import { createFileRoute } from '@tanstack/react-router';
import { authenticateCronRequest } from '@/integrations/supabase/cron-auth';

// Every minute: re-queues Google Sheet sources older than a day and imports the next chunks of queued sheets.
export const Route = createFileRoute('/api/public/jobs/people-sync')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const failure = await authenticateCronRequest(request);
        if (failure) return failure;
        const { runPeopleSync } = await import('@/lib/people-db.server');
        return Response.json(await runPeopleSync());
      },
    },
  },
});
