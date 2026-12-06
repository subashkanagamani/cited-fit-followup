import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { MessageCircle, MoreHorizontal, Plus, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader, FilterChip } from "@/components/crm/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { StatusPill } from "@/components/campaigns/CampaignUi";
import { WhatsappAutoReplies, WhatsappOptinTools } from "@/components/campaigns/WhatsappAutomation";
import { CATEGORY_LABEL, languageName, useWaAccount, useWaTemplates } from "@/components/campaigns/WhatsappUi";
import { pct } from "@/lib/email-campaign";
import { fullName } from "@/lib/crm-data";
import { shortWhen } from "@/lib/dates";
import { pageHead } from "@/lib/page-head";

type Tab = "broadcasts" | "templates" | "optins" | "automation";
export const Route = createFileRoute("/_authenticated/whatsapp/")({
  validateSearch: (s: Record<string, unknown>): { tab: Tab } => ({ tab: s["tab"] === "templates" || s["tab"] === "optins" || s["tab"] === "automation" ? s["tab"] : "broadcasts" }),
  head: () => pageHead("WhatsApp", "WhatsApp broadcasts, approved templates and opted-in contacts."),
  component: WhatsappPage,
});

const STATUS: Record<string, { label: string; tone: "positive" | "warning" | "danger" | "neutral" | "info" }> = {
  APPROVED: { label: "Approved", tone: "positive" }, PENDING: { label: "In review", tone: "warning" }, IN_APPEAL: { label: "In review", tone: "warning" },
  REJECTED: { label: "Rejected", tone: "danger" }, PAUSED: { label: "Paused", tone: "warning" }, DISABLED: { label: "Disabled", tone: "danger" },
};
const BROADCAST_STATUS: Record<string, { label: string; tone: "positive" | "warning" | "neutral" | "info" }> = { draft: { label: "Draft", tone: "neutral" }, scheduled: { label: "Scheduled", tone: "info" }, sending: { label: "Sending", tone: "info" }, sent: { label: "Sent", tone: "positive" }, paused: { label: "Needs attention", tone: "warning" } };
const QUALITY: Record<string, string> = { green: "High", yellow: "Medium", red: "Low" };

function WhatsappPage() {
  const { tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  const go = useNavigate();
  const { data: account, isLoading } = useWaAccount();
  const connected = !!account?.connected;
  const { data: templates = [], error: tplError } = useWaTemplates(connected);
  const { data: broadcasts = [] } = useQuery({ queryKey: ["wa-broadcasts"], queryFn: async () => (await supabase.from("whatsapp_campaigns").select("*").order("updated_at", { ascending: false }).limit(300)).data ?? [] });
  const { data: optins } = useQuery({ queryKey: ["wa-optins"], queryFn: async () => {
    const { data, count } = await supabase.from("contacts").select("id, first_name, last_name, mobile, consent_source, consent_at", { count: "exact" }).eq("whatsapp_opt_in", true).not("mobile", "is", null).order("consent_at", { ascending: false, nullsFirst: false }).limit(200);
    return { rows: data ?? [], count: count ?? 0 };
  } });

  const tabs: [Tab, string, number][] = [["broadcasts", "Broadcasts", broadcasts.length], ["templates", "Templates", templates.length], ["optins", "Opt-ins", optins?.count ?? 0], ["automation", "Auto-replies", -1]];
  const subtitle = !connected ? "Not connected yet" : account.number ? <span className="flex flex-wrap items-center gap-x-3 gap-y-1"><span>{account.number} · {account.name}</span><span className="inline-flex items-center gap-1 font-medium text-success"><span className="size-1.5 rounded-full bg-success" />Quality: {QUALITY[account.quality] ?? "Not rated yet"}</span>{account.dailyLimit ? <span className="rounded-md bg-muted px-2 py-0.5 text-xs">Limit: {account.dailyLimit.toLocaleString("en-IN")} people / day</span> : null}</span> : "Connected";

  return (
    <div className="space-y-5">
      <PageHeader title="WhatsApp" subtitle={subtitle}
        tabs={<nav className="page-tabs" aria-label="WhatsApp">{tabs.map(([t, l, n]) => <button key={t} type="button" aria-pressed={tab === t} onClick={() => navigate({ search: { tab: t } })}>{l}{n >= 0 && <span className="page-tab-count">{n}</span>}</button>)}</nav>}>
        {connected ? <>
          <Button variant="outline" asChild><Link to="/whatsapp/templates/$templateId" params={{ templateId: "new" }}><Plus />New template</Link></Button>
          <Button className="bg-[#16A34A] hover:bg-[#15803D]" asChild><Link to="/whatsapp/broadcast/$broadcastId" params={{ broadcastId: "new" }}><Plus />New broadcast</Link></Button>
        </> : <Button asChild><Link to="/whatsapp/connect">Connect WhatsApp</Link></Button>}
      </PageHeader>

      {!isLoading && !connected && <section className="mx-auto max-w-xl rounded-xl border bg-card p-8 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-xl bg-success-soft text-success"><MessageCircle className="size-6" /></span>
        <h2 className="mt-4 text-lg font-bold">Connect your WhatsApp Business number</h2>
        <p className="mt-2 text-sm text-muted-foreground">Send approved WhatsApp templates to people who agreed to hear from you, through Meta's official WhatsApp Business API.</p>
        <Button asChild className="mt-5"><Link to="/whatsapp/connect">Connect WhatsApp</Link></Button>
      </section>}

      {connected && tab === "templates" && <Templates templates={templates} error={tplError as Error | null} onUse={t => go({ to: "/whatsapp/broadcast/$broadcastId", params: { broadcastId: "new" }, search: { template: `${t.name}|${t.language}` } })} />}
      {tab === "broadcasts" && (connected || broadcasts.length > 0) && <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full min-w-[820px] text-left"><thead className="border-b bg-muted/40 text-xs text-muted-foreground"><tr>{["Broadcast", "Status", "Recipients", "Delivered", "Replied", "Date"].map(h => <th key={h} className="px-5 py-3 font-semibold">{h}</th>)}</tr></thead>
          <tbody className="divide-y">{broadcasts.map(b => { const s = BROADCAST_STATUS[b.status] ?? { label: b.status, tone: "neutral" as const }; return (
            <tr key={b.id} className="cursor-pointer hover:bg-muted/30" onClick={() => go(b.status === "draft" || b.status === "scheduled" ? { to: "/whatsapp/broadcast/$broadcastId", params: { broadcastId: b.id } } : { to: "/whatsapp/broadcast/$broadcastId/report", params: { broadcastId: b.id } })}>
              <td className="px-5 py-3.5"><p className="text-sm font-semibold">{b.name}</p><p className="text-xs text-muted-foreground">{b.template_name || "No template yet"}</p></td>
              <td className="px-5"><StatusPill tone={s.tone}>{s.label}</StatusPill></td>
              <td className="px-5 text-sm">{b.recipients || "—"}</td>
              <td className="px-5 text-sm">{b.recipients ? <><b>{pct(b.delivered, b.recipients)}</b> <span className="text-xs text-muted-foreground">{b.delivered}</span></> : "—"}</td>
              <td className="px-5 text-sm">{b.recipients ? <><b>{pct(b.replies, b.delivered || b.recipients)}</b> <span className="text-xs text-muted-foreground">{b.replies}</span></> : "—"}</td>
              <td className="whitespace-nowrap px-5 text-sm text-muted-foreground">{b.status === "scheduled" && b.scheduled_at ? format(new Date(b.scheduled_at), "EEE d MMM, HH:mm") : b.sent_at ? format(new Date(b.sent_at), "d MMM, HH:mm") : `Edited ${shortWhen(b.updated_at).toLowerCase()}`}</td>
            </tr>); })}
            {!broadcasts.length && <tr><td colSpan={6} className="py-14 text-center"><p className="font-semibold">No broadcasts yet</p><p className="mt-1 text-sm text-muted-foreground">Send an approved template to everyone in a list who opted in to WhatsApp.</p></td></tr>}
          </tbody></table></div>}
      {connected && tab === "automation" && <WhatsappAutoReplies />}
      {connected && tab === "optins" && <WhatsappOptinTools phone={account.number ?? ""} />}
      {tab === "optins" && <div className="overflow-x-auto rounded-xl border bg-card">
        <p className="border-b px-5 py-3 text-sm text-muted-foreground"><b className="text-foreground">{(optins?.count ?? 0).toLocaleString("en-IN")}</b> contacts agreed to get WhatsApp messages and have a mobile number. Only they can receive broadcasts.</p>
        <table className="w-full min-w-[640px] text-left text-sm"><thead className="border-b bg-muted/40 text-xs text-muted-foreground"><tr>{["Contact", "Mobile", "How they opted in", "When"].map(h => <th key={h} className="px-5 py-3 font-semibold">{h}</th>)}</tr></thead>
          <tbody className="divide-y">{(optins?.rows ?? []).map(c => <tr key={c.id}><td className="px-5 py-2.5"><Link to="/prospects/$id" params={{ id: c.id }} className="font-medium hover:underline">{fullName(c)}</Link></td><td className="px-5">{c.mobile}</td><td className="px-5 text-muted-foreground">{c.consent_source || "—"}</td><td className="px-5 text-muted-foreground">{c.consent_at ? shortWhen(c.consent_at) : "—"}</td></tr>)}</tbody></table>
      </div>}
    </div>
  );
}

function Templates({ templates, error, onUse }: { templates: { name: string; language: string; status: string; category: string; body: string; rejectedReason: string }[]; error: Error | null; onUse: (t: { name: string; language: string }) => void }) {
  const [chip, setChip] = useState<"all" | "APPROVED" | "PENDING" | "REJECTED">("all");
  const [q, setQ] = useState("");
  const inGroup = (t: { status: string }, c: typeof chip) => c === "all" || (c === "PENDING" ? ["PENDING", "IN_APPEAL"].includes(t.status) : t.status === c);
  const shown = templates.filter(t => inGroup(t, chip) && `${t.name} ${t.body}`.toLowerCase().includes(q.toLowerCase()));
  return <>
    <div className="flex flex-wrap items-center gap-2">
      {([["all", "All"], ["APPROVED", "Approved"], ["PENDING", "In review"], ["REJECTED", "Rejected"]] as const).map(([v, l]) => <FilterChip key={v} active={chip === v} onClick={() => setChip(v)} count={templates.filter(t => inGroup(t, v)).length}>{l}</FilterChip>)}
      <div className="relative ml-auto w-full sm:w-64"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input value={q} onChange={e => setQ(e.target.value)} placeholder="Search templates" className="h-9 bg-card pl-9" /></div>
    </div>
    {error && <p role="alert" className="rounded-lg bg-coral-soft px-4 py-3 text-sm text-destructive">{error.message}</p>}
    <div className="overflow-x-auto rounded-xl border bg-card">
      <table className="w-full min-w-[780px] text-left"><thead className="border-b bg-muted/40 text-xs text-muted-foreground"><tr>{["Template", "Category", "Language", "Status", ""].map(h => <th key={h} className="px-5 py-3 font-semibold">{h}</th>)}</tr></thead>
        <tbody className="divide-y">{shown.map(t => { const s = STATUS[t.status] ?? { label: t.status.toLowerCase(), tone: "neutral" as const }; return (
          <tr key={`${t.name}|${t.language}`}>
            <td className="max-w-[420px] px-5 py-3"><div className="flex items-start gap-3"><span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-md bg-success-soft text-success"><MessageCircle className="size-3.5" /></span><div className="min-w-0"><p className="truncate font-mono text-sm font-semibold">{t.name}</p><p className="truncate text-xs text-muted-foreground">{t.body}</p></div></div></td>
            <td className="px-5"><span className={t.category === "MARKETING" ? "rounded-md bg-accent px-2 py-0.5 text-xs font-semibold text-primary" : "rounded-md bg-[#EFF6FF] px-2 py-0.5 text-xs font-semibold text-[#1D4ED8]"}>{CATEGORY_LABEL[t.category] ?? t.category}</span></td>
            <td className="px-5 text-sm">{languageName(t.language)}</td>
            <td className="px-5"><StatusPill tone={s.tone}>{s.label}</StatusPill>{t.status === "REJECTED" && t.rejectedReason && <p className="mt-1 max-w-[220px] text-xs text-destructive">{t.rejectedReason.replace(/_/g, " ").toLowerCase()}. Edit and resubmit.</p>}</td>
            <td className="px-3 text-right"><DropdownMenu><DropdownMenuTrigger asChild><Button size="icon" variant="ghost" aria-label={`Actions for ${t.name}`}><MoreHorizontal /></Button></DropdownMenuTrigger><DropdownMenuContent align="end">
              {t.status === "APPROVED" && <DropdownMenuItem onSelect={() => onUse(t)}>Use in a broadcast</DropdownMenuItem>}
              <DropdownMenuItem asChild><Link to="/whatsapp/templates/$templateId" params={{ templateId: "new" }} search={{ from: `${t.name}|${t.language}` }}>{t.status === "REJECTED" ? "Edit and resubmit" : "Copy as a new template"}</Link></DropdownMenuItem>
            </DropdownMenuContent></DropdownMenu></td>
          </tr>); })}
          {!shown.length && !error && <tr><td colSpan={5} className="py-14 text-center text-sm text-muted-foreground">{templates.length ? "No templates match." : "No templates yet. Create one and submit it to Meta for review."}</td></tr>}
        </tbody></table>
    </div>
  </>;
}
