import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowDown, Copy, Linkedin, ListTodo, Mail, Pause, Phone, Play, Plus, Trash2, UserPlus, Users, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/crm/PageHeader";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { enrollInSequence, listMailboxes, setEnrollmentStatus } from "@/lib/mailboxes.functions";
import { usePagination } from "@/hooks/usePagination";
import { ListPagination } from "@/components/crm/ListPagination";
import { ChannelCampaignWizard } from "@/components/crm/ChannelCampaignWizard";
import type { Json } from "@/integrations/supabase/types";

export const Route = createFileRoute("/_authenticated/sequences")({
  head: () => ({ meta: [{ title: "Mailbox sequences — RevoLogic" }, { name: "description", content: "Email campaigns: automated 1:1 emails from your own mailbox plus call and task steps." }, { property: "og:title", content: "Email campaigns — RevoLogic" }, { property: "og:description", content: "Automated 1:1 emails and tasks that stop when leads reply." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: Sequences,
});

type StepType = "email" | "call" | "linkedin_task" | "task";
type Step = { type: StepType; delay_days: number; subject?: string; body?: string; new_thread?: boolean; title?: string; personalized?: Record<string, { subject: string; body: string }> };
type Settings = { start_hour: number; end_hour: number; days: number[]; tz: string; stop_on_reply: boolean; suggested_contact_ids?: string[]; list_id?: string; sending_account_id?: string; ai_brief?: {offer:string;tone:string;goal:string} };
type Seq = { id: string; name: string; status: string; steps: Step[]; settings: Settings; created_at: string };
const DEFAULT_SETTINGS: Settings = { start_hour: 9, end_hour: 18, days: [1, 2, 3, 4, 5], tz: "Asia/Kolkata", stop_on_reply: true };
const STEP_META: Record<StepType, { label: string; icon: typeof Mail }> = {
  email: { label: "Automated email", icon: Mail }, call: { label: "Call task", icon: Phone }, linkedin_task: { label: "LinkedIn task", icon: Linkedin }, task: { label: "General task", icon: ListTodo },
};
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const TOKENS = ["first_name", "last_name", "company", "job_title", "sender_name"];

function useSequences() {
  return useQuery({ queryKey: ["email-sequences"], queryFn: async () => ((await supabase.from("email_sequences").select("*").order("created_at", { ascending: false })).data ?? []) as unknown as Seq[] });
}
function useEnrollments() {
  return useQuery({ queryKey: ["email-seq-enrollments"], queryFn: async () => (await supabase.from("email_sequence_enrollments").select("id, sequence_id, status, current_step, contact_id, next_due_at, last_error, replied_at, last_sent_at, contacts(first_name,last_name,email)").order("created_at", { ascending: false }).limit(5000)).data ?? [] });
}

function Sequences() {
  const qc = useQueryClient();
  const { data: seqs = [] } = useSequences();
  const { data: enr = [] } = useEnrollments();
  const { data: sent = [] } = useQuery({ queryKey: ["email-seq-sent"], queryFn: async () => (await supabase.from("email_sequence_messages").select("sequence_id").eq("kind", "email").eq("status", "sent").limit(10000)).data ?? [] });
  const [editing, setEditing] = useState<Seq | null>(null);
  const [creating,setCreating] = useState(false);
  const [enrolling, setEnrolling] = useState<Seq | null>(null);
  const [viewing, setViewing] = useState<Seq | null>(null);

  const pagination = usePagination(seqs);
  const stats = (id: string) => {
    const e = enr.filter((x) => x.sequence_id === id);
    const replied = e.filter((x) => x.status === "replied").length;
    return { total: e.length, active: e.filter((x) => ["active", "waiting_task"].includes(x.status)).length, replied, sent: sent.filter((s) => s.sequence_id === id).length, rate: e.length ? Math.round((replied / e.length) * 100) : 0 };
  };
  const toggle = async (s: Seq) => { await supabase.from("email_sequences").update({ status: s.status === "active" ? "paused" : "active" }).eq("id", s.id); qc.invalidateQueries({ queryKey: ["email-sequences"] }); };
  const duplicate = async (s: Seq) => { const { error } = await supabase.from("email_sequences").insert({ name: `${s.name} (copy)`, steps: s.steps as unknown as NonNullable<Json>, settings: s.settings as unknown as NonNullable<Json> }); if (error) toast.error(error.message); qc.invalidateQueries({ queryKey: ["email-sequences"] }); };
  const del = async (s: Seq) => { if (!confirm(`Delete "${s.name}" and all its enrollments?`)) return; await supabase.from("email_sequences").delete().eq("id", s.id); qc.invalidateQueries(); };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageHeader title="Mailbox sequences (older)" subtitle="New 1:1 email sequences are built as Outreach sequences in Campaigns; choose your mailboxes in the Sending step." />
        <Button onClick={() => setCreating(true)}><Plus className="size-4" />New campaign</Button>
      </div>
      <p className="text-sm text-muted-foreground">Personal 1:1 emails sent from your own <Link to="/email-accounts" className="font-medium text-primary">email account</Link>, mixed with call and LinkedIn tasks. Leads are removed automatically the moment they reply. For bulk newsletters, use <Link to="/email" className="font-medium text-primary">Marketing email</Link>.</p>

      {seqs.length === 0 ? (
        <div className="rounded-xl border bg-card p-10 text-center"><Mail className="mx-auto size-10 text-primary" /><h2 className="mt-3 font-semibold">No sequences yet</h2><p className="mt-1 text-sm text-muted-foreground">Create a series of emails and tasks, then enroll leads.</p></div>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <Table>
            <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Steps</TableHead><TableHead>Enrolled</TableHead><TableHead>Active</TableHead><TableHead>Emails sent</TableHead><TableHead>Reply rate</TableHead><TableHead>Status</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {pagination.pageRows.map((s) => { const st = stats(s.id); return (
                <TableRow key={s.id}>
                  <TableCell><button className="font-medium hover:text-primary" onClick={() => setEditing(s)}>{s.name}</button></TableCell>
                  <TableCell>{s.steps.length}</TableCell><TableCell>{st.total}</TableCell><TableCell>{st.active}</TableCell><TableCell>{st.sent}</TableCell><TableCell>{st.rate}% <span className="text-xs text-muted-foreground">({st.replied})</span></TableCell>
                  <TableCell><Badge variant={s.status === "active" ? "success" : "secondary"}>{s.status === "active" ? "Active" : "Paused"}</Badge></TableCell>
                  <TableCell className="whitespace-nowrap text-right">
                    <Button size="sm" variant="outline" onClick={() => setEnrolling(s)}><UserPlus className="size-3.5" />Enroll</Button>
                    <Button size="sm" variant="ghost" onClick={() => setViewing(s)}><Users className="size-3.5" />Leads</Button>
                    <Button size="icon" variant="ghost" aria-label="Pause or resume" onClick={() => toggle(s)}>{s.status === "active" ? <Pause className="size-4" /> : <Play className="size-4" />}</Button>
                    <Button size="icon" variant="ghost" aria-label="Duplicate" onClick={() => duplicate(s)}><Copy className="size-4" /></Button>
                    <Button size="icon" variant="ghost" aria-label="Delete" onClick={() => del(s)}><Trash2 className="size-4" /></Button>
                  </TableCell>
                </TableRow>
              ); })}
            </TableBody>
          </Table>
        </div>
      )}
      <ListPagination {...pagination} />
      {creating && <ChannelCampaignWizard channel="email" onClose={() => setCreating(false)} />}
      {editing && (editing.steps.every(s => s.type === "email") && editing.settings.list_id ? <ChannelCampaignWizard channel="email" emailDraft={editing} onClose={() => setEditing(null)} /> : <SequenceEditor seq={editing} onClose={() => setEditing(null)} />)}
      {enrolling && <EnrollDialog seq={enrolling} onClose={() => setEnrolling(null)} />}
      {viewing && <EnrollmentsDialog seq={viewing} rows={enr.filter((e) => e.sequence_id === viewing.id)} onClose={() => setViewing(null)} />}
    </div>
  );
}

function SequenceEditor({ seq, onClose }: { seq: Seq; onClose: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState(seq.name);
  const [steps, setSteps] = useState<Step[]>(seq.steps);
  const [settings, setSettings] = useState<Settings>({ ...DEFAULT_SETTINGS, ...seq.settings });
  const [saving, setSaving] = useState(false);
  const set = (i: number, p: Partial<Step>) => setSteps(steps.map((s, j) => (j === i ? { ...s, ...p } : s)));
  const add = (type: StepType) => setSteps([...steps, { type, delay_days: steps.length ? 2 : 0, ...(type === "email" ? { subject: "", body: "" } : { title: "", body: "" }) }]);
  const save = async () => {
    if (!name.trim()) { toast.error("Give the sequence a name"); return; }
    const bad = steps.findIndex((s) => s.type === "email" && (!s.body?.trim() || ((!s.subject?.trim()) && (s.new_thread || !steps.slice(0, steps.indexOf(s)).some((p) => p.type === "email")))));
    if (bad >= 0) { toast.error(`Step ${bad + 1}: add a subject and message`); return; }
    setSaving(true);
    const row = { name: name.trim(), steps: steps as unknown as NonNullable<Json>, settings: settings as unknown as NonNullable<Json>, updated_at: new Date().toISOString() };
    const { error } = seq.id ? await supabase.from("email_sequences").update(row).eq("id", seq.id) : await supabase.from("email_sequences").insert(row);
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Sequence saved");
    qc.invalidateQueries({ queryKey: ["email-sequences"] });
    onClose();
  };
  let emailSeen = false;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[92vh] max-w-3xl flex-col">
        <DialogHeader><DialogTitle>{seq.id ? "Edit sequence" : "Create sequence"}</DialogTitle><DialogDescription>Steps run in order. Delays count from the previous step. Use tokens like {"{{first_name}}"} to personalize.</DialogDescription></DialogHeader>
        <div className="-mx-6 flex-1 space-y-4 overflow-y-auto px-6">
          <div><Label>Sequence name</Label><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Founders outreach – Q4" /></div>
          {steps.map((s, i) => { const M = STEP_META[s.type]; const isFollow = s.type === "email" && emailSeen; if (s.type === "email") emailSeen = true; return (
            <div key={i}>
              {i > 0 && <div className="flex items-center gap-2 py-1 pl-4 text-xs text-muted-foreground"><ArrowDown className="size-3.5" />Wait <Input type="number" min={0} max={60} className="h-7 w-16" value={s.delay_days} onChange={(e) => set(i, { delay_days: Math.max(0, Number(e.target.value)) })} /> days</div>}
              <div className="rounded-xl border bg-card p-4">
                <div className="mb-3 flex items-center gap-2"><span className="grid size-7 place-items-center rounded-md bg-accent text-primary"><M.icon className="size-4" /></span><span className="text-sm font-semibold">Step {i + 1} · {M.label}</span>
                  <Button size="icon" variant="ghost" className="ml-auto" aria-label="Remove step" onClick={() => setSteps(steps.filter((_, j) => j !== i))}><X className="size-4" /></Button></div>
                {s.type === "email" ? (
                  <div className="space-y-2">
                    {isFollow && <label className="flex items-center gap-2 text-xs"><Switch checked={!s.new_thread} onCheckedChange={(v) => set(i, { new_thread: !v })} />Send as a reply in the same thread</label>}
                    {s.personalized ? Object.entries(s.personalized).map(([id, content], n) => <details key={id} className="border-t py-3"><summary className="cursor-pointer text-sm">Lead {n + 1} · {content.subject || 'Personalized message'}</summary><div className="mt-3 space-y-2"><Input aria-label={`Lead ${n + 1} subject`} value={content.subject} onChange={e => set(i, { personalized: { ...s.personalized, [id]: { ...content, subject: e.target.value } } })} /><Textarea aria-label={`Lead ${n + 1} message`} rows={6} value={content.body} onChange={e => set(i, { personalized: { ...s.personalized, [id]: { ...content, body: e.target.value } } })} /></div></details>) : <>
                      {(!isFollow || s.new_thread) && <Input placeholder="Subject" value={s.subject ?? ""} onChange={(e) => set(i, { subject: e.target.value })} />}
                      <Textarea rows={6} placeholder={"Hi {{first_name}},\n\n…"} value={s.body ?? ""} onChange={(e) => set(i, { body: e.target.value })} />
                      <div className="flex flex-wrap gap-1">{TOKENS.map((t) => <Button key={t} size="sm" variant="outline" className="h-6 px-2 text-[11px]" onClick={() => set(i, { body: `${s.body ?? ""}{{${t}}}` })}>{t}</Button>)}</div>
                    </>}
                  </div>
                ) : (
                  <div className="space-y-2">
                    <Input placeholder={s.type === "call" ? "Call title, e.g. Intro call with {{first_name}}" : "Task title"} value={s.title ?? ""} onChange={(e) => set(i, { title: e.target.value })} />
                    <Textarea rows={3} placeholder="Notes or talking points" value={s.body ?? ""} onChange={(e) => set(i, { body: e.target.value })} />
                    <p className="text-xs text-muted-foreground">A task is created for the person who enrolled the lead. The sequence continues once the task is marked completed.</p>
                  </div>
                )}
              </div>
            </div>
          ); })}
          <div className="flex flex-wrap gap-2">{(Object.keys(STEP_META) as StepType[]).map((t) => { const M = STEP_META[t]; return <Button key={t} variant="outline" size="sm" onClick={() => add(t)}><M.icon className="size-3.5" />{M.label}</Button>; })}</div>
          <div className="space-y-3 rounded-xl border p-4">
            <p className="text-sm font-semibold">Sending settings</p>
            <div className="flex flex-wrap items-center gap-2 text-sm">Send between <Input type="number" min={0} max={23} className="h-8 w-16" value={settings.start_hour} onChange={(e) => setSettings({ ...settings, start_hour: Number(e.target.value) })} /> and <Input type="number" min={1} max={24} className="h-8 w-16" value={settings.end_hour} onChange={(e) => setSettings({ ...settings, end_hour: Number(e.target.value) })} /> o'clock
              <Select value={settings.tz} onValueChange={(tz) => setSettings({ ...settings, tz })}><SelectTrigger className="h-8 w-48"><SelectValue /></SelectTrigger><SelectContent>{["Asia/Kolkata", "UTC", "Europe/London", "Europe/Berlin", "America/New_York", "America/Chicago", "America/Los_Angeles", "Asia/Dubai", "Asia/Singapore", "Australia/Sydney"].map((z) => <SelectItem key={z} value={z}>{z}</SelectItem>)}</SelectContent></Select></div>
            <div className="flex flex-wrap gap-1">{DAYS.map((d, n) => <Button key={d} size="sm" variant={settings.days.includes(n) ? "default" : "outline"} className="h-7 px-2" onClick={() => setSettings({ ...settings, days: settings.days.includes(n) ? settings.days.filter((x) => x !== n) : [...settings.days, n] })}>{d}</Button>)}</div>
            <label className="flex items-center gap-2 text-sm"><Switch checked={settings.stop_on_reply} onCheckedChange={(v) => setSettings({ ...settings, stop_on_reply: v })} />Unenroll leads when they reply</label>
          </div>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={saving || !steps.length} onClick={save}>{saving ? "Saving…" : "Save sequence"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EnrollDialog({ seq, onClose }: { seq: Seq; onClose: () => void }) {
  const qc = useQueryClient();
  const mbs = useServerFn(listMailboxes);
  const enroll = useServerFn(enrollInSequence);
  const { data: mailboxes = [] } = useQuery({ queryKey: ["mailboxes"], queryFn: () => mbs() });
  const { data: lists = [] } = useQuery({ queryKey: ["contact-lists-min"], queryFn: async () => (await supabase.from("contact_lists").select("id,name").order("name")).data ?? [] });
  const [q, setQ] = useState("");
  const { data: contacts = [] } = useQuery({ queryKey: ["seq-contacts", q], queryFn: async () => { let r = supabase.from("contacts").select("id,first_name,last_name,email").not("email", "is", null).order("created_at", { ascending: false }).limit(50); if (q) r = r.or(`first_name.ilike.%${q}%,last_name.ilike.%${q}%,email.ilike.%${q}%`); return (await r).data ?? []; } });
  const usable = mailboxes.filter((m) => m.status === "ok");
  const [mailbox, setMailbox] = useState("");
  const [listId, setListId] = useState("");
  const [picked, setPicked] = useState<string[]>(seq.settings.suggested_contact_ids ?? []);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!mailbox && usable[0]) setMailbox((usable.find((m) => m.mine) ?? usable[0]).id); }, [usable, mailbox]);
  const go = async () => {
    setBusy(true);
    try {
      const r = await enroll({ data: { sequenceId: seq.id, mailboxId: mailbox, contactIds: picked, ...(listId ? { listId } : {}) } });
      toast.success(`${r.added} enrolled${r.skippedNoEmail ? ` · ${r.skippedNoEmail} skipped (no email or do-not-contact)` : ""}${r.skippedBusy ? ` · ${r.skippedBusy} already in another sequence` : ""}`);
      qc.invalidateQueries({ queryKey: ["email-seq-enrollments"] });
      onClose();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const selectedCount = useMemo(() => picked.length, [picked]);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[90vh] max-w-xl flex-col">
        <DialogHeader><DialogTitle>Enroll leads in "{seq.name}"</DialogTitle><DialogDescription>Emails go out from the account you choose, within the sequence's sending hours.</DialogDescription></DialogHeader>
        <div className="-mx-6 flex-1 space-y-4 overflow-y-auto px-6">
          {usable.length === 0 ? <p className="rounded-lg border border-warning p-3 text-sm">No connected email account. <Link to="/email-accounts" className="font-medium text-primary">Connect one first</Link>.</p> : (
            <div><Label>Send from</Label><Select value={mailbox} onValueChange={setMailbox}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{usable.map((m) => <SelectItem key={m.id} value={m.id}>{m.email}</SelectItem>)}</SelectContent></Select></div>
          )}
          <div><Label>Add a whole list (optional)</Label><Select value={listId || "none"} onValueChange={(v) => setListId(v === "none" ? "" : v)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">No list</SelectItem>{lists.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent></Select></div>
          <div>
            <Label>Or pick leads ({selectedCount} selected)</Label>
            <Input className="mt-1" placeholder="Search by name or email" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="mt-2 max-h-64 overflow-y-auto rounded-lg border">
              {contacts.map((c) => <label key={c.id} className="flex cursor-pointer items-center gap-2 border-b px-3 py-2 text-sm last:border-b-0"><Checkbox checked={picked.includes(c.id)} onCheckedChange={(v) => setPicked(v ? [...picked, c.id] : picked.filter((x) => x !== c.id))} /><span className="flex-1 truncate">{`${c.first_name ?? ""} ${c.last_name ?? ""}`.trim() || c.email}</span><span className="truncate text-xs text-muted-foreground">{c.email}</span></label>)}
              {contacts.length === 0 && <p className="p-3 text-sm text-muted-foreground">No leads with an email address found.</p>}
            </div>
          </div>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={busy || !mailbox || (!listId && !picked.length)} onClick={go}>{busy ? "Enrolling…" : "Enroll"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const STATUS_LABEL: Record<string, string> = { active: "Active", waiting_task: "Waiting on task", replied: "Replied", completed: "Finished", unenrolled: "Unenrolled", paused: "Paused", failed: "Needs review" };

function EnrollmentsDialog({ seq, rows, onClose }: { seq: Seq; rows: ReturnType<typeof useEnrollments>["data"] & object; onClose: () => void }) {
  const qc = useQueryClient();
  const pagination = usePagination(rows, seq.id);
  const act = useServerFn(setEnrollmentStatus);
  const run = async (id: string, action: "unenroll" | "pause" | "resume" | "replied") => { try { await act({ data: { id, action } }); qc.invalidateQueries({ queryKey: ["email-seq-enrollments"] }); } catch (e) { toast.error((e as Error).message); } };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[88vh] max-w-4xl overflow-y-auto">
        <DialogHeader><DialogTitle>Leads in "{seq.name}"</DialogTitle></DialogHeader>
        {rows.length === 0 ? <p className="text-sm text-muted-foreground">No leads enrolled yet.</p> : (
          <Table>
            <TableHeader><TableRow><TableHead>Lead</TableHead><TableHead>Step</TableHead><TableHead>Status</TableHead><TableHead>Next step</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>{pagination.pageRows.map((r) => { const c = r.contacts as { first_name?: string; last_name?: string; email?: string } | null; return (
              <TableRow key={r.id}>
                <TableCell><p className="font-medium">{`${c?.first_name ?? ""} ${c?.last_name ?? ""}`.trim() || c?.email}</p><p className="text-xs text-muted-foreground">{c?.email}</p></TableCell>
                <TableCell>{Math.min(r.current_step + 1, seq.steps.length)} / {seq.steps.length}</TableCell>
                <TableCell><Badge variant={r.status === "failed" ? "destructive" : r.status === "replied" ? "success" : "secondary"}>{STATUS_LABEL[r.status] ?? r.status}</Badge>{r.last_error && <p className="mt-1 max-w-xs text-xs text-muted-foreground">{r.last_error}</p>}</TableCell>
                <TableCell className="text-xs">{["active", "waiting_task"].includes(r.status) ? new Date(r.next_due_at).toLocaleString() : "—"}</TableCell>
                <TableCell className="whitespace-nowrap text-right">
                  {["active", "waiting_task"].includes(r.status) && <Button size="sm" variant="ghost" onClick={() => run(r.id, "pause")}>Pause</Button>}
                  {["paused", "failed"].includes(r.status) && <Button size="sm" variant="ghost" onClick={() => run(r.id, "resume")}>Resume</Button>}
                  {["active", "waiting_task", "completed"].includes(r.status) && <Button size="sm" variant="ghost" onClick={() => run(r.id, "replied")}>Mark replied</Button>}
                  {!["unenrolled", "completed", "replied"].includes(r.status) && <Button size="sm" variant="ghost" onClick={() => run(r.id, "unenroll")}>Unenroll</Button>}
                </TableCell>
              </TableRow>
            ); })}</TableBody>
          </Table>
        )}
        <ListPagination {...pagination} />
      </DialogContent>
    </Dialog>
  );
}
