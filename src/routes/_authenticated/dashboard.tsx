import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { format, formatDistanceToNow } from "date-fns";
import { ArrowUpRight, CalendarCheck, ChevronRight, Eye, Linkedin, Mail, MessageSquare, Plus, Send, Users, UserMinus, UserPlus, Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CampaignWizard, parseSteps } from "@/components/crm/LinkedinCampaigns";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/hooks/useAuth";
import { money, useRows } from "@/lib/crm-data";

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
  const { user } = useSession();
  const { data: contacts = [] } = useRows("contacts");
  const { data: deals = [] } = useRows("deals");
  const { data: activities = [] } = useRows("activities");
  const { data: lists = [] } = useRows("contact_lists");
  const { data, isPending, error } = useQuery({
    queryKey: ["dashboard-outreach"],
    queryFn: async () => {
      const [campaigns, enrollments, actions, conversations] = await Promise.all([
        supabase.from("linkedin_campaigns").select("*").order("updated_at", { ascending: false }),
        supabase.from("linkedin_enrollments").select("*"),
        supabase.from("linkedin_tasks").select("id", { count: "exact", head: true }).eq("status", "done").gte("done_at", new Date(Date.now() - 7 * 86400000).toISOString()),
        supabase.from("outreach_conversations").select("id, name, classification, contact_id, updated_at").order("updated_at", { ascending: false }).limit(4),
      ]);
      for (const result of [campaigns, enrollments, actions, conversations]) if (result.error) throw result.error;
      return { campaigns: campaigns.data ?? [], enrollments: enrollments.data ?? [], actions: actions.count ?? 0, conversations: conversations.data ?? [] };
    },
  });
  const enrollments = data?.enrollments ?? [];
  const campaign = data?.campaigns.find(c => c.status === "sent") ?? data?.campaigns[0];
  const leads = enrollments.filter(e => e.campaign_id === campaign?.id);
  const replied = enrollments.filter(e => e.replied_at).length;
  const rate = enrollments.length ? `${(100 * replied / enrollments.length).toFixed(1)}%` : "0%";
  const openDeals = deals.filter(d => d.status === "open");
  const metrics = [
    { label: "Prospects", value: contacts.length, icon: Users, to: "/contacts" as const },
    { label: "Actions (7d)", value: data?.actions ?? 0, icon: Send, to: "/linkedin" as const },
    { label: "Reply rate", value: rate, icon: MessageSquare, to: "/linkedin" as const },
    { label: "Meetings booked", value: enrollments.filter(e => e.outcome === "booked").length, icon: CalendarCheck, to: "/linkedin" as const },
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
  const steps = parseSteps(campaign?.steps ?? [], campaign?.step_gap_days);
  const initials = String(user?.user_metadata?.["full_name"] || user?.email || "R").split(/[ @._]+/).slice(0, 2).map(s => s[0]).join("").toUpperCase();

  return (
    <div className="space-y-6">
      <div className="-mx-4 -mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b bg-card px-4 py-4 md:-mx-8 md:-mt-8 md:px-8">
        <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground"><span>Workspace</span><ChevronRight className="size-3 shrink-0" /><span className="truncate text-foreground">Dashboard</span></div>
        <div className="flex min-w-0 items-center gap-3"><span className="hidden text-xs text-muted-foreground sm:block">{format(new Date(), "EEE, d MMM yyyy")}</span><Link to="/team" aria-label="Your team" className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-xs font-semibold text-primary">{initials}</Link></div>
      </div>
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <h1 className="min-w-0 text-xl font-semibold">Outreach Overview</h1>
        <Button className="shrink-0" onClick={() => setCreating(true)}><Plus /><span className="hidden sm:inline">New campaign</span><span className="sm:hidden">Campaign</span></Button>
      </header>
      {error && <p role="alert" className="text-sm text-destructive">Outreach data could not be loaded. {error.message}</p>}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {metrics.map(k => <Link key={k.label} to={k.to} className="group grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-lg border border-border/60 bg-card p-4 shadow-soft transition-colors hover:border-primary/40 sm:p-5"><span className="grid size-10 shrink-0 place-items-center rounded-md bg-accent/60 text-primary"><k.icon className="size-5" /></span><div className="min-w-0"><p className="text-xs text-muted-foreground">{k.label}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{isPending && k.label !== "Prospects" ? "—" : k.value}</p></div></Link>)}
      </div>
      <div className="grid items-stretch gap-4 xl:grid-cols-[1.1fr_1fr_1fr]">
        <section className="min-w-0 rounded-lg border border-border/60 bg-card p-5 shadow-soft">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"><h2 className="text-sm font-semibold">Active campaign</h2>{campaign && <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[10px] font-medium ${campaign.status === "sent" ? "bg-success/10 text-success" : "bg-muted text-muted-foreground"}`}><span className="size-1.5 rounded-full bg-current" />{campaign.status === "sent" ? "Running" : campaign.status === "paused" ? "Paused" : "Draft"}</span>}</div>
          {campaign ? <><Link to="/linkedin" className="mt-6 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3"><span className="grid size-9 place-items-center rounded-full bg-muted"><Workflow className="size-4 text-muted-foreground" /></span><div className="min-w-0"><p className="truncate text-sm font-semibold">{campaign.name}</p><p className="mt-1 text-[11px] text-muted-foreground">{leads.length} enrolled · {leads.length ? (100 * leads.filter(l => l.replied_at).length / leads.length).toFixed(1) : 0}% reply rate</p></div></Link><ol className="mt-5 divide-y divide-border/50">{steps.slice(0, 5).map((step, index) => { const Icon = stepLabels[step.a].icon; const day = 1 + steps.slice(0, index + 1).reduce((n, s) => n + s.d, 0); return <li key={index} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-3"><span className="grid size-7 shrink-0 place-items-center rounded-md bg-accent text-primary"><Icon className="size-4" /></span><span className="min-w-0 text-xs">{index + 1}. {stepLabels[step.a].label}</span><span className="shrink-0 text-[10px] text-muted-foreground">Day {day}</span></li>; })}</ol>{!steps.length && <p className="py-8 text-xs text-muted-foreground">No sequence steps yet.</p>}</> : <div className="flex min-h-60 flex-col items-center justify-center gap-3 text-center"><Workflow className="size-8 text-muted-foreground/50" /><p className="text-sm text-muted-foreground">No campaigns yet</p><Button variant="outline" size="sm" onClick={() => setCreating(true)}><Plus />New campaign</Button></div>}
          {campaign && <Button variant="link" asChild className="mt-3 h-auto p-0 text-xs"><Link to="/linkedin">View campaigns<ArrowUpRight /></Link></Button>}
        </section>
        <section className="min-w-0 rounded-lg border border-border/60 bg-card p-5 shadow-soft">
          <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold">Inbox</h2><Button variant="link" size="sm" asChild className="h-auto p-0 text-xs"><Link to="/linkedin" search={{ tab: "inbox" }}>View all<ArrowUpRight /></Link></Button></div>
          <div className="mt-5 space-y-1">{data?.conversations.map(chat => { const contact = contacts.find(c => c.id === chat.contact_id); const name = chat.name || [contact?.first_name, contact?.last_name].filter(Boolean).join(" ") || "LinkedIn conversation"; return <Link key={chat.id} to="/linkedin" search={{ tab: "inbox" }} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-md py-3 transition-colors hover:bg-muted/50"><span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-sm font-semibold text-primary">{name.split(" ").slice(0, 2).map(n => n[0]).join("")}</span><div className="min-w-0"><p className="truncate text-sm font-semibold">{name}</p><p className="mt-1 truncate text-xs capitalize text-muted-foreground">{chat.classification.replaceAll("_", " ")}</p><p className="mt-1 text-[10px] text-muted-foreground">{formatDistanceToNow(new Date(chat.updated_at), { addSuffix: true })}</p></div></Link>; })}{!data?.conversations.length && <div className="flex min-h-60 flex-col items-center justify-center gap-3"><MessageSquare className="size-8 text-muted-foreground/50" /><p className="text-sm text-muted-foreground">No saved conversations yet</p><Button variant="outline" size="sm" asChild><Link to="/linkedin" search={{ tab: "inbox" }}>Open inbox<ArrowUpRight /></Link></Button></div>}</div>
        </section>
        <section className="min-w-0 rounded-lg border border-border/60 bg-card p-5 shadow-soft">
          <h2 className="text-sm font-semibold">Pipeline</h2>
          <div className="mt-5 space-y-4">{pipeline.map((stage, i) => <Link to="/contacts" key={stage.label} className="block"><div className="flex items-center justify-between gap-2 text-xs"><span className="text-muted-foreground">{stage.label}</span><span className="tabular-nums">{stage.count}</span></div><div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full ${i === 5 ? "bg-success" : i === 6 ? "bg-muted-foreground" : "bg-primary"}`} style={{ width: `${stage.count / max * 100}%` }} /></div></Link>)}</div>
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
