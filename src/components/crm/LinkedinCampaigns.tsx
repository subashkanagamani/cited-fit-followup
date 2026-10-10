import { useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { format } from "date-fns";
import { ArrowDown, ArrowUp, Copy, Download, BarChart3, ShieldCheck, GitBranch, Clock, Eye, MessageSquare, Pencil, Plus, Search, Trash2, UserMinus, UserPlus, Users, X, Flag, ZoomIn, ZoomOut, Maximize2, Hand } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/hooks/useAuth";
import { listUnipileAccounts, runLinkedinNow } from "@/lib/integrations.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { launchLinkedinCampaign } from "@/lib/linkedin.functions";
import { download, toCsv } from "@/lib/csv";
import { enrollOutreachContacts, outreachAccounts } from "@/lib/outreach.functions";
import { Badge } from "@/components/ui/badge";
import { useWorkspace } from '@/lib/workspace';

type Action = "view_profile" | "send_invitation" | "send_invitation_plain" | "send_message" | "withdraw_invitation" | "send_email" | "send_whatsapp";
export type Step = { a: Action; d: number; m: string; condition?: "always" | "connected" | "not_connected" | "no_reply" | "replied"; yes?: number | undefined; no?: number | undefined; b?: string | undefined };

const ACTIONS: Record<Action, { label: string; icon: typeof Eye; hasMsg: boolean }> = {
  send_email:{label:"Email",icon:MessageSquare,hasMsg:true},
  send_whatsapp:{label:"WhatsApp template",icon:MessageSquare,hasMsg:true},
  view_profile: { label: "View profile", icon: Eye, hasMsg: false },
  send_invitation: { label: "Send invite with note", icon: UserPlus, hasMsg: true },
  send_invitation_plain: { label: "Send invite (no note)", icon: UserPlus, hasMsg: false },
  send_message: { label: "Message", icon: MessageSquare, hasMsg: true },
  withdraw_invitation: { label: "Withdraw invite", icon: UserMinus, hasMsg: false },
};

const HI = "Hi {{first_name}}, ";
const TEMPLATES: { name: string; tag: string; steps: Step[] }[] = [
  { name: "Lite prospecting", tag: "Build connections", steps: [
    { a: "send_invitation_plain", d: 0, m: "" },
    { a: "send_message", d: 1, m: HI + "thanks for connecting! Would love to learn more about what you're working on." },
  ] },
  { name: "Balanced outreach", tag: "Generate leads", steps: [
    { a: "view_profile", d: 0, m: "" },
    { a: "send_invitation_plain", d: 1, m: "" },
    { a: "send_message", d: 1, m: HI + "thanks for connecting. Quick question — how are you handling outreach today?" },
    { a: "send_message", d: 3, m: HI + "just following up on my last note. Open to a short chat this week?" },
  ] },
  { name: "Intensive targeting", tag: "Generate leads", steps: [
    { a: "view_profile", d: 0, m: "" },
    { a: "send_invitation", d: 1, m: HI + "came across your profile and would love to connect." },
    { a: "send_message", d: 0, m: HI + "thanks for accepting! What's your biggest priority this quarter?" },
    { a: "send_message", d: 2, m: HI + "sharing a quick idea that might help — worth 15 minutes?" },
    { a: "send_message", d: 2, m: HI + "last nudge from me — happy to send details if useful." },
  ] },
  { name: "Clean-up pending invites", tag: "Build connections", steps: [
    { a: "view_profile", d: 0, m: "" },
    { a: "send_invitation_plain", d: 0, m: "" },
    { a: "withdraw_invitation", d: 20, m: "" },
  ] },
  { name: "Engage my network", tag: "Engage with network", steps: [
    { a: "send_message", d: 0, m: HI + "hope you're well! Thought of you — are you still focused on the same area?" },
    { a: "send_message", d: 4, m: HI + "following up in case this got buried." },
  ] },
];

export function parseSteps(raw: string[] | null, gap = 2): Step[] {
  return (raw ?? []).flatMap<Step>((s, i) => {
    try { const j = JSON.parse(s); if (j && ACTIONS[j.a as Action]) return [{ a: j.a, d: Number(j.d) || 0, m: j.m ?? "", condition: j.condition ?? "always", yes:j.yes, no:j.no, b:j.b }]; } catch { /* legacy */ }
    return ACTIONS[s as Action] ? [{ a: s as Action, d: i === 0 ? 0 : gap, m: "", condition: "always" }] : [];
  });
}

const pct = (n: number, d: number) => (d ? `${((n / d) * 100).toFixed(1).replace(/\.0$/, "")}%` : "0%");

function useCampaignData() {
  const campaigns = useQuery({ queryKey: ["li-campaigns"], queryFn: async () => (await supabase.from("linkedin_campaigns").select("*").order("created_at", { ascending: false })).data ?? [] });
  const enrollments = useQuery({ queryKey: ["li-enrollments"], queryFn: async () => (await supabase.from("linkedin_enrollments").select("*")).data ?? [] });
  const tasks = useQuery({ queryKey: ["linkedin_tasks", "campaign-stats"], queryFn: async () => (await supabase.from("linkedin_tasks").select("*")).data ?? [] });
  const lists = useQuery({ queryKey: ["contact_lists"], queryFn: async () => (await supabase.from("contact_lists").select("*").order("created_at", { ascending: false })).data ?? [] });
  return { campaigns: campaigns.data ?? [], enrollments: enrollments.data ?? [], tasks: tasks.data ?? [], lists: lists.data ?? [] };
}

export function LinkedinCampaigns() {
  const qc = useQueryClient();
  const { campaigns, enrollments, tasks, lists } = useCampaignData();
  const [q, setQ] = useState("");
  const [activeOnly, setActiveOnly] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  const [editing, setEditing] = useState<any | null | undefined>(undefined);

  const stats = useMemo(() => {
    const m = new Map<string, { leads: number; contacted: Set<string>; accepted: number; replied: number; done: number; pending: number; failed: number }>();
    const get = (id: string) => { if (!m.has(id)) m.set(id, { leads: 0, contacted: new Set(), accepted: 0, replied: 0, done: 0, pending: 0, failed: 0 }); return m.get(id) ?? { leads: 0, contacted: new Set<string>(), accepted: 0, replied: 0, done: 0, pending: 0, failed: 0 }; };
    for (const e of enrollments) { const s = get(e.campaign_id); s.leads++; if (e.connected_at) s.accepted++; if (e.replied_at) s.replied++; }
    for (const t of tasks) { const s = get(t.campaign_id); if (t.status === "done") { s.done++; if (t.contact_id) s.contacted.add(t.contact_id); } else if (t.status === "pending" || t.status === "paused") s.pending++; else if (t.status === "failed") s.failed++; }
    return m;
  }, [enrollments, tasks]);

  const shown = campaigns.filter((c) => c.name.toLowerCase().includes(q.toLowerCase()) && (!activeOnly || c.status === "sent"));
  const refresh = () => qc.invalidateQueries();

  const toggle = async (c: any, on: boolean) => {
    if (c.status === "draft") return void setEditing(c);
    const { error } = await supabase.from("linkedin_campaigns").update({ status: on ? "sent" : "paused" }).eq("id", c.id);
    if (error) return void toast.error(error.message);
    const { error: taskError } = await supabase.from("linkedin_tasks").update({ status: on ? "pending" : "paused" }).eq("campaign_id", c.id).eq("status", on ? "paused" : "pending");
    if (taskError) toast.error(taskError.message); else toast.success(on ? "Campaign resumed" : "Campaign paused");
    refresh();
  };
  const duplicate = async (c: any) => {
    const { data, error } = await supabase.from("linkedin_campaigns").insert({ name: `${c.name} (copy)`, list_id: c.list_id, steps: c.steps, message: c.message, automated: c.automated, timezone: c.timezone, work_days: c.work_days, start_hour: c.start_hour, end_hour: c.end_hour, stop_on_reply: c.stop_on_reply, skip_duplicates: c.skip_duplicates, status: "draft" }).select().single();
    if (error) toast.error(error.message); else { setEditing(data); refresh(); }
  };
  const remove = async (c: any) => {
    if (!confirm(`Delete campaign "${c.name}"? Its pending steps are cancelled.`)) return;
    await supabase.from("linkedin_tasks").delete().eq("campaign_id", c.id);
    const { error } = await supabase.from("linkedin_campaigns").delete().eq("id", c.id);
    if (error) toast.error(error.message); else toast.success("Campaign deleted");
    refresh();
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{[["Total leads", enrollments.length, Users], ["Requests sent", campaigns.reduce((n, c) => n + c.requests_sent, 0), UserPlus], ["Connections", enrollments.filter((e) => e.connected_at).length, ShieldCheck], ["Replies", enrollments.filter((e) => e.replied_at).length, MessageSquare]].map(([label, value, Icon]) => { const I = Icon as typeof Users; return <div key={String(label)} className="rounded-lg border bg-card p-5"><div className="flex items-center justify-between text-xs text-muted-foreground"><span>{String(label)}</span><I className="size-4 text-primary" /></div><p className="mt-3 text-2xl font-semibold tabular-nums">{String(value)}</p></div>; })}</div>
      <div className="flex flex-wrap items-center gap-4">
        <div className="relative min-w-[200px] flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="pl-9" />
        </div>
        <label className="flex items-center gap-2 text-sm"><Checkbox checked={activeOnly} onCheckedChange={(v) => setActiveOnly(!!v)} />Active only</label>
        <Button className="ml-auto" onClick={() => setEditing(null)}><Plus className="size-4" />New campaign</Button>
      </div>

      <div className="mt-6 hidden grid-cols-[2fr_1.2fr_1.2fr_auto] gap-6 border-b pb-3 text-sm text-muted-foreground md:grid">
        <span>Overview</span><span>Leads</span><span>LinkedIn</span><span className="w-44">Status</span>
      </div>
      {!shown.length && <p className="py-16 text-center text-sm text-muted-foreground">No campaigns found.</p>}
      {shown.map((c) => {
        const s = stats.get(c.id) ?? { leads: 0, contacted: new Set(), accepted: 0, replied: 0, done: 0, pending: 0, failed: 0 };
        const total = s.done + s.pending + s.failed || 1;
        const contacted = s.contacted.size;
        return (
          <div key={c.id} className="grid gap-4 border-b py-5 md:grid-cols-[2fr_1.2fr_1.2fr_auto] md:gap-6">
            <div className="min-w-0">
              <Button variant="link" className="h-auto max-w-full justify-start p-0 text-left text-foreground" onClick={() => setDetail(c.id)}>
                <span className="truncate">{c.name}</span>
              </Button><div className="mt-1"><Badge variant="secondary">{c.status === "sent" ? "Active" : c.status}</Badge></div>
              <div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-muted">
                <div className="bg-success" style={{ width: `${(s.done / total) * 100}%` }} />
                <div className="bg-destructive" style={{ width: `${(s.failed / total) * 100}%` }} />
                <div className="bg-accent" style={{ width: `${(s.pending / total) * 100}%` }} />
              </div>
              <div className="mt-1 flex gap-3 text-xs font-medium">
                <span className="text-success">{s.done} done</span><span className="text-muted-foreground">{s.pending} waiting</span>
                {s.failed > 0 && <span className="text-destructive">{s.failed} failed</span>}
                {c.status === "draft" && <span className="text-muted-foreground">Draft</span>}
              </div>
            </div>
            <Stat rows={[["All leads", String(s.leads)], ["Contacted", String(contacted)]]} />
            <Stat rows={[["Accepted", pct(s.accepted, contacted), s.accepted], ["Replied", pct(s.replied, contacted), s.replied]]} />
            <div className="flex w-44 flex-col gap-2">
              <div className="flex items-center gap-3">
                <Switch checked={c.status === "sent"} onCheckedChange={(v) => toggle(c, v)} aria-label="Campaign active" />
                <Button size="icon" variant="ghost" title="Edit campaign" aria-label="Edit campaign" onClick={() => setEditing(c)}><Pencil /></Button>
                <Button size="icon" variant="ghost" title="Duplicate campaign" aria-label="Duplicate campaign" onClick={() => duplicate(c)}><Copy /></Button>
                <Button size="icon" variant="ghost" onClick={() => remove(c)} aria-label="Delete campaign"><Trash2 className="size-4" /></Button>
              </div>
              <span className="text-xs text-muted-foreground">{format(new Date(c.created_at), "MMM d, yyyy")}</span>
            </div>
          </div>
        );
      })}
      {detail && <CampaignDetail campaign={campaigns.find((c) => c.id === detail)} enrollments={enrollments.filter((e) => e.campaign_id === detail)} tasks={tasks.filter((t) => t.campaign_id === detail)} onClose={() => { setDetail(null); refresh(); }} />}
      {editing !== undefined && <CampaignWizard campaign={editing} lists={lists} enrollments={enrollments} onClose={() => { setEditing(undefined); refresh(); }} />}
    </div>
  );
}

function Stat({ rows }: { rows: [string, string, number?][] }) {
  return (
    <div className="space-y-2 text-sm">
      {rows.map(([l, v, n]) => (
        <div key={l} className="flex items-center justify-between gap-3">
          <span className="text-muted-foreground">{l}</span>
          <span className="tabular-nums"><span className="font-medium">{v}</span>{n !== undefined && <span className="ml-1.5 text-primary">{n}</span>}</span>
        </div>
      ))}
    </div>
  );
}

export function CampaignWizard({ campaign, lists, enrollments, onClose }: { campaign: any | null; lists: any[]; enrollments: any[]; onClose: () => void }) {
  const { user } = useSession();
  const { data: workspace } = useWorkspace();
  const listU = useServerFn(outreachAccounts);
  const launchCampaign = useServerFn(enrollOutreachContacts);
  const { data: uAccounts = [] } = useQuery({ queryKey: ["outreach-accounts"], queryFn: () => listU() });
  const launched = campaign && campaign.status !== "draft";
  const [tab, setTab] = useState(0);
  const [listId, setListId] = useState<string>(campaign?.list_id ?? "");
  const [skipDupes, setSkipDupes] = useState(campaign?.skip_duplicates ?? true);
  const [senderId, setSenderId] = useState(campaign?.sender_account_id ?? "");
  const [timezone, setTimezone] = useState(campaign?.timezone ?? workspace?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [days, setDays] = useState<number[]>(campaign?.work_days ?? [1, 2, 3, 4, 5]);
  const [startHour, setStartHour] = useState(campaign?.start_hour ?? 9);
  const [endHour, setEndHour] = useState(campaign?.end_hour ?? 17);
  const [stopReply, setStopReply] = useState(campaign?.stop_on_reply ?? true);
  const [scheduled, setScheduled] = useState(campaign?.scheduled_start ? new Date(campaign.scheduled_start).toISOString().slice(0,16) : "");
  const [steps, setSteps] = useState<Step[]>(campaign ? parseSteps(campaign.steps, campaign.step_gap_days) : []);
  const [name, setName] = useState(campaign?.name ?? "");
  const [automated, setAutomated] = useState(campaign?.automated ?? true);
  const [busy, setBusy] = useState(false);
  const [approval,setApproval]=useState(campaign?.requires_approval??false);
  const [experiment,setExperiment]=useState(campaign?.experiment_enabled??false);
  const [goal,setGoal]=useState(campaign?.goal ?? (workspace?.goal === 'Book sales meetings' ? 'booked' : 'reply'));

  const list = lists.find((l) => l.id === listId);
  const inOther = new Set(enrollments.filter((e) => e.campaign_id !== campaign?.id).map((e) => e.contact_id));
  const leadIds: string[] = (list?.contact_ids ?? []).filter((id: string) => !skipDupes || !inOther.has(id));

  const save = async (launch: boolean) => {
    if (!user) return void toast.error("Sign in again to save this campaign");
    if (!name.trim()) { setTab(2); return void toast.error("Give the campaign a name."); }
    if (!listId) { setTab(0); return void toast.error("Select a list of leads."); }
    if (!steps.length) { setTab(1); return void toast.error("Add at least one step."); }
    if (!days.length || startHour >= endHour) return void toast.error("Choose working days and a valid sending window.");
    try { new Intl.DateTimeFormat("en", { timeZone: timezone }).format(); } catch { return void toast.error("Choose a valid timezone."); }
    if (steps.some((s) => ACTIONS[s.a].hasMsg && !s.m.trim())) { setTab(1); return void toast.error("Add text to every message step."); }
    const sender = uAccounts.find((a) => a.id === senderId && a.can_campaign) ?? uAccounts.find((a) => a.can_campaign);
    if (launch && automated && (!sender || sender.paused || sender.status !== "ok")) return void toast.error("Choose your own active LinkedIn account.");
    setBusy(true);
    try {
      const payload = { name: name.trim(), list_id: listId, automated, step_gap_days: 0, message: steps.find((s) => s.m)?.m ?? "", timezone, work_days: days, start_hour: startHour, end_hour: endHour, stop_on_reply: stopReply, skip_duplicates: skipDupes, sender_account_id:automated&&sender?sender.id:null,requires_approval:approval,experiment_enabled:experiment,goal,scheduled_start: scheduled ? new Date(scheduled).toISOString() : null };
      let id = campaign?.id;
      if (id) {
        const { error } = await supabase.rpc("update_linkedin_sequence", { _campaign: id, _steps: steps.map((s) => JSON.stringify(s)) });
        if (error) throw error;
        const { error: settingsError } = await supabase.from("linkedin_campaigns").update(payload).eq("id", id); if (settingsError) throw settingsError;
      } else {
        const { data, error } = await supabase.from("linkedin_campaigns").insert({ ...payload, steps: steps.map((s) => JSON.stringify(s)), owner_id: user.id, status: "draft" }).select("id").single();
        if (error) throw error; id = data.id;
      }
      if (launch) {
        if(leadIds.length>200)throw new Error("Launch up to 200 leads at a time; add remaining leads from campaign results.");
        const result = await launchCampaign({ data: { campaignId:id,contactIds:leadIds,senderId: automated && sender ? sender.id : null,reenroll:false } });
        toast.success(`Campaign launched for ${result.added} leads`);
      } else toast.success(launched ? "Campaign updated; pending steps use the new settings" : "Saved as draft");
      onClose();
    } catch (error) { toast.error((error as Error).message); } finally { setBusy(false); }
  };

  const tabs = ["Add leads", "Create a sequence", "Settings"];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex h-[92vh] max-w-6xl flex-col gap-0 p-0">
        <DialogTitle className="sr-only">{campaign ? "Edit campaign" : "New campaign"}</DialogTitle>
        <div className="grid grid-cols-3 border-b pr-10">
          {tabs.map((t, i) => (
            <Button variant="ghost" key={t} onClick={() => setTab(i)} className={cn("h-auto rounded-none border-b-2 px-2 py-4 text-left text-xs sm:px-6 sm:text-sm transition-colors", tab === i ? "border-primary text-foreground font-medium" : "border-transparent text-muted-foreground hover:text-foreground")}>{t}</Button>
          ))}
        </div>
        <div className="flex-1 overflow-y-auto p-6">
          {launched && <p className="mb-4 rounded-md bg-muted p-3 text-sm text-muted-foreground">Active campaign · Pending messages, conditions, delays, and sending settings can be updated.</p>}
          {tab === 0 && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-lg font-semibold">Lists of leads</h3>
                <Button variant="outline" asChild><Link to="/contacts">Add leads in Contacts</Link></Button>
              </div>
              {!lists.length ? (
                <div className="flex flex-col items-center gap-4 py-16 text-center">
                  <div className="grid size-16 place-items-center rounded-full bg-muted"><Users className="size-7 text-muted-foreground" /></div>
                  <p className="text-muted-foreground">No lists yet. Add people from LinkedIn in Contacts, then save them into a list.</p>
                  <Button asChild><Link to="/contacts">Go to Contacts</Link></Button>
                </div>
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {lists.map((l) => (
                    <Button variant="outline" key={l.id} disabled={!!launched} onClick={() => setListId(l.id)} className={cn("h-auto flex-col items-stretch whitespace-normal rounded-lg border p-4 text-left transition-colors disabled:opacity-60", listId === l.id ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:border-primary/50")}>
                      <div className="flex items-center justify-between gap-3"><span className="font-medium">{l.name}</span><span className="text-xs text-muted-foreground">{format(new Date(l.created_at), "MMM d, yyyy")}</span></div>
                      <div className="mt-3 text-sm text-muted-foreground">Leads in list: <span className="font-medium text-foreground">{l.contact_ids?.length ?? 0}</span></div>
                    </Button>
                  ))}
                </div>
              )}
              {list && !launched && (
                <div className="space-y-3 rounded-lg border p-4">
                  <p className="text-sm font-medium">Do not add a lead to the campaign if:</p>
                  <label className="flex items-center gap-2 text-sm"><Checkbox checked={skipDupes} onCheckedChange={(v) => setSkipDupes(!!v)} />Same lead is already in another campaign (recommended)</label>
                  <p className="text-sm text-muted-foreground">{leadIds.length} of {list.contact_ids?.length ?? 0} leads will be added.</p>
                </div>
              )}
            </div>
          )}
          {tab === 1 && <SequenceBuilder steps={steps} setSteps={setSteps} readOnly={!!launched} />}
          {tab === 2 && (
            <div className="max-w-xl space-y-6">
              <h3 className="text-lg font-semibold">Settings</h3>
              <div className="space-y-2"><label className="text-sm text-muted-foreground">Campaign name *</label><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Q4 founders outreach" /></div>
              <div className="flex items-center justify-between gap-4 border-b py-4">
                <div><p className="font-medium">Run automatically</p></div>
                <Switch checked={automated} disabled={!!launched} onCheckedChange={setAutomated} />
              </div>
              {automated && <div className="space-y-2"><label className="text-sm">Sender account</label><Select value={senderId || uAccounts.find((a) => a.can_campaign)?.id || ""} disabled={!!launched} onValueChange={setSenderId}><SelectTrigger><SelectValue placeholder="Select account" /></SelectTrigger><SelectContent>{uAccounts.filter((a) => a.can_campaign).map((a) => <SelectItem key={a.id} value={a.id}>{a.name || "LinkedIn account"}</SelectItem>)}</SelectContent></Select></div>}
              <div className="space-y-3 border-t pt-5"><h4 className="flex items-center gap-2 font-medium"><Clock className="size-4 text-primary" />Sending schedule</h4>
                <label className="block text-sm">Timezone<Input className="mt-2" list="li-timezones" value={timezone} onChange={(e) => setTimezone(e.target.value)} /></label><datalist id="li-timezones">{["UTC", "Asia/Kolkata", "America/New_York", "America/Los_Angeles", "Europe/London", "Europe/Stockholm", "Asia/Singapore", "Australia/Sydney"].map((tz) => <option key={tz} value={tz} />)}</datalist>
                <div className="flex flex-wrap gap-2">{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day, index) => <Button key={day} size="sm" variant={days.includes(index) ? "default" : "outline"} onClick={() => setDays(days.includes(index) ? days.filter((d) => d !== index) : [...days,index])}>{day}</Button>)}</div>
                <div className="grid grid-cols-2 gap-3"><label className="text-sm">Start hour<Input type="number" min={0} max={23} value={startHour} onChange={(e) => setStartHour(Math.max(0, Math.min(23, Number(e.target.value))))} /></label><label className="text-sm">End hour<Input type="number" min={1} max={24} value={endHour} onChange={(e) => setEndHour(Math.max(1, Math.min(24, Number(e.target.value))))} /></label></div>
                {!launched && <label className="block text-sm">Start date (optional)<Input type="datetime-local" value={scheduled} onChange={(e) => setScheduled(e.target.value)} /></label>}
              </div>
              <label className="flex items-center justify-between gap-3 border-t py-4 text-sm">Manager approval<Switch checked={approval} onCheckedChange={setApproval}/></label><label className="flex items-center justify-between gap-3 text-sm">A/B message experiment<Switch checked={experiment} disabled={!!launched} onCheckedChange={setExperiment}/></label><Select value={goal} onValueChange={setGoal}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent>{["reply","qualified","booked","won"].map(v=><SelectItem key={v} value={v}>{v}</SelectItem>)}</SelectContent></Select>
              <label className="flex items-center justify-between gap-3 border-t py-4 text-sm"><span className="flex items-center gap-2"><ShieldCheck className="size-4 text-success" />Stop sequence on reply</span><Switch checked={stopReply} onCheckedChange={setStopReply} /></label>

            </div>
          )}
        </div>
        <div className="flex items-center justify-end gap-3 border-t p-4">
          {tab > 0 && <Button variant="outline" onClick={() => setTab(tab - 1)}>Back</Button>}
          {tab < 2 ? <Button onClick={() => setTab(tab + 1)}>Next</Button> : launched ? (
            <Button disabled={busy} onClick={() => save(false)}>Save changes</Button>
          ) : (<>
            <Button variant="outline" disabled={busy} onClick={() => save(false)}>Save as draft</Button>
            <Button disabled={busy} onClick={() => save(true)}>Save & Launch</Button>
          </>)}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function SequenceBuilder({ steps, setSteps, readOnly }: { steps: Step[]; setSteps: (s: Step[]) => void; readOnly: boolean }) {
  const {user}=useSession();const qc=useQueryClient();
  const {data:saved=[]}=useQuery({queryKey:["outreach_templates"],queryFn:async()=>{const {data,error}=await supabase.from("outreach_templates").select("*");if(error)throw error;return data??[];}});
  const [picking, setPicking] = useState(!steps.length);
  const upd = (i: number, p: Partial<Step>) => setSteps(steps.map((s, j) => (j === i ? { ...s, ...p } : s)));
  const add = (a: Action) => setSteps([...steps, { a, d: steps.length ? 1 : 0, m: ACTIONS[a].hasMsg ? HI : "" }]);

  if (picking && !readOnly) return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-semibold">Sequence templates</h3>
        <Button variant="outline" onClick={() => { setSteps([]); setPicking(false); }}>Custom campaign</Button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[...TEMPLATES,...saved.map(t=>({name:t.name,tag:"Saved template",steps:parseSteps(t.steps)}))].map((t) => (
          <Button variant="outline" key={t.name} onClick={() => { setSteps(t.steps); setPicking(false); }} className="h-auto flex-col items-stretch whitespace-normal rounded-lg border p-4 text-left transition-colors hover:border-primary">
            <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">{t.tag}</span>
            <div className="mt-3 space-y-1.5 rounded-lg bg-muted/60 p-3">
              {t.steps.map((s, i) => { const I = ACTIONS[s.a].icon; return (
                <div key={i} className="flex items-center gap-2 text-xs"><I className="size-3.5 text-primary" />{ACTIONS[s.a].label}{s.d > 0 && <span className="ml-auto text-muted-foreground">+{s.d}d</span>}</div>
              ); })}
            </div>
            <p className="mt-3 font-medium">{t.name}</p>
          </Button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {!readOnly && <div className="flex justify-end"><Button variant="outline" size="sm" onClick={async()=>{const name=prompt("Template name");if(!name?.trim())return;const {error}=await supabase.from("outreach_templates").insert({name:name.trim(),steps:steps.map(s=>JSON.stringify(s)),owner_id:user?.id??null});if(error)toast.error(error.message);else{toast.success("Template saved");qc.invalidateQueries();}}}>Save template</Button><Button variant="ghost" size="sm" onClick={() => setPicking(true)}>Choose a template</Button></div>}
      <FlowCanvas>
        <div className="flex w-[28rem] flex-col items-center">
          {steps.map((s, i) => { const A = ACTIONS[s.a]; const I = A.icon; return (
            <div key={i} className="flex w-full flex-col items-center">
              {i > 0 && <div className="h-4 w-px bg-border" />}
              <div className="flex items-center gap-1.5 rounded-full border border-primary/30 bg-card px-3 py-1 text-xs text-primary">
                <Clock className="size-3" />
                {(
                  <><input type="number" min={0} max={60} value={s.d} onChange={(e) => upd(i, { d: Math.max(0, Number(e.target.value) || 0) })} className="w-10 bg-transparent text-center outline-none" aria-label="Delay in days" />{s.d === 1 ? "day" : "days"}</>
                )}
              </div>
              <div className="h-4 w-px bg-border" />
              <div className="w-full rounded-lg border bg-card p-3 shadow-sm">
                <div className="flex items-center gap-2">
                  <span className="grid size-7 place-items-center rounded-full bg-primary text-primary-foreground"><I className="size-3.5" /></span>
                  {readOnly ? <span className="text-sm font-medium">{A.label}</span> : (
                    <Select value={s.a} onValueChange={(v) => upd(i, { a: v as Action })}>
                      <SelectTrigger className="h-8 flex-1 border-0 shadow-none"><SelectValue /></SelectTrigger>
                      <SelectContent>{Object.entries(ACTIONS).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}</SelectContent>
                    </Select>
                  )}
                  {!readOnly && <Button size="icon" variant="ghost" className="size-7" onClick={() => setSteps(steps.filter((_, j) => j !== i).map(s=>({...s,yes:undefined,no:undefined})))} aria-label="Remove step"><X className="size-3.5" /></Button>}
                </div>
                {A.hasMsg && <Textarea className="mt-2 text-sm" rows={3} value={s.m} maxLength={s.a === "send_invitation" ? 300 : 2000} onChange={(e) => upd(i, { m: e.target.value })} placeholder={s.a==='send_email'?"Subject on first line, then email body":s.a==='send_whatsapp'?"template_name|en_US, then one parameter per line":"Use {{first_name}} to personalise"} />}
                {s.a === "send_message" && <p className="mt-1 text-xs text-muted-foreground">Await connection acceptance</p>}
                <div className="mt-3 flex items-center gap-2 border-t pt-3"><GitBranch className="size-4 shrink-0 text-primary" /><Select value={s.condition ?? "always"} onValueChange={(v) => upd(i, { condition: v as NonNullable<Step["condition"]> })}><SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="always">Always run</SelectItem><SelectItem value="connected">If connected</SelectItem><SelectItem value="not_connected">If not connected</SelectItem><SelectItem value="no_reply">If no reply</SelectItem><SelectItem value="replied">If replied</SelectItem></SelectContent></Select></div>
                {s.condition&&s.condition!=="always"&&<div className="mt-3 grid grid-cols-2 gap-2">{([['yes','Condition met'],['no','Not met']] as const).map(([key,label])=><label key={key} className="text-xs">{label}<Select value={String(s[key]??i+2)} disabled={readOnly} onValueChange={v=>upd(i,{[key]:Number(v)})}><SelectTrigger className="mt-1 h-8"><SelectValue/></SelectTrigger><SelectContent>{Array.from({length:steps.length-i},(_,j)=>i+2+j).map(target=><SelectItem key={target} value={String(target)}>{target>steps.length?'End sequence':`Step ${target}`}</SelectItem>)}</SelectContent></Select></label>)}</div>}
                {A.hasMsg&&<label className="mt-2 block text-xs">Variant B (optional)<Textarea rows={2} value={s.b??""} onChange={e=>upd(i,{b:e.target.value})} maxLength={s.a==='send_invitation'?300:2000}/></label>}
                {A.hasMsg && <div className="mt-2 flex flex-wrap items-center gap-1">{["first_name", "last_name", "job_title", "city"].map((key) => <Button key={key} size="sm" variant="ghost" className="h-6 px-2 text-[10px]" onClick={() => upd(i, { m: s.m + `{{${key}}}` })}>{`{{${key}}}`}</Button>)}<span className="ml-auto text-[10px] text-muted-foreground">{s.m.length}/{s.a === "send_invitation" ? 300 : 2000}</span></div>}
                {!readOnly && <div className="mt-2 flex justify-end gap-1"><Button size="icon" className="size-6" variant="ghost" aria-label="Move step up" title="Move step up" disabled={i===0} onClick={() => { const next=[...steps]; const prev=next[i-1]; if(!prev) return; next[i-1]=s; next[i]=prev; setSteps(next.map(s=>({...s,yes:undefined,no:undefined}))); }}><ArrowUp /></Button><Button size="icon" className="size-6" variant="ghost" aria-label="Move step down" title="Move step down" disabled={i===steps.length-1} onClick={() => { const next=[...steps]; const following=next[i+1]; if(!following) return; next[i+1]=s; next[i]=following; setSteps(next.map(s=>({...s,yes:undefined,no:undefined}))); }}><ArrowDown /></Button></div>}
              </div>
              {s.condition&&s.condition!=="always"&&<BranchFork yes={s.yes??i+2} no={s.no??i+2} total={steps.length} />}
            </div>
          ); })}
          {!readOnly && (
            <>
              {steps.length > 0 && <ArrowDown className="my-2 size-4 text-muted-foreground" />}
              <Select value="" onValueChange={(v) => add(v as Action)}>
                <SelectTrigger className="w-56 bg-card"><Plus className="size-4" /><SelectValue placeholder="Add a step" /></SelectTrigger>
                <SelectContent>{Object.entries(ACTIONS).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}</SelectContent>
              </Select>
            </>
          )}
          {steps.length > 0 && (<><div className="h-4 w-px bg-border" /><div className="flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm text-muted-foreground"><Flag className="size-4" />End of sequence</div></>)}
        </div>
      </FlowCanvas>
      
    </div>
  );
}

function CampaignDetail({ campaign, enrollments, tasks, onClose }: { campaign: any; enrollments: any[]; tasks: any[]; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: contacts = [] } = useQuery({ queryKey: ["contacts"], queryFn: async () => { const { data, error } = await supabase.from("contacts").select("*").limit(2000); if (error) throw error; return data ?? []; } });
  const enroll=useServerFn(enrollOutreachContacts);
  const {data:lists=[]}=useQuery({queryKey:["contact_lists"],queryFn:async()=>{const {data,error}=await supabase.from("contact_lists").select("*");if(error)throw error;return data??[];}});
  const [addList,setAddList]=useState("");
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const leads = enrollments.map((enrollment) => ({ ...enrollment, contact: contacts.find((contact) => contact.id === enrollment.contact_id), steps: tasks.filter((task) => task.contact_id === enrollment.contact_id) }));
  const shown = leads.filter((lead) => (filter === "all" || lead.status === filter) && `${lead.contact?.first_name ?? ""} ${lead.contact?.last_name ?? ""}`.toLowerCase().includes(query.toLowerCase()));
  const changeLead = async (lead: any, status: string) => {
    setBusy(true);
    try {
      const { error } = await supabase.from("linkedin_enrollments").update({ status }).eq("id", lead.id); if (error) throw error;
      if (status === "stopped") {
        const { error: taskError } = await supabase.from("linkedin_tasks").update({ status: "skipped", error: "Lead removed from sequence", done_at: new Date().toISOString() }).eq("campaign_id", campaign.id).eq("contact_id", lead.contact_id).in("status", ["pending", "paused"]);
        if (taskError) throw taskError;
      }
      await qc.invalidateQueries(); toast.success(status === "paused" ? "Lead paused" : status === "stopped" ? "Lead stopped" : "Lead resumed");
    } catch (error) { toast.error((error as Error).message); } finally { setBusy(false); }
  };
  const exportResults = () => {
    const rows = leads.map((lead) => ({ first_name: lead.contact?.first_name, last_name: lead.contact?.last_name, linkedin_url: lead.contact?.linkedin_url, status: lead.status, connected_at: lead.connected_at, replied_at: lead.replied_at, completed_steps: lead.steps.filter((task: any) => task.status === "done").length }));
    download(`${campaign.name}-results.csv`, toCsv(rows, ["first_name", "last_name", "linkedin_url", "status", "connected_at", "replied_at", "completed_steps"]));
  };
  return <Dialog open onOpenChange={(open) => !open && onClose()}><DialogContent className="max-h-[90vh] max-w-5xl overflow-y-auto"><DialogTitle>{campaign?.name || "Campaign results"}</DialogTitle>
    <div className="flex flex-wrap items-center justify-between gap-3"><Badge variant="secondary">{campaign?.status === "sent" ? "Active" : campaign?.status}</Badge><Button variant="outline" size="sm" onClick={exportResults}><Download />Export results</Button></div>
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{[["Leads", leads.length], ["Connected", leads.filter((lead) => lead.connected_at).length], ["Replied", leads.filter((lead) => lead.replied_at).length], ["Failed steps", tasks.filter((task) => task.status === "failed").length]].map(([label, value]) => <div key={String(label)} className="border-b py-4"><p className="text-xs text-muted-foreground">{String(label)}</p><p className="mt-1 text-2xl font-semibold">{String(value)}</p></div>)}</div>
    <h3 className="mt-3 flex items-center gap-2 text-sm font-semibold"><BarChart3 className="size-4 text-primary" />Step performance</h3>
    <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th className="p-2">Step</th><th className="p-2">Done</th><th className="p-2">Waiting</th><th className="p-2">Skipped</th><th className="p-2">Failed</th></tr></thead><tbody>{parseSteps(campaign?.steps).map((step, index) => <tr className="border-b" key={index}><td className="p-2">{index + 1}. {ACTIONS[step.a].label}</td>{["done", "pending", "skipped", "failed"].map((status) => <td key={status} className="p-2 tabular-nums">{tasks.filter((task) => task.step_order === index + 1 && (status === "pending" ? ["pending", "paused"].includes(task.status) : task.status === status)).length}</td>)}</tr>)}</tbody></table></div>
    <div className="flex flex-wrap gap-3"><Select value={addList} onValueChange={setAddList}><SelectTrigger className="w-64"><SelectValue placeholder="Select list to enroll"/></SelectTrigger><SelectContent>{lists.map(l=><SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent></Select><Button disabled={busy||!addList} onClick={async()=>{const list=lists.find(l=>l.id===addList);if(!list)return;setBusy(true);try{const result=await enroll({data:{campaignId:campaign.id,contactIds:list.contact_ids.slice(0,200),senderId:campaign.sender_account_id,reenroll:false}});toast.success(`Added ${result.added} eligible leads`);qc.invalidateQueries();}catch(e){toast.error((e as Error).message);}finally{setBusy(false);}}}><Plus/>Add leads</Button></div>
    <div className="mt-4 flex flex-wrap gap-3"><Input className="max-w-sm" placeholder="Search campaign leads" value={query} onChange={(event) => setQuery(event.target.value)} /><Select value={filter} onValueChange={setFilter}><SelectTrigger className="w-44"><SelectValue /></SelectTrigger><SelectContent>{["all", "active", "connected", "replied", "paused", "stopped", "completed"].map((status) => <SelectItem key={status} value={status}>{status === "all" ? "All leads" : status}</SelectItem>)}</SelectContent></Select></div>
    <div className="divide-y">{shown.map((lead) => <div key={lead.id} className="flex flex-wrap items-center gap-3 py-4"><div className="min-w-0 flex-1"><Button asChild variant="link" className="h-auto p-0"><Link to="/contacts/$id" params={{ id: lead.contact_id }}>{[lead.contact?.first_name, lead.contact?.last_name].filter(Boolean).join(" ") || "Contact"}</Link></Button><p className="mt-1 text-xs text-muted-foreground">{lead.steps.filter((task: any) => ["done", "skipped"].includes(task.status)).length}/{lead.steps.length} steps completed</p>{lead.steps.filter((task: any) => task.status === "failed").map((task: any) => <p key={task.id} className="mt-1 text-xs text-destructive">{task.error}</p>)}</div><Select value={lead.outcome??"unqualified"} onValueChange={async outcome=>{const {error}=await supabase.from("linkedin_enrollments").update({outcome}).eq("id",lead.id);if(error)toast.error(error.message);else qc.invalidateQueries();}}><SelectTrigger className="w-36"><SelectValue/></SelectTrigger><SelectContent>{["unqualified","qualified","booked","won","lost"].map(v=><SelectItem key={v} value={v}>{v}</SelectItem>)}</SelectContent></Select><Badge variant="secondary">{lead.status}</Badge>{["active", "connected", "paused"].includes(lead.status) && <><Button size="sm" variant="outline" disabled={busy} onClick={() => changeLead(lead, lead.status === "paused" ? lead.connected_at ? "connected" : "active" : "paused")}>{lead.status === "paused" ? "Resume" : "Pause"}</Button><Button size="icon" variant="ghost" disabled={busy} title="Stop lead" aria-label="Stop lead" onClick={() => { if(confirm("Stop this lead's remaining steps?")) changeLead(lead, "stopped"); }}><X /></Button></>}</div>)}{!shown.length && <p className="py-10 text-center text-sm text-muted-foreground">No leads found.</p>}</div>
  </DialogContent></Dialog>;
}

function BranchFork({ yes, no, total }: { yes: number; no: number; total: number }) {
  const label = (n: number) => (n > total ? "End sequence" : `Go to step ${n}`);
  return (
    <div className="flex w-full flex-col items-center" aria-label="Branch">
      <div className="h-4 w-px bg-border" />
      <div className="h-px w-2/3 bg-border" />
      <div className="flex w-2/3 justify-between">
        {([["Yes", yes, "border-success/40 text-success"], ["No", no, "border-destructive/40 text-destructive"]] as const).map(([k, n, cls]) => (
          <div key={k} className="flex flex-col items-center">
            <div className="h-4 w-px bg-border" />
            <span className={cn("rounded-full border bg-card px-3 py-1 text-xs font-medium", cls)}>{k} → {label(n)}</span>
          </div>
        ))}
      </div>
      <div className="mt-2 h-px w-2/3 border-t border-dashed" />
    </div>
  );
}

function FlowCanvas({ children }: { children: ReactNode }) {
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const clamp = (z: number) => Math.min(1.6, Math.max(0.4, Math.round(z * 100) / 100));
  return (
    <div
      className="relative h-[560px] cursor-grab touch-none overflow-hidden rounded-xl border bg-muted/40 [background-image:radial-gradient(var(--border)_1px,transparent_1px)] [background-size:16px_16px] active:cursor-grabbing"
      onPointerDown={(e) => { if ((e.target as HTMLElement).closest("button,input,textarea,select,[role=combobox],[role=option],label")) return; drag.current = { x: e.clientX, y: e.clientY, ox: pos.x, oy: pos.y }; e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => { const d = drag.current; if (d) setPos({ x: d.ox + e.clientX - d.x, y: d.oy + e.clientY - d.y }); }}
      onPointerUp={() => { drag.current = null; }}
      onWheel={(e) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom((z) => clamp(z - e.deltaY * 0.002)); } else setPos((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY })); }}
    >
      <div className="absolute left-1/2 top-6 origin-top" style={{ transform: `translate(calc(-50% + ${pos.x}px), ${pos.y}px) scale(${zoom})` }}>{children}</div>
      <div className="absolute bottom-3 right-3 flex items-center gap-1 rounded-lg border bg-card p-1 shadow-sm">
        <Button size="icon" variant="ghost" className="size-8" aria-label="Zoom out" title="Zoom out" onClick={() => setZoom((z) => clamp(z - 0.1))}><ZoomOut /></Button>
        <span className="w-12 text-center text-xs tabular-nums">{Math.round(zoom * 100)}%</span>
        <Button size="icon" variant="ghost" className="size-8" aria-label="Zoom in" title="Zoom in" onClick={() => setZoom((z) => clamp(z + 0.1))}><ZoomIn /></Button>
        <Button size="icon" variant="ghost" className="size-8" aria-label="Reset view" title="Reset view" onClick={() => { setZoom(1); setPos({ x: 0, y: 0 }); }}><Maximize2 /></Button>
      </div>
      <p className="pointer-events-none absolute left-3 top-3 flex items-center gap-1 rounded-md bg-card/80 px-2 py-1 text-xs text-muted-foreground"><Hand className="size-3" />Drag to move · Ctrl + scroll to zoom</p>
    </div>
  );
}
