import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, Check, Loader2, Mail, RefreshCw, Search, Send, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { useRows } from '@/lib/crm-data';
import { listMailboxes } from '@/lib/mailboxes.functions';
import { assistEmailInboxReply, emailThreadMessages, listEmailInbox, saveEmailReview, sendEmailInboxReply, syncEmailInbox } from '@/lib/email-inbox.functions';
import { leadStage, replyOutcome } from '@/lib/email-inbox';
import { cn } from '@/lib/utils';
import { ListPagination } from './ListPagination';
import { usePagination } from '@/hooks/usePagination';
import { OutcomeButtons } from './OutcomeButtons';
import { ReplyTemplates } from './ReplyTemplates';
import type { OutcomeKey } from '@/lib/prospect-stage';

export function EmailInbox({ initialThreadId, embedded = false }: { initialThreadId?: string | null; embedded?: boolean }) {
  const qc = useQueryClient();
  const list = useServerFn(listEmailInbox), getMessages = useServerFn(emailThreadMessages), sync = useServerFn(syncEmailInbox), save = useServerFn(saveEmailReview), assist = useServerFn(assistEmailInboxReply), send = useServerFn(sendEmailInboxReply);
  const threads = useQuery({ queryKey: ['email-inbox'], queryFn: () => list() });
  const boxes = useQuery({ queryKey: ['mailboxes'], queryFn: () => listMailboxes() });
  const { data: people = [] } = useRows('profiles');
  const [selectedId, setSelectedId] = useState(initialThreadId ?? '');
  const [mailboxId, setMailboxId] = useState('');
  const [offset, setOffset] = useState(0);
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('all');
  const [busy, setBusy] = useState('');
  const [draft, setDraft] = useState('');
  const [classification, setClassification] = useState('unclassified');
  const [stage, setStage] = useState('new');
  const [nextStep, setNextStep] = useState('');
  const [returnAt, setReturnAt] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [reason, setReason] = useState('');
  const selected = threads.data?.find(t => t.id === selectedId);
  const rows = useMemo(() => (threads.data ?? []).filter(t => (stageFilter === 'all' || t.stage === stageFilter) && `${t.subject} ${t.preview} ${t.contacts?.email} ${t.contacts?.first_name} ${t.contacts?.last_name}`.toLowerCase().includes(search.toLowerCase())), [threads.data, stageFilter, search]);
  const pages = usePagination(rows, `${stageFilter}:${search}`);
  const messages = useQuery({ queryKey: ['email-thread', selectedId], enabled: !!selectedId, queryFn: () => getMessages({ data: { id: selectedId } }) });
  useEffect(() => { if (initialThreadId) setSelectedId(initialThreadId); }, [initialThreadId]);
  useEffect(() => { if (!mailboxId) { const first = boxes.data?.find(b => ['GOOGLE', 'OUTLOOK'].includes(b.provider)); if (first) setMailboxId(first.id); } }, [boxes.data, mailboxId]);
  useEffect(() => {
    if (!selected) return;
    setDraft(selected.draft); setClassification(selected.classification); setStage(selected.stage); setNextStep(selected.next_step); setAssigneeId(selected.assignee_id ?? ''); setReason('');
    const d = selected.return_at ? new Date(selected.return_at) : null;
    setReturnAt(d ? new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0,16) : '');
  }, [selectedId, selected?.id, selected?.updated_at]);
  const refresh = async () => { await Promise.all([qc.invalidateQueries({ queryKey: ['email-inbox'] }), qc.invalidateQueries({ queryKey: ['email-thread', selectedId] }), qc.invalidateQueries({ queryKey: ['unified-inbox'] })]); };
  const run = async (kind: string, work: () => Promise<void>) => { if (busy) return; setBusy(kind); try { await work(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(''); } };
  const syncBatch = () => run('sync', async () => {
    const result = await sync({ data: { mailboxId, offset } });
    setOffset(result.nextOffset ?? 0); await refresh();
    if (result.failures.length) toast.error(result.failures[0]);
    else toast.success(`${result.synced} conversations updated${result.nextOffset === null ? '' : ' — more available'}`);
  });
  const saveReview = () => run('save', async () => {
    if (!selected) return;
    await save({ data: { id: selected.id, revision: selected.last_inbound_at, classification: replyOutcome.parse(classification), stage: leadStage.parse(stage), nextStep, returnAt: returnAt ? new Date(returnAt).toISOString() : null, draft, assigneeId: assigneeId || null } });
    await refresh(); toast.success('Reply review saved');
  });
  const markOutcome = (outcome: OutcomeKey) => run('outcome', async () => {
    if (!selected) return;
    const nextStage = outcome === 'booked' ? 'demo' : outcome === 'interested' ? 'hot' : 'lost';
    await save({ data: { id: selected.id, revision: selected.last_inbound_at, classification: outcome, stage: nextStage, nextStep, returnAt: null, draft, assigneeId: assigneeId || null } });
    await refresh(); await qc.invalidateQueries({ queryKey: ['outreach-board'] }); toast.success('Outcome saved');
  });
  const suggest = () => run('ai', async () => {
    if (!selected) return;
    const result = await assist({ data: { id: selected.id } });
    await refresh();
    setDraft(result.suggested_reply); setClassification(result.classification); setReason(result.sentiment_reason);
    if (result.classification === 'interested') setStage('hot');
    toast.success('Reply draft ready for review');
  });
  const sendReply = () => run('send', async () => {
    if (!selected) return;
    await send({ data: { id: selected.id, text: draft, revision: selected.last_inbound_at, key: crypto.randomUUID() } });
    setDraft(''); await refresh(); toast.success('Reply accepted by your email provider');
  });
  const name = (t: NonNullable<typeof threads.data>[number]) => [t.contacts?.first_name,t.contacts?.last_name].filter(Boolean).join(' ') || t.contacts?.email || 'Email lead';
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-2">
      <Select value={mailboxId} onValueChange={v => { setMailboxId(v); setOffset(0); }}><SelectTrigger aria-label="Email sending account" className="w-full sm:w-64"><SelectValue placeholder="Choose email account" /></SelectTrigger><SelectContent>{(boxes.data ?? []).filter(b => ['GOOGLE','OUTLOOK'].includes(b.provider)).map(b => <SelectItem key={b.id} value={b.id}>{b.email}</SelectItem>)}</SelectContent></Select>
      <Button variant="outline" disabled={!!busy || !mailboxId} onClick={syncBatch}>{busy === 'sync' ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}{offset ? 'Sync next batch' : 'Sync replies'}</Button>
      {(boxes.data ?? []).some(b => b.provider === 'MAIL') && <Badge variant="outline">SMTP: sending only</Badge>}
    </div>
    {(threads.error || boxes.error) && <p role="alert" className="text-sm text-destructive">{threads.error?.message ?? boxes.error?.message}</p>}
    <div className={embedded ? "min-w-0" : "grid gap-4 lg:grid-cols-[minmax(240px,320px)_minmax(0,1fr)]"}>
      {!embedded && <section aria-label="Email conversations" className={cn('min-w-0 border-y', selected && 'hidden lg:block')}>
        <div className="space-y-3 py-3"><div className="relative"><Search className="absolute left-3 top-3 size-4 text-muted-foreground" /><Input aria-label="Search email replies" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search replies" className="pl-9" /></div><Select value={stageFilter} onValueChange={setStageFilter}><SelectTrigger aria-label="Pipeline stage filter"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All stages</SelectItem>{leadStage.options.map(s => <SelectItem key={s} value={s}>{s === 'demo' ? 'Demo' : s.charAt(0).toUpperCase() + s.slice(1)}</SelectItem>)}</SelectContent></Select></div>
        <div className="divide-y">{pages.pageRows.map(t => <Button key={t.id} variant="ghost" onClick={() => setSelectedId(t.id)} className={cn('h-24 w-full justify-start whitespace-normal rounded-none text-left', selectedId === t.id && 'bg-accent')}><span className="min-w-0 flex-1"><span className="flex items-center justify-between gap-2"><span className="truncate font-medium">{name(t)}</span><Badge variant="secondary" className="capitalize">{t.stage}</Badge></span><span className="mt-1 block truncate text-xs">{t.subject}</span><span className="mt-1 block truncate text-xs text-muted-foreground">{t.preview}</span></span></Button>)}</div>
        {!pages.pageRows.length && <p className="py-8 text-center text-sm text-muted-foreground">{threads.isLoading ? 'Loading replies…' : 'No matching replies'}</p>}
        <ListPagination {...pages} />
      </section>}
      {selected ? <section aria-label="Email reply thread" className="min-w-0 space-y-4">
        <div className="flex items-start gap-2 border-b pb-3"><Button size="icon" variant="ghost" title="Back to email conversations" aria-label="Back to email conversations" className="lg:hidden" onClick={() => setSelectedId('')}><ArrowLeft className="size-4" /></Button><div className="min-w-0 flex-1"><h2 className="break-words font-semibold">{selected.subject}</h2><Link to="/prospects/$id" params={{ id: selected.contact_id }} className="text-sm text-primary hover:underline">{name(selected)}</Link><p className="break-all text-xs text-muted-foreground">{boxes.data?.find(b => b.id === selected.mailbox_id)?.email}</p></div></div>
        <OutcomeButtons value={classification} busy={!!busy} onChange={markOutcome} />
        <div className="max-h-[480px] space-y-3 overflow-y-auto" aria-label="Email messages">{messages.error && <p role="alert" className="text-sm text-destructive">{messages.error.message}</p>}{messages.isLoading && <p className="text-sm text-muted-foreground">Loading messages…</p>}{(messages.data ?? []).map(m => <article key={m.id} className={cn('max-w-[95%] rounded-md p-3 text-sm', m.direction === 'outbound' ? 'ml-auto bg-accent' : 'bg-muted')}><div className="mb-2 flex flex-wrap justify-between gap-2 text-xs text-muted-foreground"><span className="break-all">{m.sender_email}</span><span>{new Date(m.message_at).toLocaleString()}</span></div><p className="whitespace-pre-wrap break-words">{m.body}</p>{['reserved','uncertain'].includes(m.status) && <Badge variant="destructive" className="mt-2">Delivery needs review in original mailbox</Badge>}</article>)}</div>
        <div className="space-y-2 border-t pt-3"><div className="flex flex-wrap items-center gap-2"><Button size="sm" variant="outline" disabled={!!busy} onClick={suggest}>{busy === 'ai' ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}Suggest reply</Button><ReplyTemplates disabled={!!busy} contact={selected.contacts} onInsert={v => setDraft(d => d ? `${d}
${v}` : v)} />{reason && <p className="min-w-0 flex-1 text-xs text-muted-foreground">{reason}</p>}</div><Textarea aria-label="Email reply draft" value={draft} onChange={e => setDraft(e.target.value)} maxLength={16000} rows={5} placeholder="Write a reply" /><div className="flex justify-end"><Button onClick={sendReply} disabled={!!busy || !draft.trim() || (messages.data ?? []).some(m => ['reserved','uncertain'].includes(m.status))}>{busy === 'send' ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}Send reply</Button></div></div>
        <div className="grid gap-3 border-t pt-4 sm:grid-cols-2"><label className="space-y-1 text-xs">Outcome<Select value={classification} onValueChange={setClassification}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{replyOutcome.options.map(v => <SelectItem key={v} value={v}>{v.replaceAll('_',' ')}</SelectItem>)}</SelectContent></Select></label><label className="space-y-1 text-xs">Pipeline stage<Select value={stage} onValueChange={setStage}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{leadStage.options.map(v => <SelectItem key={v} value={v}>{v}</SelectItem>)}</SelectContent></Select></label><label className="space-y-1 text-xs">Assigned to<Select value={assigneeId || 'none'} onValueChange={v => setAssigneeId(v === 'none' ? '' : v)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Unassigned</SelectItem>{people.map(p => <SelectItem key={p.id} value={String(p.id)}>{String(p.full_name || p.email || 'Teammate')}</SelectItem>)}</SelectContent></Select></label>{['out_of_office','later'].includes(classification) && <label className="space-y-1 text-xs">Reviewed return / follow-up date<Input type="datetime-local" value={returnAt} onChange={e => setReturnAt(e.target.value)} /></label>}<label className="space-y-1 text-xs sm:col-span-2">Next step / referral to review<Textarea value={nextStep} onChange={e => setNextStep(e.target.value)} maxLength={2000} rows={2} /></label></div><div className="flex justify-end"><Button variant="outline" disabled={!!busy} onClick={saveReview}>{busy === 'save' ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}Save review</Button></div>
      </section> : <div className="hidden min-h-80 items-center justify-center text-muted-foreground lg:flex"><Mail className="mr-2 size-5" /><p className="text-sm">Select an email conversation</p></div>}
    </div>
  </div>;
}