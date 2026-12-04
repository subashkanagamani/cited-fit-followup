import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { AlertTriangle, ArrowUpRight, CalendarCheck, Check, CheckCircle2, CheckSquare, Flame, Handshake, Inbox, ListChecks, MessageSquare, Plus, Send, UserCheck, Workflow } from "lucide-react";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CampaignWizard } from "@/components/crm/LinkedinCampaigns";
import { supabase } from "@/integrations/supabase/client";
import { fullName, useRows } from "@/lib/crm-data";
import { useWorkspace } from '@/lib/workspace';
import { useServerFn } from '@tanstack/react-start';
import { listUnipileAccounts } from '@/lib/integrations.functions';
import { listMailboxes } from '@/lib/mailboxes.functions';
import { listSignals } from '@/lib/signals.functions';
import { listWorkspaceNotifications } from '@/lib/agency-rollout.functions';
import { weeklyRecommendations } from '@/lib/agency-recommendations.functions';
import { outreachRates, periodLabel, useOutreachTotals } from '@/lib/outreach-metrics';
import { activityText, groupAlerts } from '@/lib/ux-rules';
import { pageHead } from '@/lib/page-head';

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => pageHead('Home', 'What needs you today and whether your outreach is working.'),
  component: Home,
});

const DAYS = 30;

function Home() {
  const [creating, setCreating] = useState(false);
  const { data: workspace } = useWorkspace();
  const listAccounts = useServerFn(listUnipileAccounts);
  const mailboxesFn = useServerFn(listMailboxes);
  const getSignals = useServerFn(listSignals);
  const notices = useServerFn(listWorkspaceNotifications);
  const review = useServerFn(weeklyRecommendations);
  const { data: accounts = [] } = useQuery({ queryKey: ['unipile-accounts'], queryFn: () => listAccounts() });
  const { data: mailboxes = [] } = useQuery({ queryKey: ['mailboxes'], queryFn: () => mailboxesFn() });
  const { data: signals = [] } = useQuery({ queryKey: ['buying-signals'], queryFn: () => getSignals(), refetchInterval: 60000 });
  const { data: alerts } = useQuery({ queryKey: ['workspace-notifications'], queryFn: () => notices(), enabled: !!workspace?.onboarding_completed });
  const { data: weekly } = useQuery({ queryKey: ['weekly-recommendations'], queryFn: () => review(), enabled: !!workspace?.onboarding_completed });
  const { data: contacts = [] } = useRows("contacts");
  const { data: activities = [] } = useRows("activities");
  const { data: lists = [] } = useRows("contact_lists");
  const { data: totals, isPending: totalsPending } = useOutreachTotals(DAYS);
  const { data, error } = useQuery({
    queryKey: ["home-outreach"],
    queryFn: async () => {
      const since = new Date(Date.now() - DAYS * 86400000).toISOString();
      const [campaigns, enrollments, waiting, due, history] = await Promise.all([
        supabase.from("linkedin_campaigns").select("*").order("updated_at", { ascending: false }),
        supabase.from("linkedin_enrollments").select("*"),
        supabase.from("outreach_conversations").select("id", { count: "exact", head: true }).eq("preview_mine", false),
        supabase.from("tasks").select("id", { count: "exact", head: true }).in("status", ["pending", "in_progress"]).lte("due_at", new Date(new Date().setHours(23, 59, 59, 999)).toISOString()),
        supabase.from('outreach_action_events').select('created_at').in('status', ['sent', 'uncertain']).gte('created_at', since).limit(10000),
      ]);
      for (const result of [campaigns, enrollments, waiting, due, history]) if (result.error) throw result.error;
      return { campaigns: campaigns.data ?? [], enrollments: enrollments.data ?? [], waiting: waiting.count ?? 0, due: due.count ?? 0, history: history.data ?? [] };
    },
  });
  const enrollments = data?.enrollments ?? [];
  const campaigns = data?.campaigns ?? [];
  const live = campaigns.filter(c => c.status === "sent");
  const rates = outreachRates(totals ?? { contacted: 0, requests: 0, accepted: 0, replied: 0, meetings: 0 });
  const kpis = [
    { label: "Prospects contacted", value: totals?.contacted ?? 0, icon: Send },
    { label: "Acceptance rate", value: `${rates.acceptance.toFixed(1)}%`, icon: UserCheck },
    { label: "Reply rate", value: `${rates.reply.toFixed(1)}%`, icon: MessageSquare },
    { label: "Meetings booked", value: totals?.meetings ?? 0, icon: CalendarCheck },
  ];
  // Each step ticks only on the real event it names.
  const checklist = [
    { label: 'Connect a sending account', done: accounts.some(a => a.status === 'ok') || mailboxes.length > 0, to: '/settings' as const },
    { label: 'Add prospects', done: contacts.length > 0, to: '/contacts' as const },
    { label: 'Create your first campaign', done: campaigns.length > 0, to: '/campaigns' as const },
    { label: 'Launch the campaign', done: live.length > 0 || campaigns.some(c => c.requests_sent > 0), to: '/campaigns' as const },
  ];
  const setupDone = checklist.every(c => c.done);
  const blocked = groupAlerts((alerts?.events ?? []).filter(e => e.kind === 'blocked_campaign' && Date.parse(e.created_at) >= Date.now() - 86400000));
  const attention = [
    ...(data?.waiting ? [{ key: 'replies', icon: Inbox, text: `${data.waiting} ${data.waiting === 1 ? 'conversation is' : 'conversations are'} waiting for your reply`, action: 'Open inbox', to: '/inbox' as const }] : []),
    ...(data?.due ? [{ key: 'tasks', icon: CheckSquare, text: `${data.due} ${data.due === 1 ? 'task is' : 'tasks are'} due today or overdue`, action: 'Open tasks', to: '/tasks' as const }] : []),
    ...(weekly?.metrics.readyImports ? [{ key: 'imports', icon: ListChecks, text: `${weekly.metrics.readyImports} ${weekly.metrics.readyImports === 1 ? 'upload is' : 'uploads are'} waiting for approval`, action: 'Review uploads', to: '/imports' as const }] : []),
    ...(weekly?.metrics.hot ? [{ key: 'hot', icon: Flame, text: `${weekly.metrics.hot} interested ${weekly.metrics.hot === 1 ? 'prospect' : 'prospects'} to follow up`, action: 'Open pipeline', to: '/lead-pipeline' as const }] : []),
    ...(weekly?.metrics.pendingReviews ? [{ key: 'reviews', icon: Handshake, text: `${weekly.metrics.pendingReviews} ${weekly.metrics.pendingReviews === 1 ? 'campaign is' : 'campaigns are'} waiting for approval`, action: 'Review', to: '/campaign-review' as const }] : []),
    ...(weekly?.metrics.reconnect ? [{ key: 'mailboxes', icon: AlertTriangle, text: `${weekly.metrics.reconnect} ${weekly.metrics.reconnect === 1 ? 'mailbox needs' : 'mailboxes need'} reconnecting`, action: 'Fix', to: '/email-accounts' as const }] : []),
    ...accounts.filter(a => a.status !== 'ok').map(a => ({ key: `account-${a.id}`, icon: AlertTriangle, text: `LinkedIn account ${a.name || ''} needs reconnecting`.replace('  ', ' '), action: 'Fix', to: '/linkedin' as const })),
    ...blocked.map(g => ({ key: g.key, icon: AlertTriangle, text: `${g.count} ${g.count === 1 ? 'action' : 'actions'} blocked today — ${g.message}`, action: 'See details', to: '/notifications' as const })),
  ];
  const chart = Array.from({ length: DAYS }, (_, i) => { const date = new Date(Date.now() - (DAYS - 1 - i) * 86400000).toISOString().slice(0, 10); return { date: date.slice(5), actions: data?.history.filter(t => t.created_at.startsWith(date)).length ?? 0 }; });
  const names = new Map(contacts.map(c => [c.id, fullName(c)]));
  const feed = activities.map(a => ({ id: a.id, at: a.created_at, text: activityText(a.kind, a.summary ?? '', names.get(a.entity_id)) })).filter(a => a.text).slice(0, 6);

  return (
    <div className="space-y-6">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0"><p className="mb-1 truncate text-xs font-medium text-muted-foreground">{workspace?.company_name || 'Your workspace'}</p><h1 className="text-2xl font-semibold">Home</h1></div>
        <Button className="shrink-0" onClick={() => setCreating(true)}><Plus /><span className="hidden sm:inline">New campaign</span><span className="sm:hidden">Campaign</span></Button>
      </header>
      {error && <p role="alert" className="text-sm text-destructive">Outreach data could not be loaded. {error.message}</p>}
      {data && !setupDone && <section aria-label="Setup guide" className="rounded-lg border border-primary/20 bg-accent p-5"><div className="flex items-center justify-between gap-3"><h2 className="text-sm font-semibold">Get your first campaign live</h2><span className="text-xs text-muted-foreground">{checklist.filter(c => c.done).length} of {checklist.length} done</span></div><ol className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">{checklist.map((c, i) => <li key={c.label}><Link to={c.to} className="flex items-center gap-2 rounded-md border bg-card p-3 text-xs"><span className={`grid size-5 shrink-0 place-items-center rounded-full ${c.done ? 'bg-success/10 text-success' : 'bg-muted text-muted-foreground'}`}>{c.done ? <Check className="size-3" /> : i + 1}</span>{c.label}</Link></li>)}</ol></section>}

      <section aria-label="Needs attention" className="rounded-lg border bg-card p-5 shadow-soft">
        <h2 className="text-sm font-semibold">Needs attention</h2>
        {attention.length ? <ul className="mt-3 divide-y">{attention.map(item => <li key={item.key} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-3"><span className="grid size-8 shrink-0 place-items-center rounded-md bg-accent text-primary"><item.icon className="size-4" /></span><span className="min-w-0 text-sm">{item.text}</span><Button variant="outline" size="sm" asChild className="shrink-0"><Link to={item.to}>{item.action}</Link></Button></li>)}</ul>
          : <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground"><CheckCircle2 className="size-4 text-success" />Nothing needs you right now.</p>}
      </section>

      <section aria-label="Results">
        <div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-sm font-semibold">Results</h2><Badge variant="secondary">{periodLabel(DAYS)}</Badge></div>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {kpis.map(k => <Link key={k.label} to="/analytics" className="flex min-w-0 flex-col gap-3 rounded-lg border bg-card p-4 shadow-soft transition-colors hover:border-primary/40"><span className="grid size-9 shrink-0 place-items-center rounded-md bg-accent text-primary"><k.icon className="size-[18px]" /></span><div className="min-w-0"><p className="text-xs text-muted-foreground">{k.label}</p><p className="mt-1 font-display text-3xl font-semibold tabular-nums">{totalsPending ? "—" : k.value}</p></div></Link>)}
        </div>
      </section>

      <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
        <section className="min-w-0 rounded-lg border bg-card p-5 shadow-soft">
          <h2 className="text-sm font-semibold">Outreach sent · {periodLabel(DAYS).toLowerCase()}</h2>
          <div className="mt-5 h-64">{data?.history.length ? <ResponsiveContainer width="100%" height="100%"><LineChart data={chart}><XAxis dataKey="date" tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }} minTickGap={35} /><YAxis allowDecimals={false} tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }} width={25} /><Tooltip /><Line dataKey="actions" name="Profile views, requests and messages" stroke="var(--primary)" strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer> : <div className="flex h-full items-center justify-center text-xs text-muted-foreground">Nothing sent in the last {DAYS} days.</div>}</div>
        </section>
        <section className="min-w-0 rounded-lg border bg-card p-5 shadow-soft">
          <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold">Active campaigns</h2><Button variant="link" size="sm" asChild className="h-auto p-0 text-xs"><Link to="/campaigns">All campaigns<ArrowUpRight /></Link></Button></div>
          {live.length ? <ul className="mt-3 divide-y">{live.map(c => { const rows = enrollments.filter(e => e.campaign_id === c.id); const pct = (n: number) => rows.length ? `${Math.round(100 * n / rows.length)}%` : '0%'; return <li key={c.id}><Link to="/campaign-details/$campaignId" params={{ campaignId: c.id }} className="block py-3"><p className="truncate text-sm font-medium">{c.name}</p><p className="mt-1 text-xs text-muted-foreground">{rows.length} prospects · {pct(rows.filter(e => e.connected_at).length)} accepted · {pct(rows.filter(e => e.replied_at).length)} replied</p></Link></li>; })}</ul>
            : <div className="flex min-h-48 flex-col items-center justify-center gap-3 text-center"><Workflow className="size-8 text-muted-foreground/50" /><p className="text-sm text-muted-foreground">No campaign is running</p><Button variant="outline" size="sm" onClick={() => setCreating(true)}><Plus />New campaign</Button></div>}
        </section>
      </div>

      {signals.length > 1 && <section className="rounded-lg border bg-card p-5 shadow-soft">
        <div className="flex items-center justify-between gap-2"><h2 className="flex items-center gap-2 text-sm font-semibold"><Flame className="size-4 text-primary" />Buying signals</h2><Badge variant="secondary">{periodLabel(DAYS)}</Badge></div>
        <ul className="mt-3 divide-y">{signals.slice(0, 6).map(signal => <li key={signal.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2.5 text-xs"><span className="min-w-0"><span className="font-medium">{signal.label}</span> <span className="text-muted-foreground">— {signal.detail}</span></span><time className="shrink-0 text-muted-foreground">{format(new Date(signal.at), "d MMM")}</time></li>)}</ul>
      </section>}

      <section className="min-w-0"><h2 className="text-sm font-semibold">Recent activity</h2><ul className="mt-2 divide-y">{feed.map(a => <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 py-3 text-sm"><span className="min-w-0 break-words">{a.text}</span><time className="shrink-0 text-xs text-muted-foreground">{format(new Date(a.at), "d MMM, HH:mm")}</time></li>)}{!feed.length && <li className="py-6 text-sm text-muted-foreground">No recent activity.</li>}</ul></section>
      {creating && <CampaignWizard campaign={null} lists={lists} enrollments={enrollments} onClose={() => setCreating(false)} />}
    </div>
  );
}
