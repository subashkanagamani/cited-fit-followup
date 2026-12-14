import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { supabase } from '@/integrations/supabase/client';
import { LIMIT_LABEL, type LimitKey } from '@/lib/plan-catalog';

type Row = { kind: string; used: number; max_allowed: number | null };
const ORDER = ['linkedin_seats', 'email_seats', 'campaigns', 'imports', 'team_members', 'sending_domains'];

/** What the workspace uses against each enforced plan limit. */
export function PlanUsage({ workspaceId, trialEndsAt }: { workspaceId: string; trialEndsAt?: string | null }) {
  const { data, isPending } = useQuery({
    queryKey: ['plan-usage', workspaceId],
    queryFn: async () => {
      const rpc = supabase.rpc.bind(supabase) as unknown as (f: string, a: Record<string, unknown>) => PromiseLike<{ data: Row[] | null; error: { message: string } | null }>;
      const { data, error } = await rpc('workspace_limit_usage', { _ws: workspaceId });
      if (error) throw new Error(error.message);
      return (data ?? []).sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
    },
  });
  const trialDays = trialEndsAt ? Math.ceil((new Date(trialEndsAt).getTime() - Date.now()) / 86400000) : null;
  return (
    <section className="rounded-xl border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Usage against your plan</h3>
        {trialDays !== null && trialDays > 0 && <span className="rounded-full bg-accent px-3 py-1 text-xs font-medium text-primary">Free trial · {trialDays} day{trialDays === 1 ? '' : 's'} left</span>}
      </div>
      {isPending ? <p className="mt-3 text-sm text-muted-foreground">Loading usage…</p> : !data?.length ? <p className="mt-3 text-sm text-muted-foreground">Usage isn't available right now.</p> : (
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.map(r => {
            const unlimited = r.max_allowed === null || r.max_allowed >= 1_000_000_000;
            const pct = unlimited ? 0 : Math.min(100, Math.round((r.used / Math.max(1, r.max_allowed!)) * 100));
            const tone = pct >= 100 ? 'bg-destructive' : pct >= 80 ? 'bg-warning' : 'bg-primary';
            return (
              <div key={r.kind}>
                <div className="flex justify-between text-sm"><span>{LIMIT_LABEL[r.kind as LimitKey] ?? r.kind.replace(/_/g, ' ')}{r.kind === 'imports' ? ' (this month)' : ''}</span><span className="tabular-nums text-muted-foreground">{r.used.toLocaleString('en-IN')} / {unlimited ? 'Unlimited' : r.max_allowed!.toLocaleString('en-IN')}</span></div>
                <div className="mt-1.5 h-2 rounded-full bg-muted"><div className={`h-2 rounded-full ${unlimited ? 'bg-primary/30' : tone}`} style={{ width: unlimited ? '100%' : `${pct}%` }} /></div>
                {pct >= 100 && <p className="mt-1 text-xs text-destructive">Limit reached. <Link to="/contact" className="underline">Upgrade</Link> to add more.</p>}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
