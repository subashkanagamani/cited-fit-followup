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
        const result = await u.runDueLinkedinTasks(1);
        // Every 10 minutes, double-check acceptances in case a notification was missed.
        const accepted = new Date().getUTCMinutes() % 10 === 0 ? await u.syncLinkedinAcceptances().catch(() => 0) : 0;
        const email = await (await import("@/lib/mailboxes.server")).runDueEmailSequences(5).catch((e) => ({ error: String(e) }));
        return Response.json({ ...result, accepted, email });
      },
    },
  },
});
