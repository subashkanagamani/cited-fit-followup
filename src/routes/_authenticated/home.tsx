import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from '@tanstack/react-start';
import { format } from "date-fns";
import { AlertTriangle, ArrowRight, ArrowUpRight, CalendarDays, CheckCircle2, Inbox, ListChecks, Plus, Send, Upload, Workflow, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CampaignWizard } from "@/components/crm/LinkedinCampaigns";
import { supabase } from "@/integrations/supabase/client";
import { fullName, useRows } from "@/lib/crm-data";
import { useWorkspace } from '@/lib/workspace';
import { useSession } from '@/hooks/useAuth';
import { listUnipileAccounts } from '@/lib/integrations.functions';
import { listMailboxes } from '@/lib/mailboxes.functions';
import { listWorkspaceNotifications } from '@/lib/agency-rollout.functions';
import { weeklyRecommendations } from '@/lib/agency-recommendations.functions';
import { outreachRates, periodLabel, rate, useOutreachTotals } from '@/lib/outreach-metrics';
import { useOutreachBoard } from '@/lib/outreach-board';
import { useNeedsReply } from '@/lib/inbox-queries';
import { activityText, groupAlerts } from '@/lib/ux-rules';
import { ago, shortWhen } from '@/lib/dates';
import { all } from '@/lib/outreach-board';
import { countResetsAt, dailyCap } from '@/lib/sending-limits';
import { useDueCounts } from '@/lib/task-due';
import { pageHead } from '@/lib/page-head';

export const Route = createFileRoute("/_authenticated/home")({
  head: () => pageHead('Home', 'What needs you today and whether your outreach is working.'),
  component: HomePage,
});

type Attention = { key: string; icon: LucideIcon; tone: 'violet' | 'blue' | 'amber' | 'red'; text: string; hint: string; action: string; link: React.ReactNode };
const TONE = { violet: 'bg-accent text-primary', blue: 'bg-[color-mix(in_oklab,var(--chart-1)_14%,white)] text-primary', amber: 'bg-warning-soft text-highlight-foreground', red: 'bg-coral-soft text-destructive' } as const;
const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const go = "inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-primary hover:underline";

function HomePage() {
  const [creating, setCreating] = useState(false);
  const [days, setDays] = useState(30);
  const { user } = useSession();
  const { data: workspace } = useWorkspace();
  const listAccounts = useServerFn(listUnipileAccounts);
  const mailboxesFn = useServerFn(listMailboxes);
  const notices = useServerFn(listWorkspaceNotifications);
  const review = useServerFn(weeklyRecommendations);
  const { data: accounts = [] } = useQuery({ queryKey: ['unipile-accounts'], queryFn: () => listAccounts() });
  const { data: mailboxes = [] } = useQuery({ queryKey: ['mailboxes'], queryFn: () => mailboxesFn() });
  const { data: alerts } = useQuery({ queryKey: ['workspace-notifications'], queryFn: () => notices(), enabled: !!workspace?.onboarding_completed });
  const { data: weekly } = useQuery({ queryKey: ['weekly-recommendations'], queryFn: () => review(), enabled: !!workspace?.onboarding_completed });
  const { data: contacts = [] } = useRows("contacts");
  const { data: activities = [] } = useRows("activities");
  const { data: lists = [] } = useRows("contact_lists");
  const { data: totals, isPending: totalsPending } = useOutreachTotals(days);
  const { data: board } = useOutreachBoard();
  const { data: waiting = [] } = useNeedsReply();
  const due = useDueCounts();
  const { data, error } = useQuery({
    queryKey: ["home-today"],
    queryFn: async () => {
      const end = new Date(); end.setHours(23, 59, 59, 999);
      const since = new Date(Date.now() - 13 * 86400000); since.setHours(0, 0, 0, 0);
      // A send is marked before it goes out; one still marked ten minutes later was cut off mid-way.
      const [queued, stuck, history] = await Promise.all([
        supabase.from("linkedin_tasks").select("id", { count: "exact", head: true }).eq("status", "pending").lte("due_at", end.toISOString()),
        supabase.from("linkedin_tasks").select("id", { count: "exact", head: true }).eq("status", "failed").like("error", "Dispatch reserved%").lt("done_at", new Date(Date.now() - 600000).toISOString()),
        all<{ created_at: string }>((a, b) => supabase.from('outreach_action_events').select('created_at').in('status', ['sent', 'uncertain']).gte('created_at', since.toISOString()).order('id').range(a, b)),
      ]);
      for (const result of [queued, stuck]) if (result.error) throw result.error;
      return { queued: queued.count ?? 0, stuck: stuck.count ?? 0, history };
    },
  });
  const campaigns = board?.campaigns ?? [];
  const live = campaigns.filter(c => c.status === "sent").map(c => ({ c, s: board?.byCampaign.get(c.id) })).sort((a, b) => (b.s?.lastAt ?? '').localeCompare(a.s?.lastAt ?? ''));
  const t = totals ?? { contacted: 0, requests: 0, accepted: 0, replied: 0, meetings: 0 };
  const rates = outreachRates(t);
  const enrolled = board?.enrollments.length ?? 0;
  const checklist = [
    { label: 'Connect a sending account', done: accounts.some(a => a.status === 'ok') || mailboxes.length > 0 },
    { label: 'Add prospects', done: contacts.length > 0 },
    { label: 'Create your first campaign', done: campaigns.length > 0 },
    { label: 'Launch the campaign', done: campaigns.some(c => c.status === 'sent') || (board?.contacted ?? 0) > 0 },
  ];
  const setupDone = !board || checklist.every(c => c.done);
  const blocked = groupAlerts((alerts?.events ?? []).filter(e => e.kind === 'blocked_campaign' && Date.parse(e.created_at) >= Date.now() - 86400000));
  const oldest = waiting.length ? waiting.reduce((a, b) => (a.at < b.at ? a : b)) : null;
  const m = weekly?.metrics;
  const attention: Attention[] = [
    ...(waiting.length ? [{ key: 'replies', icon: Inbox, tone: 'violet' as const, text: `${plural(waiting.length, 'prospect', 'prospects')} replied and ${waiting.length === 1 ? 'is' : 'are'} waiting for you`, hint: oldest ? `Oldest unanswered: ${oldest.name}, ${ago(oldest.at)}` : '', action: 'Open inbox', link: <Link to="/inbox" className={go}>Open inbox<ArrowRight className="size-4" /></Link> }] : []),
    ...(due.own ? [{ key: 'tasks', icon: ListChecks, tone: 'violet' as const, text: `${plural(due.own, 'task is', 'tasks are')} due today or overdue`, hint: 'Calls, follow-ups and manual steps', action: 'Open tasks', link: <Link to="/tasks" className={go}>Open tasks<ArrowRight className="size-4" /></Link> }] : []),
    ...(m?.readyImports ? [{ key: 'imports', icon: Upload, tone: 'blue' as const, text: `${plural(m.readyImports, 'upload is', 'uploads are')} waiting for approval`, hint: 'Check the rows before they join your prospects', action: 'Review', link: <Link to="/imports" className={go}>Review<ArrowRight className="size-4" /></Link> }] : []),
    ...(m?.pendingReviews ? [{ key: 'reviews', icon: Send, tone: 'blue' as const, text: `${plural(m.pendingReviews, 'campaign is', 'campaigns are')} waiting for approval`, hint: 'Nothing is sent until you approve the messages', action: 'Review', link: <Link to="/campaign-review" className={go}>Review<ArrowRight className="size-4" /></Link> }] : []),
    ...(m?.reconnect ? [{ key: 'mailboxes', icon: AlertTriangle, tone: 'red' as const, text: `${plural(m.reconnect, 'mailbox needs', 'mailboxes need')} reconnecting`, hint: 'Email steps are paused until it is reconnected', action: 'Fix', link: <Link to="/email-accounts" className={go}>Fix<ArrowRight className="size-4" /></Link> }] : []),
    ...accounts.filter(a => a.status !== 'ok').map(a => ({ key: `account-${a.id}`, icon: AlertTriangle, tone: 'red' as const, text: `LinkedIn account ${a.name || ''} needs reconnecting`.replace('  ', ' '), hint: 'Its campaigns are paused until it is reconnected', action: 'Fix', link: <Link to="/linkedin" className={go}>Fix<ArrowRight className="size-4" /></Link> })),
    ...(data?.stuck ? [{ key: 'stuck', icon: AlertTriangle, tone: 'amber' as const, text: `${plural(data.stuck, 'send was', 'sends were')} interrupted before LinkedIn confirmed`, hint: 'Check on LinkedIn that it reached the prospect before retrying', action: 'See sends', link: <Link to="/linkedin" search={{ tab: 'tasks' }} className={go}>See sends<ArrowRight className="size-4" /></Link> }] : []),
    ...blocked.map(g => { const outage = /unavailable/i.test(g.message); const [head, tail] = g.message.split(' — '); return { key: g.key, icon: AlertTriangle, tone: outage ? 'red' as const : 'amber' as const, text: `${plural(g.count, 'send was', 'sends were')} held today: ${(head ?? g.message).replace(/^A send was /, '').replace(/^Sending /, 'sending ')}`, hint: tail ? tail.charAt(0).toUpperCase() + tail.slice(1) : 'Open the queue to see which prospects are affected', action: 'See sends', link: <Link to="/linkedin" search={{ tab: 'tasks' }} className={go}>See sends<ArrowRight className="size-4" /></Link> }; }),
  ];
  const chart = Array.from({ length: 14 }, (_, i) => { const d = new Date(Date.now() - (13 - i) * 86400000); const key = format(d, 'yyyy-MM-dd'); return { day: format(d, 'd'), count: data?.history.filter(e => format(new Date(e.created_at), 'yyyy-MM-dd') === key).length ?? 0 }; });
  const peak = Math.max(1, ...chart.map(c => c.count));
  const steps = chart.reduce((n, c) => n + c.count, 0);
  const names = new Map(contacts.map(c => [c.id, fullName(c)]));
  const feed = activities.map(a => ({ id: a.id, at: a.created_at, text: activityText(a.kind, a.summary ?? '', names.get(a.entity_id)) })).filter(a => a.text).slice(0, 6);
  const first = String(user?.user_metadata?.['full_name'] || '').split(' ')[0];
  const kpis = [
    { label: 'Prospects contacted', value: String(t.contacted), change: board?.newThisWeek ? `+${board.newThisWeek} this week` : null, note: `of ${enrolled} in campaigns` },
    { label: 'Acceptance rate', value: `${rates.acceptance.toFixed(1)}%`, change: null, note: `${t.accepted} of ${t.contacted} contacted` },
    { label: 'Reply rate', value: `${rates.reply.toFixed(1)}%`, change: null, note: `${t.replied} of ${t.contacted} contacted` },
    { label: 'Meetings booked', value: String(t.meetings), change: null, note: t.meetings ? `${rate(t.meetings, t.contacted)} of contacted` : 'Mark replies as “Meeting booked”' },
  ];

  return (
    <div className="space-y-6">
      <header className="grid grid-cols-1 items-center gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0"><h1 className="text-[1.75rem] font-semibold leading-tight">{greeting()}{first ? `, ${first}` : ''}</h1><p className="mt-1 text-sm text-muted-foreground">{format(new Date(), 'EEEE, d MMM')} · {waiting.length ? `${plural(waiting.length, 'reply needs', 'replies need')} you today` : 'no replies waiting'}</p></div>
        <div className="flex items-center gap-2">
          <Select value={String(days)} onValueChange={v => setDays(Number(v))}><SelectTrigger className="h-10 w-36 bg-card" aria-label="Period"><SelectValue /></SelectTrigger><SelectContent>{[7, 30, 90].map(d => <SelectItem key={d} value={String(d)}>{periodLabel(d)}</SelectItem>)}</SelectContent></Select>
          <Button className="h-10" onClick={() => setCreating(true)}><Plus />New campaign</Button>
        </div>
      </header>
      {error && <p role="alert" className="text-sm text-destructive">Today’s numbers could not be loaded. {error.message}</p>}
      {!setupDone && <section aria-label="Setup guide" className="surface bg-accent p-5"><div className="flex items-center justify-between gap-3"><h2 className="text-sm font-semibold">Get your first campaign live</h2><span className="text-xs text-muted-foreground">{checklist.filter(c => c.done).length} of {checklist.length} done</span></div><ol className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">{checklist.map((c, i) => <li key={c.label} className="flex items-center gap-2 rounded-md border bg-card p-3 text-xs"><span className={`grid size-5 shrink-0 place-items-center rounded-full ${c.done ? 'bg-success-soft text-success' : 'bg-muted text-muted-foreground'}`}>{c.done ? <CheckCircle2 className="size-3" /> : i + 1}</span>{c.label}</li>)}</ol></section>}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,2.1fr)_minmax(0,1fr)]">
        <section aria-label="Needs attention" className="surface p-6">
          <h2 className="flex items-center gap-2 text-lg font-semibold">Needs attention{attention.length > 0 && <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-primary">{attention.length}</span>}</h2>
          {attention.length ? <ul className="mt-3 divide-y border-t">{attention.map(item => <li key={item.key} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4 py-4 sm:grid-cols-[auto_minmax(0,1fr)_auto]"><span className={`grid size-10 shrink-0 place-items-center rounded-lg ${TONE[item.tone]}`}><item.icon className="size-5" /></span><span className="min-w-0"><span className="block text-[15px] font-medium">{item.text}</span>{item.hint && <span className="block truncate text-sm text-muted-foreground">{item.hint}</span>}</span><span className="col-start-2 sm:col-start-3">{item.link}</span></li>)}</ul>
            : <p className="mt-4 flex items-center gap-2 text-sm text-muted-foreground"><CheckCircle2 className="size-4 text-success" />Nothing needs you right now. Replies, approvals and held sends will show up here.</p>}
        </section>
        <section aria-label="Today" className="surface p-6">
          <h2 className="text-lg font-semibold">Today</h2>
          <ul className="mt-4 space-y-3 text-sm">
            <li className="flex items-center gap-3"><Send className="size-[18px] text-muted-foreground" /><span className="text-base font-semibold tabular-nums">{data?.queued ?? '—'}</span><span className="text-muted-foreground">steps waiting to send</span></li>
            <li className="flex items-center gap-3"><ListChecks className="size-[18px] text-muted-foreground" /><span className="text-base font-semibold tabular-nums">{due.due}</span><Link to="/tasks" className="text-muted-foreground hover:underline">{due.due === 1 ? 'task' : 'tasks'} due</Link></li>
            <li className="flex items-center gap-3"><CalendarDays className="size-[18px] text-muted-foreground" /><span className="text-base font-semibold tabular-nums">{t.meetings}</span><span className="text-muted-foreground">meetings booked · {periodLabel(days).toLowerCase()}</span></li>
          </ul>
          {accounts.length > 0 && <div className="mt-5 border-t pt-4"><p className="text-sm font-medium text-muted-foreground">Connection requests sent today</p><ul className="mt-3 space-y-3">{accounts.map(a => { const sent = board?.sentToday.get(a.id)?.invite ?? 0; const cap = dailyCap(a.daily_invites, a); return <li key={a.id}><div className="flex items-center justify-between gap-3 text-sm"><span className="truncate font-medium">{a.name || 'LinkedIn account'}</span><span className="shrink-0 font-semibold tabular-nums">{sent} / {cap}</span></div><div className="mt-1.5 h-1.5 rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, (100 * sent) / cap)}%` }} /></div></li>; })}</ul><p className="mt-3 text-xs text-muted-foreground">{accounts.some(a => dailyCap(a.daily_invites, a) < a.daily_invites) ? 'Today’s limit is reduced: weekends are halved and new accounts warm up gradually. ' : ''}The daily count starts again at {countResetsAt()}.</p></div>}
        </section>
      </div>

      <section aria-label={`Results, ${periodLabel(days).toLowerCase()}`} className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {kpis.map(k => <Link key={k.label} to="/reports" className="surface min-w-0 p-5 transition-colors hover:border-primary/40"><p className="text-sm text-muted-foreground">{k.label}</p><p className="mt-2 flex flex-wrap items-center gap-2"><span className="text-3xl font-bold tabular-nums">{totalsPending ? '—' : k.value}</span>{k.change && <span className="inline-flex items-center gap-0.5 rounded-full bg-success-soft px-2 py-0.5 text-xs font-semibold text-success"><ArrowUpRight className="size-3" />{k.change}</span>}</p><p className="mt-2 truncate text-sm text-muted-foreground">{k.note}</p></Link>)}
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <section className="surface min-w-0 p-6">
          <div className="flex items-baseline justify-between gap-3"><h2 className="text-lg font-semibold">Steps sent per day</h2><span className="text-sm text-muted-foreground">Last 14 days · {steps} steps</span></div>
          {steps ? <div className="mt-6 flex h-56 items-end gap-2" role="img" aria-label={`Steps sent per day over the last 14 days, ${steps} in total`}>{chart.map((c, i) => <div key={i} className="flex h-full min-w-0 flex-1 flex-col justify-end gap-1.5 text-center"><span className="text-xs font-medium tabular-nums">{c.count || ''}</span><div className={`rounded-md ${i === chart.length - 1 ? 'bg-primary' : 'bg-[color-mix(in_oklab,var(--primary)_35%,white)]'}`} style={{ height: `${Math.max(3, (c.count / peak) * 170)}px`, opacity: c.count ? 1 : 0.35 }} title={`${c.count} steps`} /><span className="text-xs text-muted-foreground">{c.day}</span></div>)}</div>
            : <p className="mt-6 py-12 text-center text-sm text-muted-foreground">Nothing was sent in the last 14 days. Profile views, requests and messages appear here once a campaign is running.</p>}
        </section>
        <section className="surface min-w-0 p-6">
          <div className="flex items-center justify-between gap-2"><h2 className="text-lg font-semibold">Active campaigns</h2><Link to="/campaigns" className={go}>View all<ArrowRight className="size-4" /></Link></div>
          {live.length ? <ul className="mt-4 space-y-5">{live.slice(0, 4).map(({ c, s }) => <li key={c.id}><Link to="/campaign-details/$campaignId" params={{ campaignId: c.id }} className="block"><p className="truncate text-[15px] font-medium">{c.name}</p><div className="mt-2 h-1.5 rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${s?.enrolled ? Math.max(2, (100 * s.contacted) / s.enrolled) : 0}%` }} /></div><p className="mt-2 text-sm text-muted-foreground">{s?.contacted ?? 0} of {s?.enrolled ?? 0} contacted · {rate(s?.accepted ?? 0, s?.contacted ?? 0)} accepted · {rate(s?.replied ?? 0, s?.contacted ?? 0)} replied</p></Link></li>)}</ul>
            : <div className="flex min-h-48 flex-col items-center justify-center gap-3 text-center"><Workflow className="size-8 text-muted-foreground/50" /><p className="text-sm text-muted-foreground">No campaign is running. Start one to see its progress here.</p><Button variant="outline" size="sm" onClick={() => setCreating(true)}><Plus />New campaign</Button></div>}
        </section>
      </div>

      <section className="surface min-w-0 p-6"><h2 className="text-lg font-semibold">Recent activity</h2><ul className="mt-2 divide-y">{feed.map(a => <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 py-3 text-sm"><span className="min-w-0 break-words">{a.text}</span><time className="shrink-0 text-muted-foreground">{shortWhen(a.at)}</time></li>)}{!feed.length && <li className="py-6 text-sm text-muted-foreground">Requests sent, acceptances and replies will be listed here as they happen.</li>}</ul></section>
      {creating && <CampaignWizard campaign={null} lists={lists} enrollments={board?.enrollments ?? []} onClose={() => setCreating(false)} />}
    </div>
  );
}
