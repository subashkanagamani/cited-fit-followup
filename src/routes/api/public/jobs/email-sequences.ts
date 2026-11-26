import { createFileRoute } from '@tanstack/react-router';
import { authenticateCronRequest } from '@/integrations/supabase/cron-auth';

export const Route = createFileRoute('/api/public/jobs/email-sequences')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const failure = await authenticateCronRequest(request);
        if (failure) return failure;
        const { runDueEmailSequences } = await import('@/lib/mailboxes.server');
        return Response.json(await runDueEmailSequences(5));
      },
    },
  },
});
