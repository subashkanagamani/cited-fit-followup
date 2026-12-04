import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { Check, CheckSquare, Clock, Copy, ExternalLink, Eye, ListChecks, MessageSquare, Phone, Plus, SkipForward, UserPlus, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { PageHeader, FilterChip } from "@/components/crm/PageHeader";
import { EntityForm } from "@/components/crm/EntityForm";
import { supabase } from "@/integrations/supabase/client";
import { ENTITIES } from "@/lib/crm-config";
import { fullName, useRows, useSave, type Row } from "@/lib/crm-data";
import { ACTION_LABEL, fillStep, finishLinkedinStep } from "@/lib/linkedin-steps";
import { useNeedsReply } from "@/lib/inbox-queries";
import { useOutreachBoard } from "@/lib/outreach-board";
import { initials, shortWhen } from "@/lib/dates";
import { pageHead } from "@/lib/page-head";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/tasks")({
  head: () => pageHead('Tasks', 'Manual LinkedIn steps, replies to answer and your own follow-ups, starting with what is due today.'),
  component: TasksPage,
});

type When = 'today' | 'overdue' | 'upcoming' | 'done';
type Kind = 'step' | 'reply' | 'task';
type Item = { key: string; kind: Kind; icon: LucideIcon; title: string; sub: string; when: When; due: string | null; raw: Row; call?: boolean };
const GROUPS: { kind: Kind; title: string; hint: string }[] = [
  { kind: 'step', title: 'Manual LinkedIn steps', hint: 'Created by your campaigns when a step needs you to act on LinkedIn' },
  { kind: 'reply', title: 'Replies to answer', hint: 'Created automatically when a prospect replies' },
  { kind: 'task', title: 'Your tasks', hint: 'Calls, meetings and follow-ups you added' },
];

function whenOf(due: string | null, done: boolean): When {
  if (done) return 'done';
  if (!due) return 'upcoming';
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const t = new Date(due).getTime();
  return t < start.getTime() ? 'overdue' : t < start.getTime() + 86400000 ? 'today' : 'upcoming';
}

function TasksPage() {
  const qc = useQueryClient();
  const [when, setWhen] = useState<When>('today');
  const [type, setType] = useState<'all' | 'step' | 'reply' | 'call'>('all');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const save = useSave("tasks", "task", "title");
  const { data: tasks = [] } = useRows("tasks");
  const { data: contacts = [] } = useRows("contacts");
  const { data: board } = useOutreachBoard();
  const { data: replies = [] } = useNeedsReply();
  const { data: steps = [] } = useQuery({ queryKey: ["linkedin_tasks", "manual"], queryFn: async () => { const { data, error } = await supabase.from("linkedin_tasks").select("*").eq("automated", false).in("status", ["pending", "done"]).order("due_at").limit(500); if (error) throw error; return data ?? []; } });
  const person = useMemo(() => new Map(contacts.map(c => [c.id, c])), [contacts]);

  const items: Item[] = [
    ...steps.map((s): Item => { const c = person.get(s.contact_id); const name = fullName(c) || 'a prospect'; const view = s.action === 'view_profile'; return { key: `step:${s.id}`, kind: 'step', icon: view ? Eye : s.action === 'send_message' ? MessageSquare : UserPlus, title: view ? `View profile: ${name}` : `${ACTION_LABEL[s.action] ?? s.action} to ${name}`.replace('Withdraw request to', 'Withdraw request to'), sub: [board?.campaignName.get(s.campaign_id), `Step ${s.step_order}`, s.message ? 'note ready' : ''].filter(Boolean).join(' · '), when: whenOf(s.due_at, s.status === 'done'), due: s.due_at, raw: s }; }),
    ...replies.map((r): Item => ({ key: `reply:${r.key}`, kind: 'reply', icon: MessageSquare, title: `Reply to ${r.name}`, sub: `${r.preview} · ${shortWhen(r.at)}`, when: 'today', due: r.at, raw: r })),
    ...tasks.filter(t => t.status !== 'cancelled').map((t): Item => ({ key: `task:${t.id}`, kind: 'task', icon: t.task_type === 'call' ? Phone : CheckSquare, title: t.title, sub: [fullName(person.get(t.contact_id)), t.description].filter(Boolean).join(' · ') || 'Follow-up', when: whenOf(t.due_at, t.status === 'completed'), due: t.due_at, raw: t, call: t.task_type === 'call' })),
  ];
  const ofType = (i: Item) => type === 'all' || (type === 'call' ? !!i.call : i.kind === type);
  const count = (w: When) => items.filter(i => i.when === w).length;
  const shown = items.filter(i => i.when === when && ofType(i));
  const selected = shown.find(i => i.key === selectedKey) ?? shown[0];
  const refresh = () => qc.invalidateQueries();
  const complete = async (i: Item) => {
    if (i.kind === 'reply') return;
    try { if (i.kind === 'step') await finishLinkedinStep(i.raw, 'done'); else await save.mutateAsync({ id: i.raw.id, status: 'completed', title: i.raw.title }); if (i.kind === 'step') toast.success('Marked as sent'); } catch (e) { toast.error((e as Error).message); }
    void refresh();
  };
  const skip = async (i: Item) => { try { await finishLinkedinStep(i.raw, 'skipped'); toast.success('Step skipped'); } catch (e) { toast.error((e as Error).message); } void refresh(); };
  const copy = (text: string) => { void navigator.clipboard.writeText(text); toast.success('Note copied'); };
  const dueLabel = (i: Item) => i.when === 'done' ? 'Done' : i.when === 'today' ? 'Today' : i.due ? shortWhen(i.due) : 'No date';
  const emptyText: Record<When, string> = { today: 'Nothing is due today. Manual LinkedIn steps, replies waiting for you and your own follow-ups show up here.', overdue: 'Nothing is overdue.', upcoming: 'Nothing is scheduled yet. Add a task to plan a call or follow-up.', done: 'Tasks you complete are kept here.' };

  return (
    <div className="space-y-5">
      <PageHeader title="Tasks" subtitle={`${format(new Date(), 'EEEE, d MMM')} · ${count('today')} due today`}>
        <Button className="h-10" onClick={() => setFormOpen(true)}><Plus />New task</Button>
      </PageHeader>
      <div className="flex flex-wrap items-center gap-2">
        {([['today', 'Due today'], ['overdue', 'Overdue'], ['upcoming', 'Upcoming'], ['done', 'Done']] as const).map(([v, l]) => <FilterChip key={v} active={when === v} onClick={() => setWhen(v)} count={v === 'done' ? undefined : count(v)}>{l}</FilterChip>)}
        <span className="ml-auto flex flex-wrap gap-2">
          {([['all', 'All types'], ['step', 'LinkedIn steps'], ['reply', 'Replies'], ['call', 'Calls']] as const).map(([v, l]) => <FilterChip key={v} active={type === v} onClick={() => setType(v)} count={v === 'all' ? undefined : items.filter(i => i.when === when && (v === 'call' ? !!i.call : i.kind === v)).length}>{l}</FilterChip>)}
        </span>
      </div>

      {!shown.length ? <div className="surface px-6 py-16 text-center"><ListChecks className="mx-auto mb-3 size-8 text-muted-foreground/50" /><p className="font-semibold">{when === 'today' ? 'You’re clear for today' : 'Nothing here'}</p><p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{emptyText[when]}</p><Button variant="outline" className="mt-4" onClick={() => setFormOpen(true)}><Plus />New task</Button></div> : (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="space-y-6">
            {GROUPS.map(g => { const rows = shown.filter(i => i.kind === g.kind); if (!rows.length) return null; return (
              <section key={g.kind} className="surface overflow-hidden">
                <header className="px-6 py-4"><h2 className="text-base font-semibold">{g.title}</h2><p className="text-sm text-muted-foreground">{g.hint}</p></header>
                <ul>{rows.map(i => { const c = person.get(i.raw.contact_id); return (
                  <li key={i.key} className={cn('flex items-center gap-4 border-l-[3px] border-t border-l-transparent px-6 py-3.5', selected?.key === i.key && 'border-l-primary bg-accent/60')}>
                    {i.kind === 'reply' ? <span className="size-4 shrink-0" /> : <Checkbox checked={i.when === 'done'} disabled={i.when === 'done'} onCheckedChange={() => complete(i)} aria-label={`Complete: ${i.title}`} />}
                    <button type="button" className="flex min-w-0 flex-1 items-center gap-4 text-left" onClick={() => setSelectedKey(i.key)}>
                      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-primary"><i.icon className="size-[18px]" /></span>
                      <span className="min-w-0 flex-1"><span className={cn('block truncate text-[15px] font-medium', i.when === 'done' && 'text-muted-foreground line-through')}>{i.title}</span><span className="block truncate text-sm text-muted-foreground">{i.sub}</span></span>
                    </button>
                    {i.kind === 'reply' ? <Link to="/inbox" search={{ c: i.raw.key }} className="hidden shrink-0 text-sm font-semibold text-primary hover:underline sm:block">Open in Inbox</Link>
                      : i.kind === 'step' && i.raw.message && i.raw.action !== 'view_profile' ? <button type="button" className="hidden shrink-0 text-sm font-semibold text-primary hover:underline sm:block" onClick={() => copy(fillStep(i.raw.message, c))}>Copy note</button>
                      : i.kind === 'step' && c?.linkedin_url ? <a href={c.linkedin_url} target="_blank" rel="noopener noreferrer" className="hidden shrink-0 text-sm font-semibold text-primary hover:underline sm:block">Open profile</a> : null}
                    <span className={cn('flex w-20 shrink-0 items-center gap-1.5 text-sm font-medium', i.when === 'overdue' ? 'text-destructive' : i.when === 'today' ? 'text-highlight-foreground' : 'text-muted-foreground')}><Clock className="size-3.5" />{dueLabel(i)}</span>
                  </li>
                ); })}</ul>
              </section>
            ); })}
          </div>

          {selected && (() => { const c = person.get(selected.raw.contact_id); const name = selected.kind === 'reply' ? selected.raw.name : fullName(c); const note = selected.kind === 'step' && selected.raw.message ? fillStep(selected.raw.message, c) : ''; return (
            <aside aria-label="Task details" className="surface space-y-5 p-6 xl:sticky xl:top-24">
              <span className="inline-flex rounded-md bg-accent px-2 py-1 text-xs font-semibold text-primary">{selected.kind === 'step' ? 'LinkedIn step' : selected.kind === 'reply' ? 'Reply' : selected.call ? 'Call' : 'Task'} · {dueLabel(selected).toLowerCase() === 'today' ? 'due today' : dueLabel(selected)}</span>
              <h2 className="text-xl font-semibold leading-snug">{selected.title}</h2>
              {name && <div className="flex items-center gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-full bg-warning-soft text-sm font-bold text-highlight-foreground">{initials(name)}</span><div className="min-w-0"><p className="truncate font-semibold">{name}</p><p className="truncate text-sm text-muted-foreground">{selected.kind === 'step' ? board?.campaignName.get(selected.raw.campaign_id) : selected.kind === 'reply' ? 'Waiting for your reply' : c?.job_title || ''}</p></div></div>}
              {note && <div className="rounded-xl bg-muted/70 p-4"><p className="mb-2 text-xs font-bold text-muted-foreground">{selected.raw.action === 'send_message' ? 'Message' : 'Connection note'}</p><p className="whitespace-pre-wrap text-[15px] leading-6">{note}</p></div>}
              {selected.kind === 'reply' && <div className="rounded-xl bg-muted/70 p-4"><p className="mb-2 text-xs font-bold text-muted-foreground">Their last message</p><p className="text-[15px] leading-6">{selected.raw.preview}</p></div>}
              {selected.kind === 'task' && selected.raw.description && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{selected.raw.description}</p>}
              <div className="flex flex-wrap gap-2">
                {note && <Button variant="outline" onClick={() => copy(note)}><Copy />Copy note</Button>}
                {selected.kind !== 'reply' && c?.linkedin_url && <Button variant="outline" asChild><a href={c.linkedin_url} target="_blank" rel="noopener noreferrer"><ExternalLink />Open profile</a></Button>}
                {selected.kind === 'step' && selected.when !== 'done' && <Button variant="ghost" onClick={() => skip(selected)}><SkipForward />Skip</Button>}
              </div>
              {selected.kind === 'reply' ? <Button className="h-11 w-full" asChild><Link to="/inbox" search={{ c: selected.raw.key }}><MessageSquare />Open in Inbox</Link></Button>
                : selected.when !== 'done' && <Button className="h-11 w-full" onClick={() => complete(selected)}><Check />{selected.kind === 'step' ? (selected.raw.action === 'view_profile' ? 'Mark as viewed' : 'Mark as sent') : 'Mark as done'}</Button>}
              {selected.kind === 'step' && selected.when !== 'done' && <p className="text-sm text-muted-foreground">Marking it done moves {c?.first_name || 'the prospect'} forward and schedules the next step.</p>}
            </aside>
          ); })()}
        </div>
      )}
      <EntityForm open={formOpen} onOpenChange={setFormOpen} fields={ENTITIES.tasks.fields} initial={null} title="New task" saving={save.isPending} onSubmit={v => save.mutate(v, { onSuccess: () => setFormOpen(false) })} />
    </div>
  );
}
