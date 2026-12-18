import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Check, Loader2, Monitor, Pencil, Send, Smartphone, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FocusBar, Panel, useSender } from "@/components/campaigns/CampaignUi";
import { useEmailCampaign, preheaderOf } from "@/lib/email-campaign";
import { listTestRecipients, sendEmailTest } from "@/lib/email-campaigns.functions";
import { checkDeliverability } from "@/lib/deliverability";
import { fullName, useRows } from "@/lib/crm-data";
import { initials } from "@/lib/dates";
import { pageHead } from "@/lib/page-head";
import { cn } from "@/lib/utils";
import { fillMergeTags, MERGE_FIELDS } from "@/lib/merge-tags";

export const Route = createFileRoute("/_authenticated/email/$campaignId/preview")({
  head: () => pageHead("Preview & test", "See the email as recipients will, send yourself a test and run the pre-send checks."),
  component: PreviewTest,
});

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function PreviewTest() {
  const { campaignId } = Route.useParams();
  const { data: camp, isLoading } = useEmailCampaign(campaignId);
  const sender = useSender(camp?.design?.settings?.["from_email"]);
  const sendTest = useServerFn(sendEmailTest);
  const [device, setDevice] = useState<"desktop" | "mobile">("mobile");
  const { data: team = [] } = useQuery({ queryKey: ["test-recipients"], queryFn: () => listTestRecipients() });
  const [to, setTo] = useState<string[] | null>(null);
  const chosen = to ?? team.slice(0, 2).map(t => t.email);
  const { data: contacts = [] } = useRows("contacts", "created_at");
  const [contactId, setContactId] = useState<string>("");
  const contact = contacts.find(c => c.id === contactId);
  const [busy, setBusy] = useState(false);

  const companyName = useRows("companies", "name", { enabled: !!contact?.company_id }).data?.find((co) => co.id === contact?.company_id)?.name as string | undefined;
  // With no contact picked, show sample values so every field is visible.
  const fields = !contact ? Object.fromEntries(MERGE_FIELDS.map(f => [f.key, f.sample])) as Record<string, string> : { first_name: contact?.first_name ?? "", last_name: contact?.last_name ?? "", email: contact?.email ?? "", job_title: contact?.job_title ?? "", city: contact?.city ?? "", company: companyName ?? "" } as Record<string, string>;
  const fill = (s: string, html: boolean) => fillMergeTags(s, fields, html ? esc : undefined);
  const isHtml = !!camp && /^\s*<(!doctype|html)/i.test(camp.body);
  const html = !camp ? "" : (isHtml ? fill(camp.body, true) : `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;padding:24px;color:#374151">${esc(fill(camp.body, false)).replace(/\n/g, "<br>")}</div>`).replace(/\{\{\s*unsubscribe_url\s*\}\}/g, "#");

  const checks = useMemo(() => {
    if (!camp) return [];
    const links = [...camp.body.matchAll(/href="([^"]+)"/g)].map(m => m[1]!).filter(h => !/unsubscribe_url|^#|^mailto:/.test(h));
    const badLinks = links.filter(h => !/^https?:\/\/[^\s]+\.[^\s]+/.test(h) || /^https?:\/\/$/.test(h));
    const imgs = [...camp.body.matchAll(/<img\b[^>]*>/g)].map(m => m[0]);
    const placeholder = imgs.some(i => /placehold\.co/.test(i));
    const subjectLen = camp.subject.length;
    const d = checkDeliverability(camp.subject, camp.body, { marketing: true });
    return [
      { ok: subjectLen > 0 && subjectLen <= 60, label: subjectLen ? `Subject is ${subjectLen} characters${subjectLen <= 60 ? ": fits on mobile" : ": may be cut off on mobile"}` : "Subject is empty" },
      { ok: !!preheaderOf(camp), label: preheaderOf(camp) ? "Preview text is set" : "No preview text: inboxes will show the first line instead" },
      { ok: !badLinks.length, label: badLinks.length ? `${badLinks.length} of ${links.length} links are incomplete` : `${links.length} ${links.length === 1 ? "link" : "links"} look complete` },
      { ok: /unsubscribe_url/.test(camp.body), label: /unsubscribe_url/.test(camp.body) ? "Unsubscribe link is in the footer" : "No unsubscribe link: add a Footer block" },
      { ok: sender.verified, label: sender.email ? `Sender domain ${sender.email.split("@")[1]} is ${sender.verified ? "verified" : "not verified yet"}` : "No sender address yet" },
      { ok: !placeholder, label: placeholder ? "Some images are still placeholders: replace them with your own" : "Images are your own" },
      ...d.issues.filter(i => i.severity !== "low").slice(0, 2).map(i => ({ ok: false, label: i.message })),
    ];
  }, [camp, sender.email, sender.verified]);
  const passed = checks.filter(c => c.ok).length;

  if (isLoading) return <div className="grid min-h-screen place-items-center"><Loader2 className="size-6 animate-spin text-primary" /></div>;
  if (!camp) return <div className="py-20 text-center"><p className="font-semibold">Campaign not found</p><Button asChild variant="link"><Link to="/campaigns" search={{ type: "email" }}>Back to email campaigns</Link></Button></div>;
  const fromName = camp.from_name || sender.name || "You";

  const send = async () => {
    setBusy(true);
    try { const r = await sendTest({ data: { campaignId: camp.id, to: chosen, contactId: contactId || null } }); toast.success(`Test sent to ${r.sent.join(", ")}`); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <FocusBar back={{ to: "/email/$campaignId", params: { campaignId: camp.id } }} eyebrow={camp.name} title="Preview & test">
        <div className="hidden rounded-lg border p-0.5 sm:flex">{([["desktop", Monitor, "Desktop"], ["mobile", Smartphone, "Mobile"]] as const).map(([d, Icon, l]) => <button key={d} type="button" aria-pressed={device === d} onClick={() => setDevice(d)} className={cn("flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm", device === d ? "bg-muted font-semibold" : "text-muted-foreground")}><Icon className="size-4" />{l}</button>)}</div>
        {["draft", "scheduled"].includes(camp.status) && <Button variant="outline" asChild><Link to="/email/$campaignId/design" params={{ campaignId: camp.id }}><Pencil />Back to editor</Link></Button>}
        <Button asChild><Link to="/email/$campaignId" params={{ campaignId: camp.id }}>Looks good, continue</Link></Button>
      </FocusBar>
      <div className="grid flex-1 gap-6 p-6 lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="flex flex-col items-center gap-3">
          <div className="flex w-full max-w-md items-start gap-3 rounded-xl border bg-card p-3 shadow-sm">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-sm font-bold text-primary">{initials(fromName).slice(0, 1)}</span>
            <div className="min-w-0"><p className="truncate text-sm font-semibold">{fromName}</p><p className="truncate text-sm">{fill(camp.subject, false) || "No subject yet"}</p><p className="truncate text-xs text-muted-foreground">{preheaderOf(camp) || "—"}</p></div>
          </div>
          <p className="text-xs text-muted-foreground">How it looks in an inbox</p>
          {device === "mobile"
            ? <div className="rounded-[40px] border-[10px] border-[#0F172A] bg-[#0F172A] shadow-xl"><iframe title="Email on a phone" sandbox="" srcDoc={html} className="h-[640px] w-[360px] rounded-[30px] bg-white" /></div>
            : <div className="w-full max-w-4xl overflow-hidden rounded-xl border bg-card shadow-sm"><div className="flex gap-1.5 border-b px-3 py-2">{[0, 1, 2].map(i => <span key={i} className="size-2.5 rounded-full bg-muted-foreground/30" />)}</div><iframe title="Email on a desktop" sandbox="" srcDoc={html} className="h-[720px] w-full bg-white" /></div>}
        </div>
        <div className="space-y-4">
          <Panel className="space-y-3 p-5">
            <p className="font-bold">Send a test email</p>
            <div className="flex min-h-11 flex-wrap gap-1.5 rounded-lg border p-2">
              {chosen.map(e => <span key={e} className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs font-medium">{e}<button type="button" aria-label={`Remove ${e}`} onClick={() => setTo(chosen.filter(x => x !== e))}><X className="size-3" /></button></span>)}
              <Select value="" onValueChange={v => setTo([...chosen, v].slice(0, 5))}><SelectTrigger className="h-7 w-auto border-0 px-2 text-xs shadow-none" aria-label="Add a teammate"><SelectValue placeholder="+ Add teammate" /></SelectTrigger><SelectContent>{team.filter(t => !chosen.includes(t.email)).map(t => <SelectItem key={t.email} value={t.email}>{t.name ? `${t.name} · ${t.email}` : t.email}</SelectItem>)}</SelectContent></Select>
            </div>
            <p className="text-xs text-muted-foreground">Tests go to people in your workspace, up to 5 at a time.</p>
            <Select value={contactId || "sample"} onValueChange={v => setContactId(v === "sample" ? "" : v)}><SelectTrigger aria-label="Fill personal fields as"><span className="truncate text-sm">Fill personal fields as: <b>{contact ? fullName(contact) : "a sample contact"}</b></span></SelectTrigger><SelectContent><SelectItem value="sample">A sample contact (“there”)</SelectItem>{contacts.slice(0, 200).map(c => <SelectItem key={c.id} value={c.id}>{fullName(c)}{c.company_name ? ` · ${c.company_name}` : ""}</SelectItem>)}</SelectContent></Select>
            <Button className="w-full" disabled={busy || !chosen.length || !sender.email} onClick={send}>{busy ? <Loader2 className="animate-spin" /> : <Send />}Send test</Button>
          </Panel>
          <Panel className="p-5">
            <div className="flex items-center justify-between"><p className="font-bold">Pre-send checks</p><span className={cn("text-xs font-semibold", passed === checks.length ? "text-success" : "text-[#B45309]")}>{passed} passed · {checks.length - passed} to fix</span></div>
            <ul className="mt-3 space-y-2">{checks.map(c => <li key={c.label} className="flex items-start gap-2 text-sm">{c.ok ? <Check className="mt-0.5 size-4 shrink-0 text-success" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0 text-[#D97706]" />}<span>{c.label}</span></li>)}</ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}
