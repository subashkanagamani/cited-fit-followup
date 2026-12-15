import { createFileRoute } from '@tanstack/react-router';
import { authenticateCronRequest } from '@/integrations/supabase/cron-auth';

// Every minute: imports the next chunks of queued Google Sheets, then LinkedIn connection lists (both re-sync daily).
export const Route = createFileRoute('/api/public/jobs/people-sync')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const failure = await authenticateCronRequest(request);
        if (failure) return failure;
        const { runPeopleSync, runConnectionSync } = await import('@/lib/people-db.server');
        const sheets = await runPeopleSync();
        const connections = await runConnectionSync().catch(e => ({ error: (e as Error).message }));
        return Response.json({ sheets, connections });
      },
    },
  },
});
