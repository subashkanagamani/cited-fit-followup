import { useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { AlertTriangle, Copy, Download, Link2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { RetargetMenu, type RetargetSegment } from "@/components/campaigns/RetargetMenu";
import { Panel, Stat, StatusPill } from "@/components/campaigns/CampaignUi";
import { useEmailCampaign, pct, STATUS_LABEL, statusTone } from "@/lib/email-campaign";
import { download, toCsv } from "@/lib/csv";
import { pageHead } from "@/lib/page-head";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/email/$campaignId/report")({
  head: () => pageHead("Email campaign report", "Delivery, opens, clicks, unsubscribes and bounces for one email campaign."),
  component: Report,
});

type Recipient = { id: string; address: string; status: string; error: string | null; sent_at: string | null; contact_id: string | null };
type Event = { recipient_id: string; kind: string; occurred_at: string };

/** Everything the report needs, read in pages so large campaigns are counted completely. */
function useReportData(campaignId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["email-report", campaignId],
    enabled,
    queryFn: async () => {
      const recipients: Recipient[] = [];
      for (let from = 0; from < 50_000; from += 1000) {
        const { data, error } = await supabase.from("campaign_recipients").select("id, address, status, error, sent_at, contact_id").eq("campaign_id", campaignId).order("created_at").range(from, from + 999);
        if (error) throw error;
        recipients.push(...(data as Recipient[]));
        if ((data ?? []).length < 1000) break;
      }
      const events: Event[] = [];
      const ids = recipients.map(r => r.id);
      for (let i = 0; i < ids.length; i += 150) {
        const { data, error } = await supabase.from("email_delivery_events").select("recipient_id, kind, occurred_at").in("recipient_id", ids.slice(i, i + 150)).limit(5000);
        if (error) throw error;
        events.push(...(data as Event[]));
      }
      return { recipients, events };
    },
  });
}

function Report() {
  const { campaignId } = Route.useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: camp, isLoading } = useEmailCampaign(campaignId);
  const { data, isLoading: loadingData } = useReportData(campaignId, !!camp);
  const [tab, setTab] = useState<"overview" | "links" | "recipients" | "preview">("overview");

  const m = useMemo(() => {
    const r = data?.recipients ?? [], e = data?.events ?? [];
    const by = (kind: string) => new Set(e.filter(x => x.kind === kind).map(x => x.recipient_id));
    const opened = by("email.opened"), clicked = by("email.clicked"), delivered = by("email.delivered");
    const bounced = r.filter(x => x.status === "bounced").length, complained = r.filter(x => x.status === "complained").length;
    const unsub = new Set([...r.filter(x => x.status === "unsubscribed").map(x => x.id), ...e.filter(x => /unsubscrib/.test(x.kind)).map(x => x.recipient_id)]);
    const sentCount = r.filter(x => !["queued", "skipped"].includes(x.status)).length;
    const deliveredCount = Math.max(delivered.size, r.filter(x => x.status === "delivered").length);
    const start = r.map(x => x.sent_at).filter(Boolean).sort()[0];
    const hours = Array.from({ length: 24 }, () => 0);
    if (start) for (const ev of e) if (ev.kind === "email.opened") { const h = Math.floor((new Date(ev.occurred_at).getTime() - new Date(start).getTime()) / 3_600_000); if (h >= 0 && h < 24) hours[h]!++; }
    const peak = hours.indexOf(Math.max(...hours));
    return { total: r.length, sentCount, deliveredCount, opened: opened.size, clicked: clicked.size, bounced, complained, unsub: unsub.size, hours, peak, start, openedSet: opened, clickedSet: clicked };
  }, [data]);

  if (isLoading) return <div className="grid min-h-[50vh] place-items-center"><Loader2 className="size-6 animate-spin text-primary" /></div>;
  if (!camp) return <div className="py-20 text-center"><p className="font-semibold">Campaign not found</p><Button asChild variant="link"><Link to="/campaigns" search={{ type: "email" }}>Back to email campaigns</Link></Button></div>;

  const sentRows = (data?.recipients ?? []).filter(r => r.contact_id && !["queued", "skipped", "bounced", "complained", "unsubscribed", "failed"].includes(r.status));
  const retarget: RetargetSegment[] = [
    { key: "unopened", label: "Didn't open", hint: "Resend with a new subject line", contactIds: sentRows.filter(r => !m.openedSet.has(r.id)).map(r => r.contact_id as string) },
    { key: "opened", label: "Opened, no click", hint: "Interested but didn't act", contactIds: sentRows.filter(r => m.openedSet.has(r.id) && !m.clickedSet.has(r.id)).map(r => r.contact_id as string) },
    { key: "clicked", label: "Clicked", hint: "Your warmest readers", contactIds: sentRows.filter(r => m.clickedSet.has(r.id)).map(r => r.contact_id as string) },
  ];
  const duplicate = async () => {
    const { data: row, error } = await supabase.from("email_campaigns").insert({ name: `${camp.name} (copy)`, subject: camp.subject, body: camp.body, design: camp.design as never, audience_type: camp.audience_type, list_id: camp.list_id, from_name: camp.from_name, status: "draft" }).select("id").single();
    if (error) { toast.error(error.message); return; }
    qc.invalidateQueries({ queryKey: ["email-campaigns"] });
    navigate({ to: "/email/$campaignId", params: { campaignId: row.id } });
  };
  const exportCsv = () => {
    const rows = (data?.recipients ?? []).map(r => ({ email: r.address, status: r.status, opened: m.openedSet.has(r.id) ? "yes" : "no", clicked: m.clickedSet.has(r.id) ? "yes" : "no", sent_at: r.sent_at ?? "", note: r.error ?? "" }));
    download(`${camp.name || "email-campaign"} report.csv`, toCsv(rows, ["email", "status", "opened", "clicked", "sent_at", "note"]));
  };
  const max = Math.max(1, ...m.hours);
  const base = m.deliveredCount || m.sentCount;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-3"><h1 className="text-2xl font-extrabold tracking-tight">{camp.name}</h1><StatusPill tone={statusTone(camp.status)}>{STATUS_LABEL[camp.status] ?? camp.status}</StatusPill></div>
          <p className="mt-1 text-sm text-muted-foreground">{camp.sent_at ? `Sent ${format(new Date(camp.sent_at), "d MMM, HH:mm")}` : m.start ? `Started ${format(new Date(m.start), "d MMM, HH:mm")}` : "Not sent yet"} to {m.total.toLocaleString("en-IN")} contacts · Subject: {camp.subject}</p>
        </div>
        <div className="flex gap-2"><Button variant="outline" onClick={exportCsv} disabled={!data}><Download />Export</Button><RetargetMenu campaignName={camp.name} segments={retarget} onCreated={async (listId, seg) => { const { data: row, error } = await supabase.from("email_campaigns").insert({ name: `${camp.name} · ${seg.label}`, subject: seg.key === "unopened" ? camp.subject : "", body: seg.key === "unopened" ? camp.body : "", design: (seg.key === "unopened" ? camp.design : null) as never, audience_type: "list", list_id: listId, from_name: camp.from_name, status: "draft" }).select("id").single(); if (error) throw error; qc.invalidateQueries({ queryKey: ["email-campaigns"] }); toast.success(seg.key === "unopened" ? "Copied the email for people who didn't open it. Try a new subject line." : `Saved ${new Set(seg.contactIds).size} contacts as a list. Write the follow-up.`); navigate({ to: "/email/$campaignId", params: { campaignId: row.id } }); }} /><Button onClick={duplicate}><Copy />Duplicate</Button></div>
      </div>
      <nav className="page-tabs" aria-label="Report sections">{([["overview", "Overview"], ["links", "Links & click map"], ["recipients", "Recipients"], ["preview", "Email preview"]] as const).map(([v, l]) => <button key={v} type="button" aria-pressed={tab === v} onClick={() => setTab(v)}>{l}</button>)}</nav>

      {loadingData ? <div className="grid min-h-40 place-items-center"><Loader2 className="size-5 animate-spin text-primary" /></div> : <>
        {tab === "overview" && <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Stat label="Delivered" value={pct(m.deliveredCount, m.sentCount)} sub={`${m.deliveredCount.toLocaleString("en-IN")} of ${m.sentCount.toLocaleString("en-IN")}`} />
            <Stat label="Opened" value={pct(m.opened, base)} sub={`${m.opened} unique opens`} />
            <Stat label="Clicked" value={pct(m.clicked, base)} sub={`${m.clicked} unique clicks`} />
            <Stat label="Unsubscribed" value={pct(m.unsub, base)} sub={`${m.unsub} ${m.unsub === 1 ? "person" : "people"}`} />
            <Stat label="Bounced" value={pct(m.bounced, m.sentCount)} sub={`${m.bounced} addresses`} tone={m.bounced / Math.max(1, m.sentCount) > 0.01 ? "warning" : undefined} />
          </div>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
            <Panel className="p-5">
              <div className="flex items-center justify-between"><p className="font-bold">Opens in the first 24 hours</p>{m.opened > 0 && m.start && <p className="text-xs text-muted-foreground">Most opens: {format(new Date(new Date(m.start).getTime() + m.peak * 3_600_000), "HH:00")}–{format(new Date(new Date(m.start).getTime() + (m.peak + 1) * 3_600_000), "HH:00")}</p>}</div>
              {m.opened ? <div className="mt-4 flex h-44 items-end gap-1" role="img" aria-label="Opens per hour">{m.hours.map((h, i) => <div key={i} title={`${h} opens`} className={cn("flex-1 rounded-t", i === m.peak ? "bg-primary" : "bg-primary/35")} style={{ height: `${Math.max(2, (h / max) * 100)}%` }} />)}</div>
                : <p className="py-14 text-center text-sm text-muted-foreground">No opens recorded yet. Opens appear here as people read the email.</p>}
              {m.start && m.opened > 0 && <div className="mt-2 flex justify-between text-[11px] text-muted-foreground">{[0, 6, 12, 18, 23].map(h => <span key={h}>{format(new Date(new Date(m.start!).getTime() + h * 3_600_000), "HH:mm")}</span>)}</div>}
            </Panel>
            <Panel className="p-5"><div className="flex items-center justify-between"><p className="font-bold">Top links</p><span className="text-xs text-muted-foreground">Unique clicks</span></div><LinksList body={camp.body} clicked={m.clicked} /></Panel>
          </div>
          {(m.bounced > 0 || m.unsub > 0 || m.complained > 0) && <p className="flex items-start gap-2 rounded-lg bg-warning-soft px-4 py-3 text-sm text-[#92400E]"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{[m.bounced && `${m.bounced} addresses bounced. They are marked as invalid and will be skipped in future sends.`, m.complained && `${m.complained} people marked it as spam and won't be emailed again.`, m.unsub && `${m.unsub} people unsubscribed and were removed from future email campaigns.`].filter(Boolean).join(" ")}</p>}
        </>}
        {tab === "links" && <Panel className="p-5"><p className="font-bold">Links in this email</p><p className="mt-1 text-sm text-muted-foreground">{m.clicked} people clicked at least one link.</p><LinksList body={camp.body} clicked={m.clicked} full /></Panel>}
        {tab === "recipients" && <Panel className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm"><thead className="border-b bg-muted/40 text-xs text-muted-foreground"><tr>{["Email", "Status", "Opened", "Clicked", "Note"].map(h => <th key={h} className="px-5 py-3 font-semibold">{h}</th>)}</tr></thead>
            <tbody className="divide-y">{(data?.recipients ?? []).slice(0, 500).map(r => <tr key={r.id}><td className="px-5 py-2.5">{r.address}</td><td className="px-5"><StatusPill tone={["bounced", "complained", "failed"].includes(r.status) ? "danger" : r.status === "needs_review" ? "warning" : ["delivered", "sent"].includes(r.status) ? "positive" : "neutral"}>{r.status.replace("_", " ")}</StatusPill></td><td className="px-5">{m.openedSet.has(r.id) ? "Yes" : "—"}</td><td className="px-5">{m.clickedSet.has(r.id) ? "Yes" : "—"}</td><td className="max-w-xs truncate px-5 text-xs text-muted-foreground">{r.error}</td></tr>)}</tbody></table>
          {(data?.recipients.length ?? 0) > 500 && <p className="border-t px-5 py-3 text-xs text-muted-foreground">Showing the first 500. Export to see all {data?.recipients.length.toLocaleString("en-IN")}.</p>}
        </Panel>}
        {tab === "preview" && <Panel className="overflow-hidden"><iframe title="Email as sent" sandbox="" srcDoc={camp.body.replace(/\{\{\s*(first_name|last_name|email|job_title)\s*\}\}/g, "").replace(/\{\{\s*unsubscribe_url\s*\}\}/g, "#")} className="h-[75vh] w-full bg-white" /></Panel>}
      </>}
    </div>
  );
}

/** The links in the email. Per-link click counts need click events that record the link, which the delivery feed doesn't store yet. */
function LinksList({ body, clicked, full }: { body: string; clicked: number; full?: boolean }) {
  const links = [...new Set([...body.matchAll(/href="(https?:\/\/[^"]+)"/g)].map(m => m[1]!.replace(/&amp;/g, "&").replace(/[?&]utm_[^&]+/g, "")))];
  if (!links.length) return <p className="py-10 text-center text-sm text-muted-foreground">This email has no links.</p>;
  return <>
    <ul className="mt-3 divide-y">{links.slice(0, full ? 50 : 5).map(l => <li key={l} className="flex items-center gap-2 py-2.5 text-sm"><Link2 className="size-4 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1 truncate">{l.replace(/^https?:\/\/(www\.)?/, "")}</span></li>)}</ul>
    <p className="mt-2 text-xs text-muted-foreground">{clicked} unique clicks across all links. Clicks per link start counting once link tracking is recorded for each click.</p>
  </>;
}
