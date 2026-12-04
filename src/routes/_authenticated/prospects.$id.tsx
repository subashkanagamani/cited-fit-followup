import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { format } from "date-fns";
import { ArrowLeft, Mail, Phone, Linkedin, Trash2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EntityForm } from "@/components/crm/EntityForm";
import { useCustomFieldDefs } from "@/components/crm/useCustomFieldDefs";
import { ENTITIES, LIFECYCLE, DEAL_STAGES, labelOf } from "@/lib/crm-config";
import { fullName, logActivity, money, useRemove, useRows, useSave } from "@/lib/crm-data";

export const Route = createFileRoute("/_authenticated/prospects/$id")({
  head: () => ({ meta: [{ title: "Prospect — RevoLogic" }, { name: "description", content: "Contact details, list membership, notes, and outreach history." }, { property: "og:title", content: "Prospect — RevoLogic" }, { property: "og:description", content: "Contact details, list membership, notes, and outreach history." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: ContactDetail,
});

function ContactDetail() {
  const { id } = Route.useParams();
  const qc = useQueryClient();
  const { data: contacts = [], isLoading } = useRows("contacts");
  const { data: companies = [] } = useRows("companies");
  const { data: deals = [] } = useRows("deals");
  const { data: tasks = [] } = useRows("tasks");
  const { data: notes = [] } = useRows("notes");
  const { data: activities = [] } = useRows("activities");
  const { data: lists = [] } = useRows("contact_lists");
  const extra = useCustomFieldDefs();
  const save = useSave("contacts", "contact", "first_name");
  const saveDeal = useSave("deals", "deal");
  const saveTask = useSave("tasks", "task", "title");
  const saveNote = useSave("notes");
  const removeNote = useRemove("notes");
  const [edit, setEdit] = useState(false);
  const [dealOpen, setDealOpen] = useState(false);
  const [taskOpen, setTaskOpen] = useState(false);
  const [note, setNote] = useState("");

  const c = contacts.find((x) => x.id === id);
  if (isLoading) return <p className="text-muted-foreground">Loading…</p>;
  if (!c) return <p>Prospect not found. <Link to="/prospects" className="text-primary">Back to prospects</Link></p>;

  const company = companies.find((x) => x.id === c.company_id);
  const myDeals = deals.filter((d) => d.contact_id === id);
  const myTasks = tasks.filter((t) => t.contact_id === id);
  const myNotes = notes.filter((n) => n.entity_type === "contact" && n.entity_id === id);
  const timeline = activities.filter((a) => a.entity_id === id || myDeals.some((d) => d.id === a.entity_id));
  const memberOf = lists.filter((l) => (l.contact_ids ?? []).includes(id));

  const addToList = async (listId: string) => {
    const l = lists.find((x) => x.id === listId)!;
    const { error } = await supabase.from("contact_lists").update({ contact_ids: [...new Set([...(l.contact_ids ?? []), id])] }).eq("id", listId);
    if (error) { toast.error(error.message); return; }
    await logActivity("contact", id, "list_contact_added", `Added to list ${l.name}`);
    qc.invalidateQueries();
  };
  const removeFromList = async (listId: string) => {
    const l = lists.find((x) => x.id === listId)!;
    await supabase.from("contact_lists").update({ contact_ids: (l.contact_ids ?? []).filter((x: string) => x !== id) }).eq("id", listId);
    qc.invalidateQueries();
  };

  return (
    <div className="space-y-6">
      <Link to="/prospects" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />Contacts</Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">{fullName(c)}</h1>
          <p className="mt-1 text-muted-foreground">{[c.job_title, company?.name].filter(Boolean).join(" · ") || "No role yet"}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Badge>{labelOf(LIFECYCLE, c.lifecycle_stage)}</Badge>
            <Badge variant="secondary">Score {c.lead_score}</Badge>
            {(c.tags ?? []).map((t: string) => <Badge key={t} variant="outline">{t}</Badge>)}
          </div>
        </div>
        <Button variant="outline" onClick={() => setEdit(true)}>Edit contact</Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle className="text-base">Details</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              {c.email && <a href={`mailto:${c.email}`} className="flex items-center gap-2 text-primary"><Mail className="size-4" />{c.email}</a>}
              {c.mobile && <p className="flex items-center gap-2"><Phone className="size-4" />{c.mobile}</p>}
              {c.linkedin_url && <a href={c.linkedin_url} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-primary"><Linkedin className="size-4" />LinkedIn</a>}
              <p className="text-muted-foreground">{[c.city, c.state, c.country].filter(Boolean).join(", ")}</p>
              <p>Source: {c.source} · Status: {c.status}</p>
              {extra.map((f) => c.custom_fields?.[f.key] != null && <p key={f.key}>{f.label}: {String(c.custom_fields[f.key])}</p>)}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">Lists</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {memberOf.map((l) => <Badge key={l.id} variant="secondary" className="cursor-pointer" onClick={() => removeFromList(l.id)}>{l.name} ×</Badge>)}
                {memberOf.length === 0 && <p className="text-sm text-muted-foreground">Not in any list.</p>}
              </div>
              <Select onValueChange={addToList}>
                <SelectTrigger><SelectValue placeholder="Add to list…" /></SelectTrigger>
                <SelectContent>{lists.filter((l) => !memberOf.includes(l)).map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent>
              </Select>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader className="flex-row items-center justify-between"><CardTitle className="text-base">Deals</CardTitle><Button size="sm" variant="outline" onClick={() => setDealOpen(true)}>Add deal</Button></CardHeader>
            <CardContent className="space-y-2">
              {myDeals.length === 0 && <p className="text-sm text-muted-foreground">No deals yet.</p>}
              {myDeals.map((d) => (
                <div key={d.id} className="flex items-center justify-between rounded-lg border p-3 text-sm">
                  <span className="font-medium">{d.name}</span>
                  <span className="flex items-center gap-2"><Badge variant="secondary">{labelOf(DEAL_STAGES, d.stage)}</Badge>{money(d.amount)}</span>
                </div>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex-row items-center justify-between"><CardTitle className="text-base">Tasks</CardTitle><Button size="sm" variant="outline" onClick={() => setTaskOpen(true)}>Add task</Button></CardHeader>
            <CardContent className="space-y-2">
              {myTasks.length === 0 && <p className="text-sm text-muted-foreground">No tasks yet.</p>}
              {myTasks.map((t) => (
                <div key={t.id} className="flex items-center justify-between rounded-lg border p-3 text-sm">
                  <span className={t.status === "completed" ? "line-through text-muted-foreground" : "font-medium"}>{t.title}</span>
                  <span className="text-muted-foreground">{t.due_at ? format(new Date(t.due_at), "d MMM, HH:mm") : ""}</span>
                </div>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">Notes</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <div className="flex gap-2">
                <Textarea rows={2} placeholder="Write a note…" value={note} onChange={(e) => setNote(e.target.value)} />
                <Button disabled={!note.trim()} onClick={() => saveNote.mutate({ entity_type: "contact", entity_id: id, body: note }, { onSuccess: () => { setNote(""); logActivity("contact", id, "note_created", "Added a note"); } })}>Add</Button>
              </div>
              {myNotes.map((n) => (
                <div key={n.id} className="group rounded-lg bg-muted p-3 text-sm">
                  <div className="flex justify-between"><span className="text-xs text-muted-foreground">{format(new Date(n.created_at), "d MMM yyyy, HH:mm")}</span>
                    <button className="opacity-0 group-hover:opacity-100" aria-label="Delete note" onClick={() => removeNote.mutate(n.id)}><Trash2 className="size-3.5 text-destructive" /></button></div>
                  <p className="mt-1 whitespace-pre-wrap">{n.body}</p>
                </div>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">Activity</CardTitle></CardHeader>
            <CardContent>
              <ol className="space-y-3 border-l pl-4">
                {timeline.slice(0, 50).map((a) => (
                  <li key={a.id} className="text-sm"><p>{a.summary}</p><p className="text-xs text-muted-foreground">{format(new Date(a.created_at), "d MMM yyyy, HH:mm")}</p></li>
                ))}
                {timeline.length === 0 && <li className="text-sm text-muted-foreground">No activity yet.</li>}
              </ol>
            </CardContent>
          </Card>
        </div>
      </div>

      <EntityForm open={edit} onOpenChange={setEdit} title="Edit contact" fields={ENTITIES.contacts.fields} extraFields={extra} initial={c}
        saving={save.isPending} onSubmit={(v) => save.mutate(v, { onSuccess: () => setEdit(false) })} />
      <EntityForm open={dealOpen} onOpenChange={setDealOpen} title="New deal" fields={ENTITIES.deals.fields}
        initial={{ id: "", contact_id: id, company_id: c.company_id } as never}
        saving={saveDeal.isPending} onSubmit={(v) => saveDeal.mutate({ ...v, id: undefined } as never, { onSuccess: () => setDealOpen(false) })} />
      <EntityForm open={taskOpen} onOpenChange={setTaskOpen} title="New task" fields={ENTITIES.tasks.fields}
        initial={{ id: "", contact_id: id } as never}
        saving={saveTask.isPending} onSubmit={(v) => saveTask.mutate({ ...v, id: undefined } as never, { onSuccess: () => setTaskOpen(false) })} />
    </div>
  );
}
