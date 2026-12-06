import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { format } from "date-fns";
import { AlertTriangle, Ban, CalendarClock, Check, CheckCircle2, Clock, Globe, Image as ImageIcon, Info, Link2, Loader2, MessageCircle, PhoneOff, Send, Upload, Users } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FocusBar, Panel, Stepper, StatusPill } from "@/components/campaigns/CampaignUi";
import { CATEGORY_LABEL, PhonePreview, fillVars, languageName, useWaAccount, useWaTemplates, variableCount, type WaTemplate } from "@/components/campaigns/WhatsappUi";
import { sendCampaignBatch } from "@/lib/integrations.functions";
import { cancelWhatsappSchedule, scheduleWhatsappBroadcast, sendWhatsappTest } from "@/lib/whatsapp-broadcast.functions";
import { fullName, useRows } from "@/lib/crm-data";
import { pageHead } from "@/lib/page-head";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/whatsapp/broadcast/$broadcastId/")({
  validateSearch: (s: Record<string, unknown>): { step?: number; template?: string } => ({ ...(typeof s["step"] === "number" ? { step: s["step"] } : {}), ...(typeof s["template"] === "string" ? { template: s["template"] } : {}) }),
  head: () => pageHead("New WhatsApp broadcast", "Send an approved WhatsApp template to contacts who opted in."),
  component: BroadcastWizard,
});

const STEPS = ["Template", "Audience", "Personalise", "Schedule & send"];
const FIELDS: [string, string][] = [["first_name", "First name"], ["last_name", "Last name"], ["company", "Company"], ["job_title", "Job title"], ["city", "City"], ["custom", "Same text for everyone"]];
type Param = { field: string; fallback: string; value?: string };
type Plan = { params: Param[]; header?: { type: string; link: string } };
type Person = { id: string; first_name: string; last_name: string | null; mobile: string | null; whatsapp_opt_in: boolean; do_not_contact: boolean; job_title: string | null; city: string | null; company_id: string | null; company?: string };

const parsePlan = (m: string | null | undefined): Plan => { try { const j = JSON.parse(m ?? ""); if (j && Array.isArray(j.params)) return j as Plan; } catch { /* legacy or empty */ } return { params: [] }; };
const digits = (s: string | null) => (s ?? "").replace(/\D/g, "");
const validNumber = (s: string | null) => { const d = digits(s); return d.length >= 10 && d.length <= 15; };

function useBroadcast(id: string) {
  return useQuery({ queryKey: ["wa-broadcast", id], enabled: id !== "new", queryFn: async () => { const { data, error } = await supabase.from("whatsapp_campaigns").select("*").eq("id", id).maybeSingle(); if (error) throw error; return data; } });
}

/** Everyone in the chosen audience with the fields needed to count eligibility and fill variables. */
function useAudience(audience: string, listId: string | null) {
  return useQuery({
    queryKey: ["wa-audience", audience, listId],
    enabled: audience !== "list" || !!listId,
    queryFn: async () => {
      const cols = "id, first_name, last_name, mobile, whatsapp_opt_in, do_not_contact, job_title, city, company_id";
      let people: Person[] = [];
      if (audience === "list") {
        const { data: list } = await supabase.from("contact_lists").select("contact_ids").eq("id", listId!).maybeSingle();
        const ids: string[] = list?.contact_ids ?? [];
        for (let i = 0; i < ids.length; i += 200) { const { data } = await supabase.from("contacts").select(cols).eq("status", "active").in("id", ids.slice(i, i + 200)); people.push(...((data ?? []) as Person[])); }
      } else {
        for (let from = 0; from < 10_000; from += 1000) { const { data } = await supabase.from("contacts").select(cols).eq("status", "active").range(from, from + 999); people.push(...((data ?? []) as Person[])); if ((data ?? []).length < 1000) break; }
      }
      const companyIds = [...new Set(people.map(p => p.company_id).filter(Boolean))] as string[];
      const names = new Map<string, string>();
      for (let i = 0; i < companyIds.length; i += 200) { const { data } = await supabase.from("companies").select("id, name").in("id", companyIds.slice(i, i + 200)); for (const c of data ?? []) names.set(c.id, c.name); }
      people = people.map(p => ({ ...p, company: p.company_id ? names.get(p.company_id) ?? "" : "" }));
      const { data: stops } = await supabase.from("whatsapp_messages").select("address").eq("direction", "inbound").ilike("body", "stop%").limit(2000);
      const stopped = new Set((stops ?? []).map(s => digits(s.address)));
      const groups = { receive: [] as Person[], noOptIn: 0, invalid: 0, stopped: 0 };
      for (const p of people) {
        if (!p.mobile || !validNumber(p.mobile)) { groups.invalid++; continue; }
        if (stopped.has(digits(p.mobile))) { groups.stopped++; continue; }
        if (!p.whatsapp_opt_in || p.do_not_contact) { groups.noOptIn++; continue; }
        groups.receive.push(p);
      }
      return { total: people.length, ...groups };
    },
  });
}

function BroadcastWizard() {
  const { broadcastId } = Route.useParams();
  const { step: stepParam, template: preset } = Route.useSearch();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const isNew = broadcastId === "new";
  const { data: camp, isLoading } = useBroadcast(broadcastId);
  const { data: account } = useWaAccount();
  const { data: templates = [], isLoading: loadingTemplates } = useWaTemplates(!!account?.connected);
  const approved = templates.filter(t => t.status === "APPROVED");
  const step = isNew ? 0 : Math.min(3, Math.max(0, stepParam ?? 1));
  const go = (s: number, id = broadcastId) => navigate({ to: "/whatsapp/broadcast/$broadcastId", params: { broadcastId: id }, search: { step: s }, replace: id !== broadcastId });

  const [tplKey, setTplKey] = useState(preset ?? "");
  const [audience, setAudience] = useState("list");
  const [listId, setListId] = useState<string | null>(null);
  const [plan, setPlan] = useState<Plan>({ params: [] });
  const [name, setName] = useState("");
  const [previewId, setPreviewId] = useState("");
  useEffect(() => {
    if (!camp) return;
    setTplKey(camp.template_name ? `${camp.template_name}|${camp.template_language}` : ""); setAudience(camp.audience_type || "list"); setListId(camp.list_id); setPlan(parsePlan(camp.message)); setName(camp.name);
  }, [camp]);
  const template = templates.find(t => `${t.name}|${t.language}` === tplKey) ?? null;
  const nVars = template ? variableCount(template.body) : 0;
  useEffect(() => { if (template && plan.params.length !== nVars) setPlan(p => ({ ...p, params: Array.from({ length: nVars }, (_, i) => p.params[i] ?? { field: i === 0 ? "first_name" : i === 1 ? "company" : "custom", fallback: i === 0 ? "there" : i === 1 ? "your business" : "" }) })); }, [template, nVars]); // eslint-disable-line react-hooks/exhaustive-deps
  const { data: aud } = useAudience(audience, listId);
  const preview = aud?.receive.find(p => p.id === previewId) ?? aud?.receive[0];
  const valueFor = (p: Person | undefined, prm: Param) => { if (prm.field === "custom") return prm.value || prm.fallback; const v = p ? (prm.field === "company" ? p.company : (p as unknown as Record<string, string | null>)[prm.field]) : ""; return (v ?? "").toString().trim() || prm.fallback; };
  const previewBody = template ? fillVars(template.body, plan.params.map(prm => valueFor(preview, prm))) : "";
  const locked = !!camp && !["draft", "scheduled"].includes(camp.status);

  const save = async (values: Record<string, unknown>) => {
    const { error } = await supabase.from("whatsapp_campaigns").update(values as never).eq("id", broadcastId).in("status", ["draft", "scheduled"]);
    if (error) { toast.error(error.message); return false; }
    qc.invalidateQueries({ queryKey: ["wa-broadcast", broadcastId] }); qc.invalidateQueries({ queryKey: ["wa-broadcasts"] }); return true;
  };
  const next = async () => {
    if (step === 0) {
      if (!template) return;
      if (isNew) {
        const { data, error } = await supabase.from("whatsapp_campaigns").insert({ name: `${template.name.replace(/_/g, " ")} broadcast`, template_name: template.name, template_language: template.language, audience_type: "list", status: "draft", message: "" }).select("id").single();
        if (error) { toast.error(error.message); return; }
        qc.invalidateQueries({ queryKey: ["wa-broadcasts"] }); go(1, data.id); return;
      }
      if (await save({ template_name: template.name, template_language: template.language })) go(1);
    } else if (step === 1) { if (await save({ audience_type: audience, list_id: audience === "list" ? listId : null })) go(2); }
    else if (step === 2) { if (await save({ message: JSON.stringify(plan) })) go(3); }
  };
  const canContinue = step === 0 ? !!template : step === 1 ? (audience !== "list" || !!listId) && !!aud?.receive.length : step === 2 ? plan.params.every(p => p.field !== "custom" ? !!p.fallback.trim() : !!(p.value || p.fallback).trim()) && (!template?.header?.format || !["IMAGE", "VIDEO", "DOCUMENT"].includes(template.header.format) || /^https:\/\//.test(plan.header?.link ?? "")) : true;

  if (!isNew && isLoading) return <div className="grid min-h-screen place-items-center"><Loader2 className="size-6 animate-spin text-primary" /></div>;
  if (!isNew && !camp) return <div className="py-20 text-center"><p className="font-semibold">Broadcast not found</p><Button asChild variant="link"><Link to="/campaigns" search={{ type: "whatsapp" }}>Back to WhatsApp</Link></Button></div>;
  if (locked && camp) return <div className="py-20 text-center"><p className="font-semibold">This broadcast has already gone out.</p><Button asChild variant="link"><Link to="/whatsapp/broadcast/$broadcastId/report" params={{ broadcastId: camp.id }}>See the report</Link></Button></div>;

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <FocusBar back={{ to: "/campaigns", search: { type: "whatsapp" } }} eyebrow="New WhatsApp broadcast" title={camp?.name || "Untitled broadcast"}>
        <Stepper steps={STEPS} current={step} />
        {step > 0 && <Button variant="outline" onClick={() => go(step - 1)}>Back</Button>}
        {step < 3 && <Button className="bg-[#16A34A] hover:bg-[#15803D]" disabled={!canContinue} onClick={next}>Continue to {STEPS[step + 1]}</Button>}
      </FocusBar>
      <div className={cn("grid flex-1 gap-6 p-6", step < 3 && "lg:grid-cols-[minmax(0,1fr)_320px]")}>
        <div className="min-w-0 space-y-4">
          {step > 0 && template && <Panel className="flex items-center gap-3 p-4"><span className="grid size-9 place-items-center rounded-lg bg-success-soft text-success"><MessageCircle className="size-4" /></span><div className="min-w-0 flex-1"><p className="truncate font-mono text-sm font-semibold">{template.name}</p><p className="truncate text-xs text-muted-foreground">{CATEGORY_LABEL[template.category] ?? template.category} · {languageName(template.language)}{template.header?.format && template.header.format !== "TEXT" ? ` · ${template.header.format.toLowerCase()} header` : ""} · {nVars} {nVars === 1 ? "variable" : "variables"} · {template.buttons.length} buttons</p></div><StatusPill tone="positive">Approved</StatusPill><Button variant="link" className="h-auto p-0" onClick={() => go(0)}>Change</Button></Panel>}

          {step === 0 && <TemplateStep templates={approved} loading={loadingTemplates} selected={tplKey} onSelect={setTplKey} />}
          {step === 1 && <AudienceStep audience={audience} setAudience={setAudience} listId={listId} setListId={setListId} aud={aud} dailyLimit={account?.connected ? account.dailyLimit ?? null : null} />}
          {step === 2 && template && <PersonaliseStep template={template} plan={plan} setPlan={setPlan} people={aud?.receive ?? []} />}
          {step === 3 && camp && template && <ScheduleStep campaign={camp} name={name} setName={setName} eligible={aud?.receive.length ?? 0} template={template} previewContact={preview} />}
        </div>
        {step < 3 && <aside className="space-y-3">
          <div className="flex items-center justify-between"><p className="text-xs font-semibold text-muted-foreground">Preview</p>{step === 2 && (aud?.receive.length ?? 0) > 0 && <Select value={preview?.id ?? ""} onValueChange={setPreviewId}><SelectTrigger className="h-8 w-48 text-xs" aria-label="Preview as"><span className="truncate">Preview as {preview ? fullName(preview) : ""}</span></SelectTrigger><SelectContent>{aud!.receive.slice(0, 100).map(p => <SelectItem key={p.id} value={p.id}>{fullName(p)}</SelectItem>)}</SelectContent></Select>}</div>
          <PhonePreview className="mx-auto" business={account?.connected && account.name ? account.name : "Your business"} header={template?.header ?? null} body={step === 2 ? previewBody : template?.body ?? ""} footer={template?.footer ?? ""} buttons={template?.buttons ?? []} />
          {step === 1 && aud && account?.connected && account.dailyLimit ? <p className={cn("flex items-center gap-1.5 text-xs", aud.receive.length <= account.dailyLimit ? "text-success" : "text-[#B45309]")}>{aud.receive.length <= account.dailyLimit ? <CheckCircle2 className="size-3.5" /> : <AlertTriangle className="size-3.5" />}{aud.receive.length.toLocaleString("en-IN")} is {aud.receive.length <= account.dailyLimit ? "within" : "over"} your daily limit of {account.dailyLimit.toLocaleString("en-IN")} people.</p> : null}
        </aside>}
      </div>
    </div>
  );
}

function TemplateStep({ templates, loading, selected, onSelect }: { templates: WaTemplate[]; loading: boolean; selected: string; onSelect: (k: string) => void }) {
  if (loading) return <div className="grid min-h-40 place-items-center"><Loader2 className="size-5 animate-spin text-primary" /></div>;
  return (
    <Panel className="p-5">
      <div className="flex items-center justify-between"><p className="font-bold">Choose an approved template</p><Button variant="link" className="h-auto p-0" asChild><Link to="/whatsapp/templates/$templateId" params={{ templateId: "new" }}>New template</Link></Button></div>
      <p className="mt-1 text-sm text-muted-foreground">The first message to a contact must be a template Meta has approved.</p>
      <div role="radiogroup" className="mt-4 grid gap-3 md:grid-cols-2">
        {templates.map(t => { const k = `${t.name}|${t.language}`; return (
          <button key={k} type="button" role="radio" aria-checked={selected === k} onClick={() => onSelect(k)} className={cn("rounded-xl border p-4 text-left", selected === k ? "border-primary ring-2 ring-primary" : "hover:border-primary/40")}>
            <div className="flex items-center justify-between gap-2"><p className="truncate font-mono text-sm font-semibold">{t.name}</p><span className="shrink-0 text-xs text-muted-foreground">{CATEGORY_LABEL[t.category] ?? t.category} · {languageName(t.language)}</span></div>
            <p className="mt-2 line-clamp-3 text-xs text-muted-foreground">{t.body}</p>
          </button>
        ); })}
        {!templates.length && <p className="col-span-full py-10 text-center text-sm text-muted-foreground">No approved templates yet. Create one and submit it to Meta — approval usually takes minutes.</p>}
      </div>
    </Panel>
  );
}

function AudienceStep({ audience, setAudience, listId, setListId, aud, dailyLimit }: { audience: string; setAudience: (v: string) => void; listId: string | null; setListId: (v: string) => void; aud: { total: number; receive: Person[]; noOptIn: number; invalid: number; stopped: number } | undefined; dailyLimit: number | null }) {
  const { data: lists = [] } = useRows("contact_lists");
  const rows: [string, number, typeof Check, string][] = aud ? [["Will receive the broadcast", aud.receive.length, Check, "text-success"], ["No WhatsApp opt-in recorded", aud.noOptIn, Ban, "text-muted-foreground"], ["Invalid or missing mobile number", aud.invalid, PhoneOff, "text-[#D97706]"], ["Replied STOP before", aud.stopped, Ban, "text-destructive"]] : [];
  return <>
    <Panel className="space-y-4 p-5">
      <p className="font-bold">Who should get this?</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <button type="button" onClick={() => { if (audience !== "list" && audience !== "all_contacts") setAudience("list"); }} className="flex items-start gap-3 rounded-xl border border-primary p-3.5 text-left ring-1 ring-primary"><Users className="mt-0.5 size-4 text-primary" /><span><span className="block text-sm font-semibold">Contacts in RevoLogic</span><span className="block text-xs text-muted-foreground">Lists or all contacts</span></span></button>
        <Link to="/imports" className="flex items-start gap-3 rounded-xl border p-3.5 text-left hover:bg-muted/40"><Upload className="mt-0.5 size-4 text-muted-foreground" /><span><span className="block text-sm font-semibold">Upload a CSV</span><span className="block text-xs text-muted-foreground">Import it as a list first (name + phone with country code), then pick it here</span></span></Link>
      </div>
      <div className="divide-y rounded-xl border">
        <label className="flex cursor-pointer items-center gap-3 px-4 py-3"><input type="radio" name="aud" checked={audience === "all_contacts"} onChange={() => setAudience("all_contacts")} className="accent-[var(--primary)]" /><span className="flex-1 text-sm font-medium">All contacts</span></label>
        {lists.map(l => <label key={l.id} className="flex cursor-pointer items-center gap-3 px-4 py-3"><input type="radio" name="aud" checked={audience === "list" && listId === l.id} onChange={() => { setAudience("list"); setListId(l.id); }} className="accent-[var(--primary)]" /><span className="flex-1 truncate text-sm font-medium">{l.name}</span><span className="text-xs text-muted-foreground">{(l.contact_ids?.length ?? 0).toLocaleString("en-IN")} contacts</span></label>)}
      </div>
    </Panel>
    {(audience !== "list" || listId) && <Panel className="p-5">
      <p className="font-bold">Only people who opted in get WhatsApp messages</p>
      {!aud ? <div className="grid min-h-24 place-items-center"><Loader2 className="size-5 animate-spin text-primary" /></div> : <ul className="mt-3 divide-y">{rows.map(([l, n, Icon, tone]) => <li key={l} className="flex items-center gap-3 py-2.5 text-sm"><Icon className={cn("size-4", tone)} /><span className="flex-1">{l}</span><b className={tone}>{n.toLocaleString("en-IN")}</b></li>)}</ul>}
      {aud && !aud.receive.length && <p className="mt-2 text-xs text-[#B45309]">Nobody in this audience can receive WhatsApp messages yet. Record opt-ins on the contacts first.</p>}
      {aud && dailyLimit && aud.receive.length > dailyLimit && <p className="mt-2 text-xs text-[#B45309]">Meta will only deliver to {dailyLimit.toLocaleString("en-IN")} new people today; the rest fail and can be resent tomorrow.</p>}
    </Panel>}
  </>;
}

function PersonaliseStep({ template, plan, setPlan, people }: { template: WaTemplate; plan: Plan; setPlan: (p: Plan) => void; people: Person[] }) {
  const media = template.header?.format && ["IMAGE", "VIDEO", "DOCUMENT"].includes(template.header.format) ? template.header.format.toLowerCase() : null;
  const missing = (field: string) => field === "custom" ? 0 : people.filter(p => !((field === "company" ? p.company : (p as unknown as Record<string, string | null>)[field]) ?? "").toString().trim()).length;
  const set = (i: number, patch: Partial<Param>) => setPlan({ ...plan, params: plan.params.map((p, j) => j === i ? { ...p, ...patch } : p) });
  return <>
    <Panel className="p-5">
      <p className="font-bold">Fill the variables</p>
      <p className="mt-1 text-sm text-muted-foreground">Pick a contact field for each one. The fallback is used when the field is empty.</p>
      {!plan.params.length && <p className="mt-4 text-sm text-muted-foreground">This template has no variables — everyone gets the same message.</p>}
      <div className="mt-4 space-y-3">{plan.params.map((p, i) => { const gap = missing(p.field); return (
        <div key={i} className="flex flex-wrap items-center gap-3">
          <span className="w-12 font-mono text-sm font-semibold text-primary">{`{{${i + 1}}}`}</span>
          <Select value={p.field} onValueChange={v => set(i, { field: v })}><SelectTrigger className="w-52"><SelectValue /></SelectTrigger><SelectContent>{FIELDS.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select>
          {p.field === "custom" ? <Input className="w-56" value={p.value ?? ""} onChange={e => set(i, { value: e.target.value })} placeholder="Text everyone sees" /> : <div className="space-y-0.5"><Label className="text-[11px] text-muted-foreground">Fallback</Label><Input className="h-8 w-44" value={p.fallback} onChange={e => set(i, { fallback: e.target.value })} placeholder="there" /></div>}
          {p.field !== "custom" && <span className={cn("text-xs", gap ? "text-[#B45309]" : "text-success")}>{gap ? `${gap} have no ${FIELDS.find(f => f[0] === p.field)?.[1].toLowerCase()}: they will see “${p.fallback || "…"}”` : `All ${people.length.toLocaleString("en-IN")} have one`}</span>}
        </div>
      ); })}</div>
    </Panel>
    {(media || template.buttons.length > 0) && <Panel className="space-y-3 p-5">
      <p className="font-bold">Header and buttons</p>
      {media && <div className="flex flex-wrap items-center gap-3"><span className="grid size-9 place-items-center rounded-lg bg-muted"><ImageIcon className="size-4" /></span><div className="min-w-0 flex-1"><p className="text-sm font-medium">Header {media}: a public https link everyone gets</p><Input className="mt-1.5" value={plan.header?.link ?? ""} onChange={e => setPlan({ ...plan, header: { type: media, link: e.target.value.trim() } })} placeholder={`https://yoursite.com/${media === "image" ? "banner.png" : media === "video" ? "intro.mp4" : "brochure.pdf"}`} /></div></div>}
      {template.buttons.map((b, i) => <div key={i} className="flex items-center gap-3 text-sm"><span className="grid size-9 place-items-center rounded-lg bg-muted"><Link2 className="size-4" /></span><div className="min-w-0"><p className="font-medium">“{b.text}” {b.type === "URL" ? "button" : b.type === "PHONE_NUMBER" ? "call button" : "quick reply"}</p><p className="truncate text-xs text-muted-foreground">{b.url ?? b.phone_number ?? "Opens a free 24-hour chat window when tapped"}</p></div></div>)}
    </Panel>}
  </>;
}

const ZONES = [["Asia/Kolkata", "India (IST)"], ["Asia/Dubai", "Dubai (GST)"], ["Europe/London", "London"], ["America/New_York", "New York"], ["Asia/Singapore", "Singapore"]] as const;
function zonedToUtc(date: string, time: string, zone: string) {
  const [y, m, d] = date.split("-").map(Number); const [h, min] = time.split(":").map(Number);
  const guess = Date.UTC(y!, m! - 1, d!, h!, min!);
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(guess)).map(p => [p.type, p.value]));
  return new Date(guess - (Date.UTC(+parts["year"]!, +parts["month"]! - 1, +parts["day"]!, +parts["hour"]!, +parts["minute"]!) - guess));
}

function ScheduleStep({ campaign, name, setName, eligible, template, previewContact }: { campaign: { id: string; status: string; scheduled_at: string | null; name: string }; name: string; setName: (v: string) => void; eligible: number; template: WaTemplate; previewContact: Person | undefined }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const send = useServerFn(sendCampaignBatch);
  const schedule = useServerFn(scheduleWhatsappBroadcast);
  const cancel = useServerFn(cancelWhatsappSchedule);
  const test = useServerFn(sendWhatsappTest);
  const [mode, setMode] = useState<"now" | "later">(campaign.status === "scheduled" ? "later" : "later");
  const [date, setDate] = useState(campaign.scheduled_at ? format(new Date(campaign.scheduled_at), "yyyy-MM-dd") : format(new Date(Date.now() + 86_400_000), "yyyy-MM-dd"));
  const [time, setTime] = useState(campaign.scheduled_at ? format(new Date(campaign.scheduled_at), "HH:mm") : "11:00");
  const [zone, setZone] = useState<string>("Asia/Kolkata");
  const [testTo, setTestTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const { data: rate } = useQuery({ queryKey: ["wa-rate"], queryFn: async () => (await supabase.from("outreach_cost_rates").select("unit_micros").eq("category", "whatsapp").maybeSingle()).data?.unit_micros ?? null });
  const estimate = useMemo(() => (rate ? (rate / 1_000_000) * eligible : null), [rate, eligible]);

  const saveName = async () => { if (name.trim() && name !== campaign.name) { await supabase.from("whatsapp_campaigns").update({ name: name.trim() }).eq("id", campaign.id); qc.invalidateQueries({ queryKey: ["wa-broadcast", campaign.id] }); } };
  const go = async () => {
    setBusy(true);
    try {
      await saveName();
      if (mode === "later") { await schedule({ data: { campaignId: campaign.id, sendAt: zonedToUtc(date, time, zone).toISOString() } }); toast.success(`Scheduled for ${format(new Date(`${date}T${time}`), "EEE d MMM")} at ${time}`); qc.invalidateQueries(); navigate({ to: "/campaigns", search: { type: "whatsapp" } }); return; }
      if (!confirm(`Send this template to ${eligible.toLocaleString("en-IN")} people now?`)) return;
      setProgress({ done: 0, total: 0 });
      for (let i = 0; i < 2000; i++) { const r = await send({ data: { channel: "whatsapp", campaignId: campaign.id } }); setProgress({ done: r.total - r.remaining, total: r.total }); if (!r.remaining) { if (r.failed) toast.warning(`${r.total - r.failed} sent, ${r.failed} need a look. ${r.lastError ?? ""}`); else toast.success(`Sent to ${r.total} people`); break; } }
      qc.invalidateQueries(); navigate({ to: "/whatsapp/broadcast/$broadcastId/report", params: { broadcastId: campaign.id } });
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); setProgress(null); }
  };

  return (
    <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-4">
        <Panel className="space-y-1.5 p-5"><Label htmlFor="bname">Broadcast name (only you see this)</Label><Input id="bname" value={name} onChange={e => setName(e.target.value)} onBlur={saveName} /></Panel>
        <Panel className="space-y-3 p-5">
          <p className="font-bold">When to send</p>
          {([["now", "Send now", "Starts within a minute"], ["later", "Schedule", "Send at a set time"]] as const).map(([v, t, d]) => (
            <div key={v} role="radio" aria-checked={mode === v} tabIndex={0} onClick={() => setMode(v)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") setMode(v); }} className={cn("cursor-pointer rounded-xl border p-3.5", mode === v && "border-primary ring-1 ring-primary")}>
              <div className="flex items-start gap-3"><span className={cn("mt-0.5 grid size-4 place-items-center rounded-full border-2", mode === v ? "border-primary" : "border-border")}>{mode === v && <span className="size-2 rounded-full bg-primary" />}</span><div><p className="text-sm font-semibold">{t}</p><p className="text-xs text-muted-foreground">{d}</p>
                {v === "later" && mode === "later" && <div className="mt-3 flex flex-wrap gap-2" onClick={e => e.stopPropagation()}>
                  <div className="relative"><CalendarClock className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" /><Input type="date" aria-label="Date" className="w-40 pl-8" value={date} min={format(new Date(), "yyyy-MM-dd")} onChange={e => setDate(e.target.value)} /></div>
                  <div className="relative"><Clock className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" /><Input type="time" aria-label="Time" className="w-28 pl-8" value={time} onChange={e => setTime(e.target.value)} /></div>
                  <Select value={zone} onValueChange={setZone}><SelectTrigger className="w-40" aria-label="Time zone"><Globe className="size-4 text-muted-foreground" /><SelectValue /></SelectTrigger><SelectContent>{ZONES.map(([z, l]) => <SelectItem key={z} value={z}>{l}</SelectItem>)}</SelectContent></Select>
                </div>}</div></div>
            </div>
          ))}
          {progress && <div><p className="mb-1.5 text-sm">Sending… {progress.done} of {progress.total || "?"}</p><Progress value={progress.total ? (progress.done / progress.total) * 100 : 5} /><p className="mt-1 text-xs text-muted-foreground">Keep this window open until it finishes.</p></div>}
        </Panel>
        <Panel className="flex flex-wrap items-center gap-3 p-5">
          <Send className="size-4 text-success" />
          <div className="min-w-0 flex-1"><p className="text-sm font-semibold">Send a test to yourself first</p><p className="text-xs text-muted-foreground">Uses {previewContact ? `${fullName(previewContact)}'s` : "sample"} details</p></div>
          <Input className="w-48" value={testTo} onChange={e => setTestTo(e.target.value)} placeholder="+91 98450 12345" aria-label="Your WhatsApp number" />
          <Button variant="outline" disabled={busy || !/^\+?[\d\s]{8,18}$/.test(testTo)} onClick={async () => { setBusy(true); try { await test({ data: { campaignId: campaign.id, to: testTo.replace(/\s/g, ""), contactId: previewContact?.id ?? null } }); toast.success("Test sent — check your WhatsApp"); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } }}>Send test</Button>
        </Panel>
        <div className="flex justify-end gap-2">
          {campaign.status === "scheduled" && <Button variant="outline" disabled={busy} onClick={async () => { setBusy(true); try { await cancel({ data: { campaignId: campaign.id } }); toast.success("Schedule cancelled"); qc.invalidateQueries(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } }}>Cancel schedule</Button>}
          <Button className="bg-[#16A34A] hover:bg-[#15803D]" disabled={busy || !eligible} onClick={go}>{busy ? <Loader2 className="animate-spin" /> : mode === "later" ? <Clock /> : <Send />}{mode === "later" ? "Schedule broadcast" : "Send now"}</Button>
        </div>
      </div>
      <div className="space-y-4">
        <Panel className="p-5">
          <p className="flex items-center gap-2 text-sm font-bold"><MessageCircle className="size-4 text-success" />Estimated Meta charges</p>
          <p className="mt-2 text-3xl font-extrabold">{estimate != null ? `₹${Math.round(estimate).toLocaleString("en-IN")}` : "—"}</p>
          <dl className="mt-3 space-y-1.5 text-sm">
            <div className="flex justify-between"><dt className="text-muted-foreground">{CATEGORY_LABEL[template.category] ?? template.category} messages</dt><dd className="font-medium">{eligible.toLocaleString("en-IN")}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Rate per message</dt><dd className="font-medium">{rate ? `₹${(rate / 1_000_000).toFixed(2)}` : "Not set"}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Charged only when delivered</dt><dd><Check className="size-4 text-success" /></dd></div>
          </dl>
          <p className="mt-3 flex items-start gap-1.5 rounded-lg bg-muted/60 p-2.5 text-xs text-muted-foreground"><Info className="mt-0.5 size-3.5 shrink-0" />{rate ? "Uses the WhatsApp rate in Billing & usage. Meta bills you directly at its current rate for your market." : "Add your Meta rate in Settings → Billing & usage to see an estimate. Meta bills you directly."}</p>
        </Panel>
        <Panel className="p-5">
          <p className="text-sm font-bold">Summary</p>
          <ul className="mt-2 space-y-1.5 text-sm">{[`${template.name} (approved)`, `${eligible.toLocaleString("en-IN")} opted-in contacts`, "Variables filled · fallbacks set", mode === "later" ? `${format(new Date(`${date}T${time}`), "EEE d MMM")} at ${time} ${ZONES.find(z => z[0] === zone)?.[1].match(/\((.+)\)/)?.[1] ?? ""}` : "Sends as soon as you confirm"].map(s => <li key={s} className="flex items-start gap-2"><Check className="mt-0.5 size-4 shrink-0 text-success" />{s}</li>)}</ul>
        </Panel>
      </div>
    </div>
  );
}
