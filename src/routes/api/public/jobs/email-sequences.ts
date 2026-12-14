import { createFileRoute } from '@tanstack/react-router';
import { authenticateCronRequest } from '@/integrations/supabase/cron-auth';

export const Route = createFileRoute('/api/public/jobs/email-sequences')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const failure = await authenticateCronRequest(request);
        if (failure) return failure;
        const { runDueEmailSequences } = await import('@/lib/mailboxes.server');
        const sequences = await runDueEmailSequences(5);
        // Scheduled email campaigns and WhatsApp broadcasts ride on this existing schedule, a few
        // small batches per run, so they go out without a separate scheduler entry.
        let scheduled: unknown = null;
        try { const { runScheduledCampaigns } = await import('@/lib/scheduled-campaigns.server'); scheduled = await runScheduledCampaigns(1, 3); }
        catch (e) { scheduled = { error: (e as Error).message.slice(0, 300) }; }
        // Email and WhatsApp steps of outreach sequences (sent through Resend / WhatsApp, not a LinkedIn account).
        let channelSteps: unknown = null;
        try { const { runDueChannelSteps } = await import('@/lib/channel-steps.server'); channelSteps = await runDueChannelSteps(10); }
        catch (e) { channelSteps = { error: (e as Error).message.slice(0, 300) }; }
        // AI campaign research: one lead per minute here (about 60 an hour) on top of the hourly research job, so a
        // campaign's drafts are ready in minutes. The database work lock keeps overlapping runs from doubling up.
        let research: unknown = null;
        try { const { runLeadResearch } = await import('@/lib/lead-research.server'); research = await runLeadResearch(undefined, 1); }
        catch (e) { research = { error: (e as Error).message.slice(0, 300) }; }
        return Response.json({ ...sequences, scheduled, channelSteps, research });
      },
    },
  },
});
