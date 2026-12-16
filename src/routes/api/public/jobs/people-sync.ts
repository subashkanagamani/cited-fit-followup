import { createFileRoute } from '@tanstack/react-router';
import { authenticateCronRequest } from '@/integrations/supabase/cron-auth';

// Every minute: imports the next chunks of queued Google Sheets, then LinkedIn connection lists (both re-sync daily),
// then website-chat knowledge (website crawls, weekly re-sync).
export const Route = createFileRoute('/api/public/jobs/people-sync')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const failure = await authenticateCronRequest(request);
        if (failure) return failure;
        const { runPeopleSync, runConnectionSync } = await import('@/lib/people-db.server');
        const { trackJobSoft, checkStaleJobs } = await import('@/lib/job-health.server');
        const sheets = await trackJobSoft('people-sync', () => runPeopleSync());
        const connections = await trackJobSoft('connection-sync', () => runConnectionSync());
        const { runChatSync } = await import('@/lib/chat-bot.server');
        const chat = await trackJobSoft('chat-sync', () => runChatSync());
        // Second watchdog, on a different schedule than the LinkedIn runner, so a stopped runner is still reported.
        const stale = await checkStaleJobs().catch(e => ({ error: (e as Error).message }));
        return Response.json({ sheets, connections, chat, stale });
      },
    },
  },
});
