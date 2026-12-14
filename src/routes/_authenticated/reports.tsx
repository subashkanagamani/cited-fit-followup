import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { ArrowLeft, ArrowRight, Info } from 'lucide-react';
import { ReportTemplate, TemplateGallery, templateOf } from '@/components/reports/ReportTemplates';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PageHeader } from '@/components/crm/PageHeader';
import { AccountStatistics, CustomReports } from '@/components/lazy';
import { listAgencyData } from '@/lib/agency.functions';
import { outreachRates, periodLabel, rate, useOutreachTotals } from '@/lib/outreach-metrics';
import { useOutreachBoard } from '@/lib/outreach-board';
import { download, toCsv } from '@/lib/csv';
import { pageHead } from '@/lib/page-head';

const TABS = ['overview', 'campaigns', 'activity', 'experiments', 'custom'] as const;
const RANGES = ['7', '30', '90', 'all'] as const;
export const Route = createFileRoute('/_authenticated/reports')({
  // Addresses turn "90" into a number when read back, and old or hand-edited links can carry anything: read loosely, never crash.
  validateSearch: z.object({ tab: z.enum(TABS).optional().catch(undefined), range: z.preprocess(v => (typeof v === 'number' ? String(v) : v), z.enum(RANGES)).optional().catch(undefined), template: z.string().max(40).optional().catch(undefined) }),
  head: () => pageHead('Reports', 'Outreach results over time and by campaign.'),
  component: ReportsPage,
});

const LABEL: Record<(typeof TABS)[number], string> = { overview: 'Overview', campaigns: 'Campaigns', activity: 'Activity by day', experiments: 'Experiments', custom: 'Templates' };

function ReportsPage() {
  const { tab = 'overview', range = '30', template } = Route.useSearch();
  const chosen = templateOf(template);
  const navigate = Route.useNavigate();
  const days = range === 'all' ? null : Number(range);
  const { data: totals, isPending } = useOutreachTotals(days);
  const { data: board } = useOutreachBoard();
  const { data: agency } = useQuery({ queryKey: ['agency-data'], queryFn: () => listAgencyData(), staleTime: 300000 });
  const t = totals ?? { contacted: 0, requests: 0, accepted: 0, replied: 0, meetings: 0, interested: 0 };
  const rates = outreachRates(t);
  const since = days ? new Date(Date.now() - days * 86400000).toISOString() : '';
  const reached = new Set((board?.events ?? []).filter(e => e.contact_id && e.created_at >= since).map(e => e.contact_id));
  const inPeriod = (at: string | null) => !!at && at >= since;
  const rows = (board?.campaigns ?? []).map(c => { const es = (board?.enrollments ?? []).filter(e => e.campaign_id === c.id); return { id: c.id, name: c.name, contacted: es.filter(e => reached.has(e.contact_id)).length, accepted: es.filter(e => inPeriod(e.connected_at)).length, replied: es.filter(e => inPeriod(e.replied_at)).length, meetings: es.filter(e => e.outcome === 'booked').length }; }).filter(r => r.contacted || r.accepted || r.replied).sort((a, b) => b.contacted - a.contacted);
  const funnel = [
    { label: 'Contacted', value: t.contacted }, { label: 'Accepted', value: t.accepted }, { label: 'Replied', value: t.replied },
    { label: 'Interested', value: t.interested ?? 0 }, { label: 'Meeting booked', value: t.meetings },
  ];
  const drops = funnel.slice(1).map((f, i) => ({ from: funnel[i]?.label ?? '', to: f.label, lost: (funnel[i]?.value ?? 0) - f.value }));
  const worst = drops.reduce((a, b) => (b.lost > a.lost ? b : a), { from: '', to: '', lost: 0 });
  const noOutcome = Math.max(0, t.replied - (t.interested ?? 0));
  const insight = !t.contacted ? 'Nothing was sent in this period. Start or resume a campaign and the funnel fills in.' : worst.from === 'Replied' && noOutcome ? `Biggest drop: Replied → Interested. ${noOutcome} ${noOutcome === 1 ? 'reply has' : 'replies have'} no outcome yet. Mark them in the Inbox so this funnel can show what converts.` : `Biggest drop: ${worst.from} → ${worst.to} (${worst.lost} prospects).`;
  const variants = ['A', 'B'].map(v => { const es = (board?.enrollments ?? []).filter(e => e.variant === v); return { v, n: es.length, replied: es.filter(e => e.replied_at).length }; });
  const card = (label: string, value: string, note: string) => <div className="surface p-6"><p className="text-sm text-muted-foreground">{label}</p><p className="mt-2 text-3xl font-bold tabular-nums">{isPending ? '—' : value}</p><p className="mt-2 text-sm text-muted-foreground">{note}</p></div>;
  const table = (list: typeof rows) => (
    <table className="w-full min-w-[640px] text-left"><thead><tr><th className="px-6">Campaign</th><th className="px-3 text-right">Contacted</th><th className="px-3 text-right">Accepted</th><th className="px-3 text-right">Replied</th><th className="px-6 text-right">Meetings</th></tr></thead>
      <tbody>{list.map(r => <tr key={r.id} className="border-t"><td className="px-6 text-[15px] font-semibold"><Link to="/campaign-details/$campaignId" params={{ campaignId: r.id }} className="hover:underline">{r.name}</Link></td><td className="px-3 text-right tabular-nums">{r.contacted}</td><td className="px-3 text-right tabular-nums">{rate(r.accepted, r.contacted)} · {r.accepted}</td><td className="px-3 text-right tabular-nums">{rate(r.replied, r.contacted)} · {r.replied}</td><td className="px-6 text-right tabular-nums">{r.meetings}</td></tr>)}
        {!list.length && <tr><td colSpan={5} className="px-6 py-12 text-center text-sm text-muted-foreground">No campaign sent anything in this period. Choose a longer period or start a campaign.</td></tr>}</tbody></table>
  );

  return (
    <div className="space-y-5">
      <PageHeader title="Reports" subtitle="All numbers use the same rules as Home and Campaigns" tabs={<nav aria-label="Report views" className="page-tabs">
        {TABS.map(v => <Link key={v} from={Route.fullPath} to="/reports" search={p => ({ ...p, tab: v, template: undefined })} aria-current={tab === v ? 'page' : undefined}>{LABEL[v]}{v === 'campaigns' && <span className="page-tab-count">{rows.length}</span>}</Link>)}
        {!!agency?.agencies.length && <Link to="/agency-reports">Clients</Link>}
      </nav>}>
        {(tab === 'custom' ? !!chosen?.usesPeriod : tab !== 'activity') && <Select value={range} onValueChange={v => navigate({ search: p => ({ ...p, range: v as (typeof RANGES)[number] }) })}><SelectTrigger className="h-10 w-40 bg-card" aria-label="Period"><SelectValue /></SelectTrigger><SelectContent align="end">{RANGES.map(r => <SelectItem key={r} value={r}>{periodLabel(r === 'all' ? null : Number(r))}</SelectItem>)}</SelectContent></Select>}
        {(tab === 'overview' || tab === 'campaigns') && <Button variant="outline" className="h-10" onClick={() => download('campaign-results.csv', toCsv(rows, ['name', 'contacted', 'accepted', 'replied', 'meetings']))}>Export</Button>}
      </PageHeader>

      {tab === 'overview' && <>
        <div className="grid gap-6 xl:grid-cols-[minmax(0,2.3fr)_minmax(0,1fr)]">
          <section className="surface p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-lg font-semibold">Outreach funnel</h2><span className="text-sm text-muted-foreground">Rates are out of prospects contacted</span></div>
            <ul className="mt-5 space-y-4">{funnel.map((f, i) => { const lost = i ? (funnel[i - 1]?.value ?? 0) - f.value : 0; return (
              <li key={f.label} className="grid grid-cols-[110px_minmax(0,1fr)_44px_52px] items-center gap-3 sm:grid-cols-[150px_minmax(0,1fr)_48px_56px]">
                <span><span className="block text-[15px] font-semibold">{f.label}</span><span className="block text-sm text-muted-foreground">{i ? rate(f.value, t.contacted) : '100%'}</span></span>
                <span className="h-10 overflow-hidden rounded-lg bg-accent"><span className="block h-full rounded-lg bg-primary" style={{ width: `${t.contacted ? Math.max(f.value ? 1.5 : 0.6, (100 * f.value) / t.contacted) : 0.6}%`, opacity: 1 - i * 0.17 }} /></span>
                <span className="text-lg font-bold tabular-nums">{isPending ? '—' : f.value}</span>
                <span>{lost > 0 && <span className="rounded-full bg-coral-soft px-2 py-0.5 text-xs font-semibold tabular-nums text-destructive">−{lost}</span>}</span>
              </li>
            ); })}</ul>
            <p className="mt-5 flex gap-3 rounded-xl bg-muted/70 p-4 text-sm"><Info className="mt-0.5 size-4 shrink-0 text-primary" />{insight}</p>
          </section>
          <div className="grid gap-6 sm:grid-cols-3 xl:grid-cols-1">
            {card('Acceptance rate', `${rates.acceptance.toFixed(1)}%`, `${t.accepted} of ${t.contacted} contacted`)}
            {card('Reply rate', `${rates.reply.toFixed(1)}%`, `${t.replied} of ${t.contacted} contacted`)}
            {card('Pending invitations', String(board?.pendingInvites ?? 0), 'Sent but not yet accepted, right now')}
          </div>
        </div>
        <section className="surface overflow-x-auto"><div className="flex items-center justify-between gap-3 px-6 py-5"><h2 className="text-lg font-semibold">By campaign</h2><Link from={Route.fullPath} to="/reports" search={p => ({ ...p, tab: 'campaigns' as const })} className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">View all in Campaigns tab<ArrowRight className="size-4" /></Link></div>{table(rows.slice(0, 5))}</section>
      </>}
      {tab === 'campaigns' && <section className="surface overflow-x-auto">{table(rows)}</section>}
      {tab === 'activity' && <AccountStatistics />}
      {tab === 'experiments' && <section className="surface p-6"><h2 className="text-lg font-semibold">Message experiments</h2><p className="mt-1 text-sm text-muted-foreground">When a campaign tests two versions of a message, each prospect gets version A or B. Compare how many replied.</p><div className="mt-5 grid gap-4 sm:grid-cols-2">{variants.map(x => <div key={x.v} className="rounded-xl border p-5"><Badge variant="secondary">Version {x.v}</Badge><p className="mt-3 text-2xl font-bold tabular-nums">{rate(x.replied, x.n)}</p><p className="mt-1 text-sm text-muted-foreground">{x.replied} of {x.n} prospects replied</p></div>)}</div></section>}
      {tab === 'custom' && (template === 'custom'
        ? <div className="space-y-4"><Link from={Route.fullPath} to="/reports" search={p => ({ ...p, template: undefined })} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />All report templates</Link><h2 className="text-2xl font-semibold">Build your own</h2><CustomReports /></div>
        : chosen ? <ReportTemplate template={chosen} periodDays={days} /> : <TemplateGallery />)}
    </div>
  );
}
