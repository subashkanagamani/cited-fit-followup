import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { format, formatDistanceToNow } from "date-fns";
import { ArrowUpRight, CalendarCheck, Check, Eye, Flame, Linkedin, Mail, MessageSquare, Plus, Send, Users, UserMinus, Workflow, ThumbsUp } from "lucide-react";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Button } from "@/components/ui/button";
import { CampaignWizard, parseSteps } from "@/components/crm/LinkedinCampaigns";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/hooks/useAuth";
import { money, useRows } from "@/lib/crm-data";
import { useWorkspace } from '@/lib/workspace';
import { useServerFn } from '@tanstack/react-start';
import { listUnipileAccounts } from '@/lib/integrations.functions';
import { AccountStatistics } from '@/components/crm/AccountStatistics';
import { campaignReplyMetrics } from '@/lib/campaign-metrics';
import { listSignals } from '@/lib/signals.functions';

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [{ title: "Outreach Overview — RevoLogic" }, { name: "description", content: "Your outreach performance, active campaigns, inbox replies, and sales pipeline at a glance." }, { property: "og:title", content: "Outreach Overview — RevoLogic" }, { property: "og:description", content: "Track prospects, campaign activity, replies, and sales outcomes in your workspace." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: Dashboard,
});

const stepLabels = {
  view_profile: { label: "View profile", icon: Eye },
  send_invitation: { label: "Connect with note", icon: Linkedin },
  send_invitation_plain: { label: "Connect", icon: Linkedin },
  send_message: { label: "Follow-up message", icon: MessageSquare },
  withdraw_invitation: { label: "Withdraw invitation", icon: UserMinus },
  send_email: { label: "Send email", icon: Mail },
  send_whatsapp: { label: "WhatsApp template", icon: MessageSquare },
};

function Dashboard() {
  const [creating, setCreating] = useState(false);
  const { data: workspace } = useWorkspace();
  const listAccounts = useServerFn(listUnipileAccounts);
  const getSignals = useServerFn(listSignals);
  const { data: accounts = [] } = useQuery({ queryKey: ['unipile-accounts'], queryFn: () => listAccounts() });
  const { data: signals = [] } = useQuery({ queryKey: ['buying-signals'], queryFn: () => getSignals(), refetchInterval: 60000 });
  const { data: contacts = [] } = useRows("contacts");
  const { data: deals = [] } = useRows("deals");
  const { data: activities = [] } = useRows("activities");
  const { data: lists = [] } = useRows("contact_lists");
  const { data, isPending, error } = useQuery({
    queryKey: ["dashboard-outreach"],
    queryFn: async () => {
      const [campaigns, enrollments, actions, conversations, history] = await Promise.all([
        supabase.from("linkedin_campaigns").select("*").order("updated_at", { ascending: false }),
        supabase.from("linkedin_enrollments").select("*"),
        supabase.from("linkedin_tasks").select("id", { count: "exact", head: true }).eq("status", "done").gte("done_at", new Date(Date.now() - 7 * 86400000).toISOString()),
        supabase.from("outreach_conversations").select("id, name, classification, contact_id, updated_at").order("updated_at", { ascending: false }).limit(4),
        supabase.from('linkedin_tasks').select('done_at,action').eq('status', 'done').gte('done_at', new Date(Date.now() - 30 * 86400000).toISOString()).limit(2000),
      ]);
      for (const result of [campaigns, enrollments, actions, conversations, history]) if (result.error) throw result.error;
      return { campaigns: campaigns.data ?? [], enrollments: enrollments.data ?? [], actions: actions.count ?? 0, conversations: conversations.data ?? [], history: history.data ?? [] };
    },
  });
  const enrollments = data?.enrollments ?? [];
  const campaign = data?.campaigns.find(c => c.status === "sent") ?? data?.campaigns[0];
  const { leads, replied, replyRate, positiveReplyRate } = campaignReplyMetrics(enrollments, campaign?.id);
  const rate = `${replyRate.toFixed(1)}%`;
  const openDeals = deals.filter(d => d.status === "open");
  const metrics = [
    { label: "Meetings booked", value: leads.filter(e => e.outcome === "booked").length, icon: CalendarCheck, to: "/campaigns" as const },
    { label: "Positive reply rate", value: `${positiveReplyRate.toFixed(1)}%`, icon: ThumbsUp, to: '/inbox' as const },
    { label: "Reply rate", value: rate, icon: MessageSquare, to: "/inbox" as const },
    { label: "Actions (7d)", value: data?.actions ?? 0, icon: Send, to: "/campaigns" as const },
    { label: "Prospects", value: contacts.length, icon: Users, to: "/contacts" as const },
  ];
  const outcomes = new Map(enrollments.map(e => [e.contact_id, e.outcome]));
  const pipeline = [
    { label: "New", count: contacts.filter(c => (!c.linkedin_status || c.linkedin_status === "none") && c.lifecycle_stage !== "customer" && !["interested", "booked", "not_interested"].includes(outcomes.get(c.id) ?? "")).length },
    { label: "Contacted", count: contacts.filter(c => ["invited", "connected", "messaged"].includes(c.linkedin_status)).length },
    { label: "Replied", count: new Set(enrollments.filter(e => e.replied_at).map(e => e.contact_id)).size },
    { label: "Interested", count: new Set(enrollments.filter(e => e.outcome === "interested").map(e => e.contact_id)).size },
    { label: "Meeting", count: new Set(enrollments.filter(e => e.outcome === "booked").map(e => e.contact_id)).size },
    { label: "Customer", count: contacts.filter(c => c.lifecycle_stage === "customer").length },
    { label: "Not interested", count: new Set(enrollments.filter(e => e.outcome === "not_interested").map(e => e.contact_id)).size },
  ];
  const max = Math.max(1, ...pipeline.map(p => p.count));
  const steps = parseSteps(campaign?.steps ?? [], campaign?.step_gap_days).filter(step => !step.conditionOnly);
  const checklist = [
    { label: 'Connect a sending account', done: accounts.some(a => a.status === 'ok'), to: '/settings' as const },
    { label: 'Add or import prospects', done: contacts.length > 0, to: '/contacts' as const },
    { label: 'Build your first sequence', done: (data?.campaigns ?? []).some(c => c.steps.length > 0), to: '/campaigns' as const },
    { label: 'Launch the campaign', done: (data?.campaigns ?? []).some(c => c.status === 'sent'), to: '/campaigns' as const },
    { label: 'Handle your first reply', done: enrollments.some(e => e.replied_at), to: '/inbox' as const },
  ];
  const chart = Array.from({ length: 30 }, (_, i) => { const date = new Date(Date.now() - (29 - i) * 86400000).toISOString().slice(0, 10); return { date: date.slice(5), actions: data?.history.filter(t => t.done_at?.startsWith(date)).length ?? 0 }; });
  const ready = contacts.filter(c => c.status === 'active' && !c.do_not_contact && ['none', 'connected'].includes(c.linkedin_status));

  return (
    <div className="space-y-6">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b pb-5">
        <div><p className="mb-2 text-xs font-medium text-muted-foreground">{workspace?.company_name || 'Your workspace'}</p><h1 className="min-w-0 text-2xl font-semibold">Dashboard</h1></div>
        <Button className="shrink-0" onClick={() => setCreating(true)}><Plus /><span className="hidden sm:inline">New campaign</span><span className="sm:hidden">Campaign</span></Button>
      </header>
      {error && <p role="alert" className="text-sm text-destructive">Outreach data could not be loaded. {error.message}</p>}
      {!workspace?.onboarding_completed && <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4"><span className="text-sm">Your company, your goal, your ideal customer</span><Button variant="outline" asChild><Link to="/onboarding">Set up workspace<ArrowUpRight /></Link></Button></div>}
      <section className="border-y border-primary/20 bg-accent/50 px-4 py-5"><div className="flex items-center justify-between gap-3"><h2 className="text-sm font-semibold">Launch your first campaign</h2><span className="text-xs text-muted-foreground">{checklist.filter(c => c.done).length} of 5 steps done</span></div><ol className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">{checklist.map((c, i) => <li key={c.label}><Link to={c.to} className="flex items-center gap-2 rounded-md border bg-card p-3 text-xs"><span className={`grid size-5 shrink-0 place-items-center rounded-full ${c.done ? 'bg-success/10 text-success' : 'bg-muted text-muted-foreground'}`}>{c.done ? <Check className="size-3" /> : i + 1}</span>{c.label}</Link></li>)}</ol></section>
      <div className="dashboard-metrics grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {metrics.map(k => <Link key={k.label} to={k.to} className="group flex min-w-0 flex-col gap-4 rounded-lg border border-border bg-card p-4 shadow-soft transition-colors hover:border-primary/40"><div className="flex items-center justify-between"><span className="metric-icon grid size-9 shrink-0 place-items-center rounded-md bg-accent text-primary"><k.icon className="size-[18px]" /></span><ArrowUpRight className="size-4 text-muted-foreground/60" /></div><div className="min-w-0"><p className="text-xs text-muted-foreground">{k.label}</p><p className="mt-2 font-display text-3xl font-semibold tabular-nums">{isPending && k.label !== "Prospects" ? "—" : k.value}</p></div></Link>)}
      </div>
      <AccountStatistics />
      <div className="grid gap-6 border-y py-6 lg:grid-cols-[2fr_1fr]"><section className="min-w-0"><h2 className="text-sm font-semibold">Outreach activity — last 30 days</h2><div className="mt-6 h-64">{data?.history.length ? <ResponsiveContainer width="100%" height="100%"><LineChart data={chart}><XAxis dataKey="date" tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }} minTickGap={35} /><YAxis allowDecimals={false} tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }} width={25} /><Tooltip /><Line dataKey="actions" stroke="var(--primary)" strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer> : <div className="flex h-full items-center justify-center text-xs text-muted-foreground">No completed outreach actions in the last 30 days.</div>}</div></section><section className="min-w-0 lg:border-l lg:pl-6"><h2 className="text-sm font-semibold">Pipeline</h2><div className="mt-5 space-y-4">{pipeline.map(stage => <Link key={stage.label} to="/contacts" className="block"><div className="flex justify-between text-xs"><span className="text-muted-foreground">{stage.label}</span><span>{stage.count}</span></div><progress className="mt-2 h-1.5 w-full accent-primary" max={max} value={stage.count} /></Link>)}</div></section></div>
      <section className="rounded-lg border border-border/60 bg-card p-5 shadow-soft">
        <div className="flex items-center justify-between gap-2"><h2 className="flex items-center gap-2 text-sm font-semibold"><Flame className="size-4 text-primary" />Buying signals</h2><span className="text-[10px] text-muted-foreground">Last 30 days</span></div>
        {signals.length ? <ul className="mt-4 divide-y divide-border/50">{signals.slice(0, 8).map(signal => <li key={signal.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-2.5"><span className={`size-2 shrink-0 rounded-full ${signal.kind === 'booked' || signal.kind === 'interested' || signal.kind === 'positive_reply' ? 'bg-success' : signal.kind === 'click' || signal.kind === 'visit' ? 'bg-primary' : 'bg-muted-foreground'}`} /><span className="min-w-0 text-xs"><span className="font-medium">{signal.label}</span> <span className="text-muted-foreground">— {signal.detail}</span></span><time className="shrink-0 text-[10px] text-muted-foreground">{formatDistanceToNow(new Date(signal.at), { addSuffix: true })}</time></li>)}</ul> : <p className="mt-4 text-xs text-muted-foreground">No signals yet. Opens, clicks, positive replies, booked meetings and identified website visits will appear here.</p>}
      </section>
      <section className="flex flex-wrap items-center justify-between gap-3 border-b pb-5"><div><h2 className="text-sm font-semibold">Ready to contact</h2><p className="mt-2 text-xs text-muted-foreground">{ready.length} active, unsuppressed prospects with new or connected LinkedIn status</p></div><Button variant="link" asChild><Link to="/contacts">Open prospects<ArrowUpRight /></Link></Button></section>
      <div className="grid items-stretch gap-4 xl:grid-cols-2">
        <section className="min-w-0 rounded-lg border border-border/60 bg-card p-5 shadow-soft">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"><h2 className="text-sm font-semibold">Active campaign</h2>{campaign && <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[10px] font-medium ${campaign.status === "sent" ? "bg-success/10 text-success" : "bg-muted text-muted-foreground"}`}><span className="size-1.5 rounded-full bg-current" />{campaign.status === "sent" ? "Running" : campaign.status === "paused" ? "Paused" : "Draft"}</span>}</div>
          {campaign ? <><Link to="/linkedin" className="mt-6 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3"><span className="grid size-9 place-items-center rounded-full bg-muted"><Workflow className="size-4 text-muted-foreground" /></span><div className="min-w-0"><p className="truncate text-sm font-semibold">{campaign.name}</p><p className="mt-1 text-[11px] text-muted-foreground">{leads.length} enrolled · {leads.length ? (100 * leads.filter(l => l.replied_at).length / leads.length).toFixed(1) : 0}% reply rate</p></div></Link><ol className="mt-5 divide-y divide-border/50">{steps.slice(0, 5).map((step, index) => { const Icon = stepLabels[step.a].icon; const day = 1 + steps.slice(0, index + 1).reduce((n, s) => n + s.d, 0); return <li key={index} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-3"><span className="grid size-7 shrink-0 place-items-center rounded-md bg-accent text-primary"><Icon className="size-4" /></span><span className="min-w-0 text-xs">{index + 1}. {stepLabels[step.a].label}</span><span className="shrink-0 text-[10px] text-muted-foreground">Day {day}</span></li>; })}</ol>{!steps.length && <p className="py-8 text-xs text-muted-foreground">No sequence steps yet.</p>}</> : <div className="flex min-h-60 flex-col items-center justify-center gap-3 text-center"><Workflow className="size-8 text-muted-foreground/50" /><p className="text-sm text-muted-foreground">No campaigns yet</p><Button variant="outline" size="sm" onClick={() => setCreating(true)}><Plus />New campaign</Button></div>}
          {campaign && <Button variant="link" asChild className="mt-3 h-auto p-0 text-xs"><Link to="/linkedin">View campaigns<ArrowUpRight /></Link></Button>}
        </section>
        <section className="min-w-0 rounded-lg border border-border/60 bg-card p-5 shadow-soft">
          <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold">Inbox</h2><Button variant="link" size="sm" asChild className="h-auto p-0 text-xs"><Link to="/linkedin" search={{ tab: "inbox" }}>View all<ArrowUpRight /></Link></Button></div>
          <div className="mt-5 space-y-1">{data?.conversations.map(chat => { const contact = contacts.find(c => c.id === chat.contact_id); const name = chat.name || [contact?.first_name, contact?.last_name].filter(Boolean).join(" ") || "LinkedIn conversation"; return <Link key={chat.id} to="/linkedin" search={{ tab: "inbox" }} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-md py-3 transition-colors hover:bg-muted/50"><span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-sm font-semibold text-primary">{name.split(" ").slice(0, 2).map(n => n[0]).join("")}</span><div className="min-w-0"><p className="truncate text-sm font-semibold">{name}</p><p className="mt-1 truncate text-xs capitalize text-muted-foreground">{chat.classification.replaceAll("_", " ")}</p><p className="mt-1 text-[10px] text-muted-foreground">{formatDistanceToNow(new Date(chat.updated_at), { addSuffix: true })}</p></div></Link>; })}{!data?.conversations.length && <div className="flex min-h-60 flex-col items-center justify-center gap-3"><MessageSquare className="size-8 text-muted-foreground/50" /><p className="text-sm text-muted-foreground">No saved conversations yet</p><Button variant="outline" size="sm" asChild><Link to="/linkedin" search={{ tab: "inbox" }}>Open inbox<ArrowUpRight /></Link></Button></div>}</div>
        </section>
      </div>
      <div className="grid gap-6 border-t pt-6 md:grid-cols-[minmax(0,1fr)_auto]">
        <section className="min-w-0"><div className="flex items-center justify-between"><h2 className="text-sm font-semibold">Recent activity</h2><Link to="/tasks" className="text-xs text-primary">All tasks</Link></div><ul className="mt-3 divide-y divide-border/60">{activities.slice(0, 4).map(a => <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 py-3 text-xs"><span className="min-w-0 break-words text-muted-foreground">{a.summary}</span><time className="shrink-0 text-[10px] text-muted-foreground">{format(new Date(a.created_at), "d MMM, HH:mm")}</time></li>)}{!activities.length && <li className="py-6 text-xs text-muted-foreground">No recent activity.</li>}</ul></section>
        <Link to="/deals" className="min-w-48 self-start border-l pl-6"><p className="text-xs text-muted-foreground">Open deal pipeline</p><p className="mt-2 text-2xl font-semibold">{money(openDeals.reduce((sum, d) => sum + Number(d.amount || 0), 0))}</p><p className="mt-2 flex items-center gap-1 text-xs text-primary">{openDeals.length} open deals<ArrowUpRight className="size-3" /></p></Link>
      </div>
      {creating && <CampaignWizard campaign={null} lists={lists} enrollments={enrollments} onClose={() => setCreating(false)} />}
    </div>
  );
}
