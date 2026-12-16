import { createFileRoute } from '@tanstack/react-router';
import { authenticateCronRequest } from '@/integrations/supabase/cron-auth';

export const Route = createFileRoute('/api/public/jobs/email-sequences')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const failure = await authenticateCronRequest(request);
        if (failure) return failure;
        const { runDueEmailSequences } = await import('@/lib/mailboxes.server');
        const { trackJob, trackJobSoft } = await import('@/lib/job-health.server');
        const sequences = await trackJob('email-sequences', () => runDueEmailSequences(5));
        // Scheduled email campaigns and WhatsApp broadcasts ride on this existing schedule, a few
        // small batches per run, so they go out without a separate scheduler entry.
        const { runScheduledCampaigns } = await import('@/lib/scheduled-campaigns.server');
        const scheduled = await trackJobSoft('scheduled-campaigns', () => runScheduledCampaigns(1, 3));
        // Email and WhatsApp steps of outreach sequences (sent through Resend / WhatsApp, not a LinkedIn account).
        const { runDueChannelSteps } = await import('@/lib/channel-steps.server');
        const channelSteps = await trackJobSoft('channel-steps', () => runDueChannelSteps(10));
        // AI campaign research: one lead per minute here (about 60 an hour) on top of the hourly research job, so a
        // campaign's drafts are ready in minutes. The database work lock keeps overlapping runs from doubling up.
        const { runLeadResearch } = await import('@/lib/lead-research.server');
        const research = await trackJobSoft('lead-research', () => runLeadResearch(undefined, 1));
        return Response.json({ ...sequences, scheduled, channelSteps, research });
      },
    },
  },
});
