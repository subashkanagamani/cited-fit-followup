import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/hooks/linkedin-runner")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const cronFailure = await (await import("@/integrations/supabase/cron-auth")).authenticateCronRequest(request);
        const token = /^Bearer (\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
        if (cronFailure && !token) return new Response("Unauthorized", { status: 401 });
        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        // Token lives in a server-only table that the scheduler reads directly.
        const { data } = await db.from("integrations").select("config").eq("provider", "runner").eq("workspace_id", "11111111-1111-4111-8111-111111111111").maybeSingle();
        const expected = (data?.config as Record<string, string> | undefined)?.["token"];
        if (cronFailure && (!expected || expected !== token)) return new Response("Unauthorized", { status: 401 });
        const u = await import("@/lib/unipile.server");
        // Every LinkedIn account that is due gets one action per run (each account keeps its own spacing),
        // up to 25 accounts per minute. Acceptance sync and email sequences run on their own schedules.
        const { trackJob, checkStaleJobs } = await import("@/lib/job-health.server");
        // Recorded in job_health: repeated failures or a stopped runner alert platform admins (see job-health.server.ts).
        const result = await trackJob("linkedin-runner", () => u.runDueLinkedinTasks(25));
        await checkStaleJobs().catch((e) => console.error("Stale job check failed", e instanceof Error ? e.message : e));
        return Response.json(result);
      },
    },
  },
});
