import { createFileRoute } from '@tanstack/react-router';

// For an external uptime monitor (UptimeRobot, Better Stack...): 200 when every scheduled job is running normally,
// 503 when one is failing repeatedly or has stopped. Names and timestamps only — never error text.
export const Route = createFileRoute('/api/public/status')({
  server: {
    handlers: {
      GET: async () => {
        const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
        const { staleAfterMinutes, JOB_EVERY } = await import('@/lib/job-health.server');
        const { data, error } = await db.from('job_health').select('name,last_ok_at,consecutive_failures,expected_every_minutes');
        if (error) return Response.json({ ok: false, reason: 'database' }, { status: 503, headers: { 'cache-control': 'no-store' } });
        const jobs = (data ?? []).map(j => {
          const limit = staleAfterMinutes(j.expected_every_minutes || JOB_EVERY[j.name] || 1) * 60_000;
          const fresh = !!j.last_ok_at && Date.now() - Date.parse(j.last_ok_at) < limit;
          return { name: j.name, ok: fresh && j.consecutive_failures < 3, last_ok_at: j.last_ok_at };
        });
        const ok = jobs.every(j => j.ok);
        return Response.json({ ok, checked_at: new Date().toISOString(), jobs }, { status: ok ? 200 : 503, headers: { 'cache-control': 'no-store' } });
      },
    },
  },
});
