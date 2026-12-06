import { useMemo } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { AlertTriangle, Check, CheckCheck, Copy, Download, Inbox, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { RetargetMenu, type RetargetSegment } from "@/components/campaigns/RetargetMenu";
import { Panel, Stat, StatusPill } from "@/components/campaigns/CampaignUi";
import { pct } from "@/lib/email-campaign";
import { download, toCsv } from "@/lib/csv";
import { fullName } from "@/lib/crm-data";
import { initials } from "@/lib/dates";
import { pageHead } from "@/lib/page-head";

export const Route = createFileRoute("/_authenticated/whatsapp/broadcast/$broadcastId/report")({
  head: () => pageHead("WhatsApp broadcast report", "Delivery, reads, replies and failures for one WhatsApp broadcast."),
  component: BroadcastReport,
});

type R = { id: string; address: string; status: string; error: string | null; contact_id: string | null; sent_at: string | null };
const mask = (a: string) => a.length > 6 ? `+${a.slice(0, 2)} ${a.slice(2, 4)}••• ••${a.slice(-3)}` : a;

function BroadcastReport() {
  const { broadcastId } = Route.useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: camp, isLoading } = useQuery({ queryKey: ["wa-broadcast", broadcastId], queryFn: async () => (await supabase.from("whatsapp_campaigns").select("*").eq("id", broadcastId).maybeSingle()).data });
  const { data, isLoading: loading } = useQuery({
    queryKey: ["wa-report", broadcastId], enabled: !!camp,
    queryFn: async () => {
      const rs: R[] = [];
      for (let from = 0; from < 50_000; from += 1000) { const { data } = await supabase.from("campaign_recipients").select("id, address, status, error, contact_id, sent_at").eq("campaign_id", broadcastId).order("created_at").range(from, from + 999); rs.push(...((data ?? []) as R[])); if ((data ?? []).length < 1000) break; }
      const ids = [...new Set(rs.map(r => r.contact_id).filter(Boolean))] as string[];
      const people = new Map<string, { first_name: string; last_name: string | null }>();
      for (let i = 0; i < Math.min(ids.length, 2000); i += 200) { const { data } = await supabase.from("contacts").select("id, first_name, last_name").in("id", ids.slice(i, i + 200)); for (const c of data ?? []) people.set(c.id, c); }
      const start = rs.map(r => r.sent_at).filter(Boolean).sort()[0] ?? camp!.sent_at ?? camp!.created_at;
      const { data: inbound } = await supabase.from("whatsapp_messages").select("address, body, created_at").eq("direction", "inbound").gte("created_at", start).order("created_at").limit(5000);
      const firstReply = new Map<string, string>();
      for (const m of inbound ?? []) if (!firstReply.has(m.address)) firstReply.set(m.address, m.body);
      return { rs, people, firstReply };
    },
  });
  const m = useMemo(() => {
    const rs = data?.rs ?? [];
    const sent = rs.filter(r => !["queued", "skipped"].includes(r.status)).length;
    const read = rs.filter(r => ["read", "replied"].includes(r.status)).length;
    const delivered = rs.filter(r => ["delivered", "read", "replied"].includes(r.status)).length;
    const failedRows = rs.filter(r => ["failed", "needs_review"].includes(r.status));
    const replied = rs.filter(r => r.status === "replied");
    const replyText = (r: R) => (data?.firstReply.get(r.address) ?? "").trim();
    const yes = replied.filter(r => /^(yes|y|ok|sure|call|interested|book)/i.test(replyText(r))).length;
    const no = replied.filter(r => /not interested|^stop|^no\b|unsubscribe/i.test(replyText(r))).length;
    const reasons = new Map<string, number>();
    for (const r of failedRows) { const k = (r.error ?? "Couldn't be delivered").replace(/\s*\(.*\)$/, ""); reasons.set(k, (reasons.get(k) ?? 0) + 1); }
    return { total: rs.length, sent, read, delivered, failed: failedRows.length, replied: replied.length, yes, no, other: replied.length - yes - no, reasons: [...reasons.entries()].sort((a, b) => b[1] - a[1]) };
  }, [data]);

  if (isLoading) return <div className="grid min-h-[50vh] place-items-center"><Loader2 className="size-6 animate-spin text-primary" /></div>;
  if (!camp) return <div className="py-20 text-center"><p className="font-semibold">Broadcast not found</p><Button asChild variant="link"><Link to="/whatsapp" search={{ tab: "broadcasts" }}>Back to WhatsApp</Link></Button></div>;
  const ids = (statuses: string[]) => (data?.rs ?? []).filter(r => statuses.includes(r.status) && r.contact_id).map(r => r.contact_id as string);
  const retarget: RetargetSegment[] = [
    { key: "read", label: "Read, no reply", hint: "Opened your message but didn't answer", contactIds: ids(["read"]) },
    { key: "delivered", label: "Delivered, not read", hint: "Got it but haven't opened it yet", contactIds: ids(["delivered"]) },
    { key: "noreply", label: "Didn't reply", hint: "Everyone who got it and hasn't replied", contactIds: ids(["sent", "delivered", "read"]) },
    { key: "replied", label: "Replied", hint: "Everyone who answered", contactIds: ids(["replied"]) },
    { key: "failed", label: "Failed", hint: "Not delivered; try again with another template", contactIds: ids(["failed"]) },
  ];
  const duplicate = async () => {
    const { data: row, error } = await supabase.from("whatsapp_campaigns").insert({ name: `${camp.name} (copy)`, template_name: camp.template_name, template_language: camp.template_language, audience_type: camp.audience_type, list_id: camp.list_id, message: camp.message, status: "draft" }).select("id").single();
    if (error) { toast.error(error.message); return; }
    qc.invalidateQueries({ queryKey: ["wa-broadcasts"] }); navigate({ to: "/whatsapp/broadcast/$broadcastId", params: { broadcastId: row.id }, search: { step: 1 } });
  };
  const exportCsv = () => download(`${camp.name} report.csv`, toCsv((data?.rs ?? []).map(r => ({ name: r.contact_id ? fullName(data?.people.get(r.contact_id) ?? {}) : "", number: r.address, status: r.status, reply: data?.firstReply.get(r.address) ?? "", note: r.error ?? "" })), ["name", "number", "status", "reply", "note"]));
  const bar = (n: number) => <div className="mt-1.5 h-1.5 rounded-full bg-muted"><div className="h-full rounded-full bg-success" style={{ width: `${m.replied ? Math.max(3, (n / m.replied) * 100) : 0}%` }} /></div>;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-3"><h1 className="text-2xl font-extrabold tracking-tight">{camp.name}</h1><StatusPill tone={camp.status === "sent" ? "positive" : "info"}>{camp.status === "sent" ? "Sent" : camp.status}</StatusPill></div>
          <p className="mt-1 text-sm text-muted-foreground">WhatsApp broadcast · {camp.template_name} · {camp.sent_at ? `sent ${format(new Date(camp.sent_at), "EEE d MMM, HH:mm")}` : "sending"} to {m.total.toLocaleString("en-IN")} contacts</p></div>
        <div className="flex gap-2"><Button variant="outline" onClick={exportCsv} disabled={!data}><Download />Export</Button><RetargetMenu campaignName={camp.name} segments={retarget} onCreated={async (listId, seg) => { const { data: row, error } = await supabase.from("whatsapp_campaigns").insert({ name: `${camp.name} · ${seg.label}`, template_name: camp.template_name, template_language: camp.template_language, audience_type: "list", list_id: listId, message: camp.message, status: "draft" }).select("id").single(); if (error) throw error; qc.invalidateQueries({ queryKey: ["wa-broadcasts"] }); toast.success(`Saved ${new Set(seg.contactIds).size} contacts as a list. Pick the follow-up template.`); navigate({ to: "/whatsapp/broadcast/$broadcastId", params: { broadcastId: row.id } }); }} /><Button onClick={duplicate}><Copy />Duplicate</Button></div>
      </div>
      {loading ? <div className="grid min-h-40 place-items-center"><Loader2 className="size-5 animate-spin text-primary" /></div> : <>
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <Stat label="Sent" value={m.sent.toLocaleString("en-IN")} sub="to opted-in contacts" />
          <Stat label="Delivered" value={pct(m.delivered, m.sent)} sub={`${m.delivered} messages`} />
          <Stat label="Read" value={pct(m.read, m.delivered)} sub={`${m.read} of ${m.delivered} delivered`} />
          <Stat label="Replied" value={pct(m.replied, m.delivered)} sub={`${m.replied} of ${m.delivered} delivered`} />
          <Stat label="Failed" value={m.failed.toLocaleString("en-IN")} sub="see reasons below" tone={m.failed ? "danger" : undefined} />
        </div>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
          <Panel className="p-5">
            <div className="flex items-center justify-between"><p className="font-bold">{m.replied} {m.replied === 1 ? "reply" : "replies"}</p><Button size="sm" asChild><Link to="/inbox"><Inbox />Open in inbox</Link></Button></div>
            <ul className="mt-4 space-y-3 text-sm">{([["Replied “YES” or asked for a call", m.yes], ["Said not interested or STOP", m.no], ["Other questions", m.other]] as const).map(([l, n]) => <li key={l}><div className="flex justify-between"><span>{l}</span><b>{n}</b></div>{bar(n)}</li>)}</ul>
            <p className="mt-4 rounded-lg bg-success-soft px-3 py-2 text-xs text-success">Replies open a free 24-hour chat window. Answer them in the inbox before it closes.</p>
          </Panel>
          <Panel className="p-5">
            <p className="flex items-center gap-2 font-bold"><AlertTriangle className="size-4 text-destructive" />Why {m.failed} failed</p>
            {m.reasons.length ? <ul className="mt-3 space-y-3 text-sm">{m.reasons.slice(0, 5).map(([reason, n]) => <li key={reason} className="flex justify-between gap-3"><span>{reason}</span><b className="text-destructive">{n}</b></li>)}</ul> : <p className="mt-3 text-sm text-muted-foreground">Nothing failed.</p>}
          </Panel>
        </div>
        <Panel className="overflow-x-auto">
          <div className="flex items-center justify-between border-b px-5 py-3"><p className="font-bold">Recipients</p><p className="text-xs text-muted-foreground">Delivered ✓ · Read ✓✓ in blue</p></div>
          <table className="w-full min-w-[640px] text-left text-sm"><tbody className="divide-y">{(data?.rs ?? []).slice(0, 300).map(r => { const p = r.contact_id ? data?.people.get(r.contact_id) : undefined; const name = p ? fullName(p) : r.address; const reply = data?.firstReply.get(r.address); return (
            <tr key={r.id}><td className="px-5 py-2.5"><div className="flex items-center gap-2.5"><span className="grid size-7 place-items-center rounded-full bg-muted text-[11px] font-bold">{initials(name)}</span>{name}</div></td><td className="px-5 font-mono text-xs text-muted-foreground">{mask(r.address)}</td>
              <td className="px-5">{["read", "replied"].includes(r.status) ? <span className="inline-flex items-center gap-1 text-[#0B7FD4]"><CheckCheck className="size-4" />Read</span> : r.status === "delivered" ? <span className="inline-flex items-center gap-1 text-muted-foreground"><Check className="size-4" />Delivered</span> : ["failed", "needs_review"].includes(r.status) ? <span className="inline-flex items-center gap-1 text-destructive"><X className="size-4" />Failed</span> : <span className="text-muted-foreground">{r.status}</span>}</td>
              <td className="max-w-xs truncate px-5 text-muted-foreground">{reply ? `Replied “${reply}”` : r.error ?? "—"}</td></tr>); })}</tbody></table>
        </Panel>
      </>}
    </div>
  );
}
