import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { DAY, dayKey, projectRunOut } from '@/lib/lead-runway';

/*
 * "Leads left" per LinkedIn account: how many leads are still waiting for their connection request, and the day the
 * queue is expected to run out at the account's real limits, so the team can refill campaigns in time.
 * The projection walks forward day by day with the same rules the sender enforces (daily limit, rolling 7-day
 * weekly limit, half on Saturday/Sunday, warm-up, invitation pauses).
 */
type Ctx = { supabase: { rpc: (n: string, a?: Record<string, unknown>) => PromiseLike<{ data: unknown }> } };
type Loose = { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

async function admin(): Promise<Loose> {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  return supabaseAdmin as unknown as Loose;
}

async function pages<T>(q: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < 200000; from += 1000) {
    const { data, error } = await q(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  return out;
}

export const linkedinLeadRunway = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: ws } = await (context as Ctx).supabase.rpc('current_workspace_id');
  if (!ws) return [];
  const db = await admin();
  const { data: accounts } = await db.from('unipile_accounts').select('id,name,status,paused,daily_invites,weekly_invites,ramp_days,ramp_started_at,invites_paused_until').eq('workspace_id', ws);
  if (!accounts?.length) return [];
  const { data: camps } = await db.from('linkedin_campaigns').select('id,name,status').eq('workspace_id', ws);
  const campById = new Map(((camps ?? []) as { id: string; name: string; status: string }[]).map(c => [c.id, c]));
  const tasks = await pages<{ campaign_id: string; sender_account_id: string | null; status: string }>((a, b) =>
    db.from('linkedin_tasks').select('campaign_id,sender_account_id,status').eq('workspace_id', ws).eq('action', 'send_invitation').in('status', ['pending', 'paused', 'done']).range(a, b));
  const since = new Date(Date.now() - 8 * DAY).toISOString();
  const events = await pages<{ account_id: string; created_at: string }>((a, b) =>
    db.from('outreach_action_events').select('account_id,created_at').eq('workspace_id', ws).eq('kind', 'invite').in('status', ['sent', 'reserved', 'uncertain']).gte('created_at', since).range(a, b));

  return (accounts as { id: string; name: string | null; status: string; paused: boolean; daily_invites: number; weekly_invites: number | null; ramp_days: number | null; ramp_started_at: string | null; invites_paused_until: string | null }[]).map(acc => {
    const byCampaign = new Map<string, { waiting: number; invited: number }>();
    for (const t of tasks) {
      if (t.sender_account_id !== acc.id) continue;
      const row = byCampaign.get(t.campaign_id) ?? { waiting: 0, invited: 0 };
      if (t.status === 'done') row.invited++; else row.waiting++;
      byCampaign.set(t.campaign_id, row);
    }
    const campaigns = [...byCampaign.entries()].map(([id, r]) => {
      const c = campById.get(id);
      // Only running campaigns send; paused or draft ones are shown but not counted towards the run-out date.
      return { id, name: c?.name ?? 'Campaign', running: c?.status === 'sent', waiting: r.waiting, invited: r.invited };
    }).filter(c => c.waiting > 0 || c.running).sort((x, y) => Number(y.running) - Number(x.running) || y.waiting - x.waiting);
    const sentByDay = new Map<string, number>();
    let sent7 = 0;
    for (const e of events) {
      if (e.account_id !== acc.id) continue;
      const t = Date.parse(e.created_at);
      sentByDay.set(dayKey(t), (sentByDay.get(dayKey(t)) ?? 0) + 1);
      if (t >= Date.now() - 7 * DAY) sent7++;
    }
    const waiting = campaigns.filter(c => c.running).reduce((s, c) => s + c.waiting, 0);
    const onHold = campaigns.filter(c => !c.running).reduce((s, c) => s + c.waiting, 0);
    const projection = acc.paused || acc.status !== 'ok' ? null : projectRunOut(waiting, acc, sentByDay);
    // Requests the account can send in a normal week (5 weekdays + 2 half days), capped by the weekly limit.
    const perWeek = Math.min(acc.weekly_invites ?? Infinity, acc.daily_invites * 5 + Math.floor(acc.daily_invites / 2) * 2);
    return { id: acc.id, name: acc.name, waiting, onHold, sent7, perWeek, runOut: projection, blocked: acc.paused ? 'Account paused' : acc.status !== 'ok' ? 'Account needs reconnecting' : null, campaigns };
  });
});
