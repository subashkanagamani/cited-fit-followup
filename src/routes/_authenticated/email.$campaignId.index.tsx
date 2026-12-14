import { useState, type ReactNode } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { format } from "date-fns";
import { CalendarClock, Check, Clock, Eye, Globe, Loader2, Send, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusPill, useSender } from "@/components/campaigns/CampaignUi";
import { renderEmail, type Design } from "@/components/crm/EmailBuilder";
import { useRows } from "@/lib/crm-data";
import { STATUS_LABEL, statusTone, setupSteps, useAudienceCount, useEmailCampaign, preheaderOf, settingOf, type EmailCampaign } from "@/lib/email-campaign";
import { sendCampaignBatch } from "@/lib/integrations.functions";
import { scheduleEmailCampaign, cancelEmailSchedule } from "@/lib/email-campaigns.functions";
import { pageHead } from "@/lib/page-head";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/email/$campaignId/")({
  head: () => pageHead("Email campaign", "Set up the sender, recipients, subject and design, then schedule or send."),
  component: EmailSetup,
});

type Edit = null | "new" | "recipients" | "subject" | "settings" | "schedule" | "send";

function EmailSetup() {
  const { campaignId } = Route.useParams();
  const isNew = campaignId === "new";
  const { data: camp, isLoading } = useEmailCampaign(campaignId);
  const sender = useSender(camp ? settingOf(camp, "from_email") : undefined);
  const [edit, setEdit] = useState<Edit>(null);
  const { steps, done, ready } = setupSteps(camp ?? null, sender);
  const { data: audience } = useAudienceCount(camp);
  const { data: lists = [] } = useRows("contact_lists");
  const list = lists.find(l => l.id === camp?.list_id);
  const locked = !!camp && !["draft", "scheduled"].includes(camp.status);

  if (!isNew && isLoading) return <div className="grid min-h-[50vh] place-items-center"><Loader2 className="size-6 animate-spin text-primary" /></div>;
  if (!isNew && !camp) return <div className="py-20 text-center"><p className="font-semibold">Campaign not found</p><Button asChild variant="link"><Link to="/campaigns" search={{ type: "email" }}>Back to email campaigns</Link></Button></div>;

  const audienceLine = !camp ? "" : `${camp.audience_type === "list" ? `${list?.name ?? "Contact list"} (${(audience?.total ?? 0).toLocaleString("en-IN")})` : `All contacts (${(audience?.total ?? 0).toLocaleString("en-IN")})`} · only people who opted in to email · ${(audience?.eligible ?? 0).toLocaleString("en-IN")} will receive it`;

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-3"><h1 className="break-words text-2xl font-extrabold tracking-tight">{camp?.name || "New email newsletter"}</h1>{camp && <StatusPill tone={statusTone(camp.status)} dot={camp.status !== "draft"}>{STATUS_LABEL[camp.status] ?? camp.status}</StatusPill>}</div>
          <p className="mt-1 text-sm text-muted-foreground">{camp?.status === "scheduled" && camp.scheduled_at ? `Scheduled for ${format(new Date(camp.scheduled_at), "EEE d MMM, HH:mm")} · ` : ""}{done} of 4 steps done{ready ? " · ready to send" : " · saved automatically"}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {camp && steps.design ? <Button variant="outline" asChild><Link to="/email/$campaignId/preview" params={{ campaignId: camp.id }}><Eye />Preview & test</Link></Button> : <Button variant="outline" disabled><Eye />Preview & test</Button>}
          {camp?.status === "scheduled" ? <CancelSchedule campaign={camp} /> : <Button variant="outline" disabled={!ready || locked} onClick={() => setEdit("schedule")}><Clock />Schedule</Button>}
          <Button disabled={!ready || locked || camp?.status === "scheduled"} onClick={() => setEdit("send")}><Send />Send</Button>
        </div>
      </div>

      <StepRow done={steps.sender} title="Sender" line={sender.email ? `${camp?.from_name || sender.name || "Your company"} · ${sender.email}${sender.verified ? "" : " · domain not verified yet"}` : "Choose the address this email comes from"}
        action={<div className="flex flex-wrap justify-end gap-2">{camp && !locked && sender.all.filter(x => x.verified).length > 1 && <SenderPicker campaign={camp} current={sender.email ?? ""} options={sender.all.filter(x => x.verified)} />}<Button variant="outline" asChild><Link to="/email-accounts" search={{ tab: "domains" }}>{sender.all.length ? "Manage senders" : "Add a sender"}</Link></Button></div>} />
      <StepRow done={steps.recipients} title="Recipients" line={camp ? audienceLine : "Who should get this email"}
        action={<Button variant="outline" disabled={!camp || locked} onClick={() => setEdit("recipients")}>Edit recipients</Button>} />
      <StepRow done={steps.subject} title="Subject" line={camp?.subject ? `${camp.subject}${preheaderOf(camp) ? ` · Preview text: ${preheaderOf(camp)}` : ""}` : "What's the subject of this email?"}
        action={<Button variant="outline" disabled={!camp || locked} onClick={() => setEdit("subject")}>{camp?.subject ? "Edit subject" : "Add subject"}</Button>} />
      <StepRow done={steps.design} title="Design" line={steps.design ? `${camp?.design?.blocks?.length ? `${camp.design.blocks.length} blocks` : "Simple email"} · last edited ${camp ? format(new Date(camp.updated_at), "d MMM, HH:mm") : ""}` : "Create the content of your email"} muted={!steps.design}
        action={camp && !locked ? <Button variant={steps.design ? "outline" : "default"} asChild><Link to="/email/$campaignId/design" params={{ campaignId: camp.id }}>{steps.design ? "Edit design" : "Start designing"}</Link></Button> : <Button disabled>Start designing</Button>} />
      <StepRow optional title="Additional settings" line={camp ? [camp.from_name && `Sender name: ${camp.from_name}`, settingOf(camp, "reply_to") && `Reply-to: ${settingOf(camp, "reply_to")}`, settingOf(camp, "utm") === "on" && "Google Analytics tracking on"].filter(Boolean).join(" · ") || "Sender name, reply-to address, Google Analytics link tracking" : "Sender name, reply-to address, Google Analytics link tracking"}
        action={<Button variant="outline" disabled={!camp || locked} onClick={() => setEdit("settings")}>Edit settings</Button>} />

      {!ready && <p className="flex items-center gap-2 rounded-lg bg-warning-soft px-4 py-3 text-sm font-medium text-[#B45309]"><Clock className="size-4" />Schedule and Send unlock when all 4 steps have a green tick.</p>}
      {locked && camp && <p className="flex items-center gap-2 rounded-lg bg-accent px-4 py-3 text-sm text-accent-foreground">This campaign is {STATUS_LABEL[camp.status]?.toLowerCase() ?? camp.status}. <Link to="/email/$campaignId/report" params={{ campaignId: camp.id }} className="font-semibold underline">See the report</Link></p>}

      {isNew && <NewCampaignDialog onClose={() => setEdit(null)} />}
      {camp && edit === "recipients" && <RecipientsDialog campaign={camp} onClose={() => setEdit(null)} />}
      {camp && edit === "subject" && <SubjectDialog campaign={camp} onClose={() => setEdit(null)} />}
      {camp && edit === "settings" && <SettingsDialog campaign={camp} onClose={() => setEdit(null)} />}
      {camp && (edit === "schedule" || edit === "send") && <ScheduleDialog initial={edit === "send" ? "now" : "later"} campaign={camp} eligible={audience?.eligible ?? 0} sender={`${camp.from_name || sender.name || ""} ${sender.email ? `<${sender.email}>` : ""}`.trim()} onClose={() => setEdit(null)} />}
    </div>
  );
}

function StepRow({ done, optional, muted, title, line, action }: { done?: boolean; optional?: boolean; muted?: boolean; title: string; line: string; action: ReactNode }) {
  return (
    <section className="flex flex-wrap items-center gap-4 rounded-xl border bg-card px-5 py-4 sm:flex-nowrap">
      {optional ? <span className="grid size-7 shrink-0 place-items-center"><span className="size-1.5 rounded-full border-2 border-muted-foreground" /></span>
        : <span className={cn("grid size-7 shrink-0 place-items-center rounded-full", done ? "bg-success text-white" : "border-2 border-border")}>{done && <Check className="size-4" strokeWidth={3} />}</span>}
      <div className="min-w-0 flex-1"><p className="font-bold">{title}</p><p className={cn("mt-0.5 break-words text-sm", muted ? "text-muted-foreground/80" : "text-muted-foreground")}>{line}</p></div>
      <div className="shrink-0">{action}</div>
    </section>
  );
}

const refresh = (qc: ReturnType<typeof useQueryClient>, id?: string) => { qc.invalidateQueries({ queryKey: ["email-campaign", id] }); qc.invalidateQueries({ queryKey: ["email-campaigns"] }); };

/** A new campaign is only saved when the person clicks Create, so closing this leaves no empty draft behind. */
function NewCampaignDialog({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: lists = [] } = useRows("contact_lists");
  const [name, setName] = useState("");
  const [audience, setAudience] = useState("all_contacts");
  const [listId, setListId] = useState("");
  const [busy, setBusy] = useState(false);
  const create = async () => {
    setBusy(true);
    const { data, error } = await supabase.from("email_campaigns").insert({ name: name.trim(), audience_type: audience, list_id: audience === "list" ? listId : null, status: "draft", subject: "", body: "" }).select("id").single();
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    refresh(qc);
    navigate({ to: "/email/$campaignId", params: { campaignId: data.id }, replace: true });
  };
  return (
    <Dialog open onOpenChange={o => { if (!o) { onClose(); navigate({ to: "/campaigns", search: { type: "email" } }); } }}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Create an email newsletter</DialogTitle><DialogDescription>One designed email to a whole list — a newsletter, an offer or an announcement.</DialogDescription></DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5"><Label htmlFor="cname">Campaign name (only you see this)</Label><Input id="cname" autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="e.g. December newsletter" /></div>
          <AudienceFields audience={audience} setAudience={setAudience} listId={listId} setListId={setListId} lists={lists} />
        </div>
        <DialogFooter><Button variant="outline" onClick={() => { onClose(); navigate({ to: "/campaigns", search: { type: "email" } }); }}>Cancel</Button><Button disabled={busy || !name.trim() || (audience === "list" && !listId)} onClick={create}>{busy && <Loader2 className="animate-spin" />}Create campaign</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AudienceFields({ audience, setAudience, listId, setListId, lists }: { audience: string; setAudience: (v: string) => void; listId: string; setListId: (v: string) => void; lists: { id: string; name: string; contact_ids?: string[] }[] }) {
  return (
    <div className="space-y-2">
      <Label>Who should get it?</Label>
      <div className="grid gap-2 sm:grid-cols-2">
        {[["list", "A contact list", "Pick one of your lists"], ["all_contacts", "All contacts", "Everyone who opted in to email"]].map(([v, t, d]) => (
          <button key={v} type="button" onClick={() => setAudience(v!)} className={cn("rounded-lg border p-3 text-left", audience === v ? "border-primary bg-accent ring-1 ring-primary" : "hover:bg-muted/50")}><p className="text-sm font-semibold">{t}</p><p className="text-xs text-muted-foreground">{d}</p></button>
        ))}
      </div>
      {audience === "list" && <Select value={listId} onValueChange={setListId}><SelectTrigger aria-label="Contact list"><SelectValue placeholder="Choose a list" /></SelectTrigger><SelectContent>{lists.map(l => <SelectItem key={l.id} value={l.id}>{l.name} ({l.contact_ids?.length ?? 0})</SelectItem>)}</SelectContent></Select>}
      <p className="text-xs text-muted-foreground">People who unsubscribed, bounced or never opted in to email are left out automatically.</p>
    </div>
  );
}

function RecipientsDialog({ campaign, onClose }: { campaign: EmailCampaign; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: lists = [] } = useRows("contact_lists");
  const [audience, setAudience] = useState(campaign.audience_type);
  const [listId, setListId] = useState(campaign.list_id ?? "");
  const save = async () => {
    const { error } = await supabase.from("email_campaigns").update({ audience_type: audience, list_id: audience === "list" ? listId : null }).eq("id", campaign.id);
    if (error) { toast.error(error.message); return; }
    refresh(qc, campaign.id); onClose();
  };
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-lg"><DialogHeader><DialogTitle>Recipients</DialogTitle></DialogHeader>
        <AudienceFields audience={audience} setAudience={setAudience} listId={listId} setListId={setListId} lists={lists} />
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={audience === "list" && !listId} onClick={save}>Save</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const TAGS = ["first_name", "last_name", "job_title"];

function SubjectDialog({ campaign, onClose }: { campaign: EmailCampaign; onClose: () => void }) {
  const qc = useQueryClient();
  const [subject, setSubject] = useState(campaign.subject);
  const [pre, setPre] = useState(preheaderOf(campaign));
  const save = async () => {
    const design: Design | null = campaign.design ? { ...campaign.design, settings: { ...campaign.design.settings, preheader: pre } } : (pre ? { version: 1, settings: { preheader: pre }, blocks: [] } : null);
    const values: Record<string, unknown> = { subject: subject.trim(), design };
    if (campaign.design?.blocks?.length && design) values["body"] = renderEmail(design);
    const { error } = await supabase.from("email_campaigns").update(values as never).eq("id", campaign.id);
    if (error) { toast.error(error.message); return; }
    refresh(qc, campaign.id); onClose();
  };
  const len = subject.length;
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-lg"><DialogHeader><DialogTitle>Subject</DialogTitle><DialogDescription>What people see in their inbox before they open the email.</DialogDescription></DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5"><Label htmlFor="subj">Subject line</Label><Input id="subj" value={subject} onChange={e => setSubject(e.target.value)} placeholder="Is your business showing up in ChatGPT answers?" />
            <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex gap-1">{TAGS.map(t => <button key={t} type="button" className="rounded border px-1.5 py-0.5 text-[11px] hover:bg-muted" onClick={() => setSubject(s => `${s}{{${t}}}`)}>{`{{${t}}}`}</button>)}</div><span className={cn("text-xs", len > 60 ? "text-[#B45309]" : "text-muted-foreground")}>{len} characters{len > 60 ? " · may be cut off on mobile" : ""}</span></div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="pre">Preview text</Label><Input id="pre" value={pre} onChange={e => setPre(e.target.value)} placeholder="3 quick checks for December" /><p className="text-xs text-muted-foreground">Shown after the subject in most inboxes.</p></div>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!subject.trim()} onClick={save}>Save</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SenderPicker({ campaign, current, options }: { campaign: EmailCampaign; current: string; options: { email: string; name: string }[] }) {
  const qc = useQueryClient();
  const choose = async (email: string) => {
    const design: Design = { version: 1, blocks: [], ...(campaign.design ?? {}), settings: { ...(campaign.design?.settings ?? {}), from_email: email } };
    const { error } = await supabase.from("email_campaigns").update({ design } as never).eq("id", campaign.id);
    if (error) { toast.error(error.message); return; }
    refresh(qc, campaign.id); toast.success(`Sends from ${email}`);
  };
  return (
    <select aria-label="Sender" value={current} onChange={e => void choose(e.target.value)} className="h-9 max-w-[16rem] rounded-md border border-input bg-background px-2 text-sm">
      {options.map(o => <option key={o.email} value={o.email}>{o.name ? `${o.name} · ${o.email}` : o.email}</option>)}
    </select>
  );
}

function SettingsDialog({ campaign, onClose }: { campaign: EmailCampaign; onClose: () => void }) {
  const qc = useQueryClient();
  const [fromName, setFromName] = useState(campaign.from_name ?? "");
  const [replyTo, setReplyTo] = useState(settingOf(campaign, "reply_to"));
  const [utm, setUtm] = useState(settingOf(campaign, "utm") === "on");
  const validReply = !replyTo || /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(replyTo);
  const save = async () => {
    const design: Design = { version: 1, blocks: [], ...(campaign.design ?? {}), settings: { ...(campaign.design?.settings ?? {}), reply_to: replyTo.trim(), utm: utm ? "on" : "off", utm_campaign: campaign.name } };
    const values: Record<string, unknown> = { from_name: fromName.trim(), design };
    if (design.blocks.length) values["body"] = renderEmail(design);
    const { error } = await supabase.from("email_campaigns").update(values as never).eq("id", campaign.id);
    if (error) { toast.error(error.message); return; }
    refresh(qc, campaign.id); onClose();
  };
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-lg"><DialogHeader><DialogTitle>Additional settings</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5"><Label htmlFor="fn">Sender name</Label><Input id="fn" value={fromName} onChange={e => setFromName(e.target.value)} placeholder="Padma from RevCapturer" /><p className="text-xs text-muted-foreground">Leave empty to use the name set on your sender domain.</p></div>
          <div className="space-y-1.5"><Label htmlFor="rt">Reply-to address</Label><Input id="rt" type="email" value={replyTo} onChange={e => setReplyTo(e.target.value)} placeholder="Replies go to your sender address" />{!validReply && <p className="text-xs text-destructive">Enter a full email address.</p>}</div>
          <label className="flex items-start justify-between gap-4 rounded-lg border p-3"><span><span className="block text-sm font-semibold">Google Analytics tracking</span><span className="block text-xs text-muted-foreground">Adds utm_source=revologic, utm_medium=email and the campaign name to every link.</span></span><Switch checked={utm} onCheckedChange={setUtm} /></label>
          <p className="text-xs text-muted-foreground">Every email has an unsubscribe link in its footer; people who use it are removed from future email campaigns automatically.</p>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={!validReply} onClick={save}>Save</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const ZONES = [["Asia/Kolkata", "India (IST)"], ["Asia/Dubai", "Dubai (GST)"], ["Europe/London", "London"], ["America/New_York", "New York"], ["America/Los_Angeles", "Los Angeles"], ["Asia/Singapore", "Singapore"], ["Australia/Sydney", "Sydney"]] as const;

/** Converts a wall-clock date and time in a time zone to a UTC timestamp. */
function zonedToUtc(date: string, time: string, zone: string) {
  const [y, m, d] = date.split("-").map(Number); const [h, min] = time.split(":").map(Number);
  const guess = Date.UTC(y!, m! - 1, d!, h!, min!);
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(guess)).map(p => [p.type, p.value]));
  const asZone = Date.UTC(+parts["year"]!, +parts["month"]! - 1, +parts["day"]!, +parts["hour"]!, +parts["minute"]!);
  return new Date(guess - (asZone - guess));
}

function ScheduleDialog({ initial, campaign, eligible, sender, onClose }: { initial: "now" | "later"; campaign: EmailCampaign; eligible: number; sender: string; onClose: () => void }) {
  const qc = useQueryClient();
  const send = useServerFn(sendCampaignBatch);
  const schedule = useServerFn(scheduleEmailCampaign);
  const tomorrow = new Date(Date.now() + 86_400_000);
  const [mode, setMode] = useState<"now" | "later">(initial);
  const [date, setDate] = useState(format(tomorrow, "yyyy-MM-dd"));
  const [time, setTime] = useState("10:30");
  const [zone, setZone] = useState<string>(Intl.DateTimeFormat().resolvedOptions().timeZone === "Asia/Calcutta" ? "Asia/Kolkata" : ZONES.some(z => z[0] === Intl.DateTimeFormat().resolvedOptions().timeZone) ? Intl.DateTimeFormat().resolvedOptions().timeZone : "Asia/Kolkata");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const go = async () => {
    setBusy(true);
    try {
      if (mode === "later") {
        await schedule({ data: { campaignId: campaign.id, sendAt: zonedToUtc(date, time, zone).toISOString() } });
        toast.success(`Scheduled for ${format(new Date(`${date}T${time}`), "EEE d MMM")} at ${time}`);
        refresh(qc, campaign.id); onClose(); return;
      }
      setProgress({ done: 0, total: 0 });
      for (let i = 0; i < 1000; i++) {
        const r = await send({ data: { channel: "email", campaignId: campaign.id } });
        setProgress({ done: r.total - r.remaining, total: r.total });
        if (!r.remaining) { if (r.failed) toast.warning(`${r.total - r.failed} sent, ${r.failed} need a look. ${r.lastError ?? ""}`); else toast.success(`Sent to ${r.total} contacts`); break; }
      }
      refresh(qc, campaign.id); onClose();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); setProgress(null); }
  };

  return (
    <Dialog open onOpenChange={o => !o && !busy && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>When should it go out?</DialogTitle></DialogHeader>
        <div className="space-y-2.5">
          <Option active={mode === "now"} onClick={() => setMode("now")} title="Send now" sub={`Goes to ${eligible.toLocaleString("en-IN")} contacts immediately`} />
          <Option active={mode === "later"} onClick={() => setMode("later")} title="Schedule for a specific time" sub="Pick the day and time in your time zone">
            {mode === "later" && <div className="mt-3 flex flex-wrap gap-2" onClick={e => e.stopPropagation()}>
              <div className="relative"><CalendarClock className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" /><Input type="date" aria-label="Date" className="w-40 pl-8" value={date} min={format(new Date(), "yyyy-MM-dd")} onChange={e => setDate(e.target.value)} /></div>
              <div className="relative"><Clock className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" /><Input type="time" aria-label="Time" className="w-28 pl-8" value={time} onChange={e => setTime(e.target.value)} /></div>
              <Select value={zone} onValueChange={setZone}><SelectTrigger className="w-40" aria-label="Time zone"><Globe className="size-4 text-muted-foreground" /><SelectValue /></SelectTrigger><SelectContent>{ZONES.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select>
            </div>}
          </Option>
          <Option disabled title="Send at the best time for each contact" sub="Uses each person's past opening times — available once this list has opened a few of your emails" icon={<Sparkles className="size-4" />} />
          <div className="rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground"><p>To {eligible.toLocaleString("en-IN")} contacts · from {sender || "your sender address"}</p><p className="mt-0.5 truncate">Subject: {campaign.subject}</p></div>
          {progress && <div><p className="mb-1.5 text-sm">Sending… {progress.done} of {progress.total || "?"}</p><Progress value={progress.total ? (progress.done / progress.total) * 100 : 5} /><p className="mt-1 text-xs text-muted-foreground">Keep this window open until it finishes.</p></div>}
        </div>
        <DialogFooter><Button variant="outline" disabled={busy} onClick={onClose}>Cancel</Button><Button disabled={busy || !eligible || (mode === "later" && (!date || !time))} onClick={go}>{busy ? <Loader2 className="animate-spin" /> : mode === "later" ? <Clock /> : <Send />}{mode === "later" ? "Schedule campaign" : "Send now"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Option({ active, disabled, onClick, title, sub, icon, children }: { active?: boolean; disabled?: boolean; onClick?: () => void; title: string; sub: string; icon?: ReactNode; children?: ReactNode }) {
  return (
    <div role="radio" aria-checked={!!active} aria-disabled={disabled} tabIndex={disabled ? -1 : 0} onClick={disabled ? undefined : onClick} onKeyDown={e => { if (!disabled && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onClick?.(); } }}
      className={cn("rounded-xl border p-3.5", active ? "border-primary ring-1 ring-primary" : "", disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:bg-muted/40")}>
      <div className="flex items-start gap-3"><span className={cn("mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border-2", active ? "border-primary" : "border-border")}>{active && <span className="size-2 rounded-full bg-primary" />}</span>
        <div className="min-w-0 flex-1"><p className="flex items-center gap-1.5 text-sm font-semibold">{icon}{title}</p><p className="text-xs text-muted-foreground">{sub}</p>{children}</div></div>
    </div>
  );
}

function CancelSchedule({ campaign }: { campaign: EmailCampaign }) {
  const qc = useQueryClient();
  const cancel = useServerFn(cancelEmailSchedule);
  const [busy, setBusy] = useState(false);
  return <Button variant="outline" disabled={busy} onClick={async () => { setBusy(true); try { await cancel({ data: { campaignId: campaign.id } }); toast.success("Schedule cancelled — back to draft"); refresh(qc, campaign.id); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } }}><Clock />Cancel schedule</Button>;
}
