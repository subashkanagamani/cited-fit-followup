import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ArrowLeft, CalendarCheck, Check, Linkedin, Loader2, Mail, MessageCircle, MessageSquare, Plus, RefreshCw, Search, Sparkles, UserRound, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { supabase } from '@/integrations/supabase/client';
import { useSession } from '@/hooks/useAuth';
import { linkedinMessages, replyLinkedinMessage } from '@/lib/linkedin.functions';
import { assistOutreachReply, markConversationOutcome, outreachAccounts } from '@/lib/outreach.functions';
import { cachedInbox, freshInbox } from '@/lib/inbox-queries';
import { needsReply, type InboxItem } from '@/lib/unified-inbox';
import { isUnread, useInboxSeen, useMarkSeen } from '@/lib/inbox-seen';
import { useOutreachBoard } from '@/lib/outreach-board';
import { OUTCOMES, type OutcomeKey, type Stage } from '@/lib/prospect-stage';
import { useRows, useSave } from '@/lib/crm-data';
import { shortWhen } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { ConversationAvatar } from './InboxContactDetails';
import { StageBadge } from './StageBadge';
import { FilterChip } from './PageHeader';
import { EmailInbox } from './EmailInbox';
import { WhatsappConversation } from './WhatsappConversation';
import { ReplyTemplates } from './ReplyTemplates';
import { ChannelProspectDetails } from './ChannelProspectDetails';

type Filter = 'unread' | 'needs' | 'all' | 'hot' | 'linkedin' | 'email' | 'whatsapp' | 'mine';
const CHANNEL = { linkedin: { icon: Linkedin, label: 'LinkedIn' }, email: { icon: Mail, label: 'Email' }, whatsapp: { icon: MessageCircle, label: 'WhatsApp' } } as const;
const STATUS_OPTIONS: [string, string][] = [['any', 'Any status'], ['unlabelled', 'Not labelled yet'], ['interested', 'Interested'], ['meeting', 'Meeting booked'], ['won', 'Won'], ['later', 'Later'], ['referral', 'Referral'], ['out_of_office', 'Out of office'], ['not_interested', 'Not interested']];
const dayLabel = (v: string) => { const d = new Date(v); return Number.isNaN(d.getTime()) ? '' : d.toDateString() === new Date().toDateString() ? 'Today' : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }); };
const clock = (v: string) => { const d = new Date(v); return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); };

/** One inbox for every channel and every sending account. Opens on "Needs reply". */
export function Inbox({ selectedKey, onSelect, switcher }: { selectedKey: string | undefined; onSelect: (key: string | undefined) => void; switcher?: ReactNode }) {
  const qc = useQueryClient();
  const cached = useQuery(cachedInbox);
  const fresh = useQuery(freshInbox);
  const rows = fresh.data ?? cached.data ?? [];
  const accountsFn = useServerFn(outreachAccounts);
  const { data: accounts = [] } = useQuery({ queryKey: ['outreach-accounts'], queryFn: () => accountsFn() });
  const { data: board } = useOutreachBoard();
  const [filter, setFilter] = useState<Filter>('unread');
  const { data: seen } = useInboxSeen();
  const markSeen = useMarkSeen();
  const [account, setAccount] = useState('all');
  // Unibox-style: filter by lead status (from the pipeline stage and the reply label) and by campaign.
  const [status, setStatus] = useState('any');
  const [campaign, setCampaign] = useState('all');
  const [search, setSearch] = useState('');
  const [detailsOpen, setDetailsOpen] = useState(false);
  const accountName = (id?: string) => accounts.find(a => a.id === id)?.name || 'LinkedIn account';
  const stageFor = (r: InboxItem): Stage => (r.contactId && board?.byContact.get(r.contactId)?.stage) || 'replied';
  const statusOf = (r: InboxItem) => { const st = stageFor(r); return st === 'meeting' || st === 'won' ? st : st === 'interested' || r.classification === 'interested' ? 'interested' : st === 'lost' || r.classification === 'not_interested' ? 'not_interested' : r.classification && r.classification !== 'unclassified' ? r.classification : 'unlabelled'; };
  const campaignOf = (r: InboxItem) => (r.contactId && board?.byContact.get(r.contactId)?.campaignId) || null;
  const inAccount = rows.filter(r => (account === 'all' || r.accountId === account) && (status === 'any' || statusOf(r) === status) && (campaign === 'all' || campaignOf(r) === campaign));
  const campaignsInInbox = [...new Set(rows.map(campaignOf).filter((c): c is string => !!c))].map(id => ({ id, name: board?.campaignName.get(id) ?? 'Campaign' }));
  // WhatsApp conversations carry an assignee and open/resolved status (shared inbox).
  const { user } = useSession();
  const { data: waConvs } = useQuery({ queryKey: ['wa-conv-states'], refetchInterval: 30000, queryFn: async () => {
    const { data } = await (supabase as unknown as { from: (t: string) => any }).from('whatsapp_conversations').select('address,status,assigned_to').limit(5000); // eslint-disable-line @typescript-eslint/no-explicit-any
    return new Map(((data ?? []) as { address: string; status: string; assigned_to: string | null }[]).map(c => [`wa:${c.address}`, c]));
  } });
  const resolved = (r: InboxItem) => waConvs?.get(r.key)?.status === 'resolved';
  const mine = (r: InboxItem) => !!user && waConvs?.get(r.key)?.assigned_to === user.id;
  const needs = (r: InboxItem) => needsReply(r) && !resolved(r);
  const counts = { unread: inAccount.filter(r => isUnread(r, seen)).length, needs: inAccount.filter(needs).length, all: inAccount.length, mine: inAccount.filter(mine).length };
  const shown = useMemo(() => inAccount.filter(r => (filter === 'unread' ? isUnread(r, seen) || r.key === selectedKey : filter === 'needs' ? needs(r) : filter === 'mine' ? mine(r) : filter === 'all' ? true : filter === 'hot' ? r.hot : r.channel === filter) && `${r.name} ${r.preview}`.toLowerCase().includes(search.toLowerCase())), [inAccount, filter, search, waConvs, user?.id]);
  const selected = rows.find(r => r.key === selectedKey);
  // Opening from a link (Home, Pipeline) counts as opening too, and a new reply in the open thread is seen at once.
  useEffect(() => { markSeen(selected); }, [selected?.key, selected?.at, markSeen]);
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['unified-inbox'] }); };
  const empty = filter === 'needs' && !search
    ? { title: 'You’re all caught up', text: 'When a prospect replies and nobody has answered, the conversation appears here.' }
    : { title: 'No conversations match', text: rows.length ? 'Try another filter or clear the search.' : 'Replies to your campaigns will appear here.' };

  return (
    <div className="inbox-shell">
      <section aria-label="Conversations" className={cn('flex flex-col border-r', selected && 'hidden min-[900px]:flex')}>
        <div className="space-y-3 p-5 pb-3">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-2xl font-semibold">Inbox</h1>
            <div className="flex items-center gap-1">
              <Select value={account} onValueChange={setAccount}><SelectTrigger aria-label="Sending account" className="h-8 w-auto gap-1 border-0 bg-transparent px-2 text-sm text-muted-foreground shadow-none"><SelectValue /></SelectTrigger><SelectContent align="end"><SelectItem value="all">All accounts</SelectItem>{accounts.map(a => <SelectItem key={a.id} value={a.id}>{a.name || 'LinkedIn account'}</SelectItem>)}</SelectContent></Select>
              <Button size="icon" variant="ghost" className="size-8" aria-label="Refresh inbox" title={fresh.isFetching ? 'Checking for new messages…' : 'Refresh inbox'} disabled={fresh.isFetching} onClick={refresh}><RefreshCw className={cn('size-4', fresh.isFetching && 'animate-spin')} /></Button>
            </div>
          </div>
          {switcher}
          <div className="relative"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Search conversations" className="h-10 border-0 bg-muted pl-9" placeholder="Search conversations" value={search} onChange={e => setSearch(e.target.value)} /></div>
          <div className="flex gap-2">
            <Select value={status} onValueChange={setStatus}><SelectTrigger aria-label="Lead status" className="h-9 flex-1 bg-card text-sm"><SelectValue /></SelectTrigger><SelectContent>{STATUS_OPTIONS.map(([v, l]) => <SelectItem key={v} value={v}>{l}{v !== 'any' ? ` (${rows.filter(r => statusOf(r) === v).length})` : ''}</SelectItem>)}</SelectContent></Select>
            <Select value={campaign} onValueChange={setCampaign}><SelectTrigger aria-label="Campaign" className="h-9 flex-1 bg-card text-sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All campaigns</SelectItem>{campaignsInInbox.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select>
          </div>
          <div className="flex flex-wrap gap-2">
            <FilterChip active={filter === 'unread'} onClick={() => setFilter('unread')} count={counts.unread}>Unread</FilterChip>
            <FilterChip active={filter === 'needs'} onClick={() => setFilter('needs')} count={counts.needs}>Needs reply</FilterChip>
            <FilterChip active={filter === 'all'} onClick={() => setFilter('all')} count={counts.all}>All</FilterChip>
            {counts.mine > 0 && <FilterChip active={filter === 'mine'} onClick={() => setFilter('mine')} count={counts.mine}>Assigned to me</FilterChip>}
            <FilterChip active={filter === 'hot'} onClick={() => setFilter('hot')}>Hot</FilterChip>
            {(['linkedin', 'email', 'whatsapp'] as const).map(c => <FilterChip key={c} active={filter === c} onClick={() => setFilter(c)}>{CHANNEL[c].label}</FilterChip>)}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t">
          {(fresh.error || cached.error) && !rows.length && <p role="alert" className="p-5 text-sm text-destructive">{(fresh.error ?? cached.error)?.message}</p>}
          {cached.isPending && !rows.length && <p className="flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading conversations…</p>}
          {shown.map(r => { const C = CHANNEL[r.channel]; const waiting = needsReply(r); const unread = isUnread(r, seen); return (
            <button key={r.key} type="button" onClick={() => { markSeen(r); onSelect(r.key); }} aria-current={r.key === selectedKey ? 'true' : undefined} className={cn('flex w-full items-start gap-3 border-b border-l-[3px] border-l-transparent px-5 py-4 text-left transition-colors hover:bg-accent/50', r.key === selectedKey && 'border-l-primary bg-accent/60')}>
              <ConversationAvatar name={r.name} picture={r.picture} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">{unread && <span className="size-2 shrink-0 self-center rounded-full bg-primary" aria-label="Unread" />}<span className={cn('min-w-0 flex-1 truncate text-[15px]', unread ? 'font-bold' : waiting ? 'font-semibold' : 'font-medium')}>{r.name}</span><time className={cn('shrink-0 text-xs', waiting ? 'font-semibold text-primary' : 'text-muted-foreground')}>{shortWhen(r.at)}</time></span>
                <span className={cn('mt-0.5 block truncate text-sm', waiting ? 'text-foreground' : 'text-muted-foreground')}>{r.preview}</span>
                <span className="mt-1.5 flex items-center gap-2 text-xs text-muted-foreground"><C.icon className="size-3.5 shrink-0 text-primary" aria-label={C.label} /><span className="min-w-0 flex-1 truncate">{r.channel === 'linkedin' ? `via ${accountName(r.accountId)}` : C.label}</span><StageBadge stage={stageFor(r)} small /></span>
              </span>
            </button>
          ); })}
          {!cached.isPending && !shown.length && <div className="px-8 py-14 text-center"><MessageSquare className="mx-auto mb-3 size-7 text-muted-foreground/50" /><p className="text-sm font-medium">{empty.title}</p><p className="mt-1 text-sm text-muted-foreground">{empty.text}</p>{filter === 'needs' && rows.length > 0 && <Button variant="outline" size="sm" className="mt-4" onClick={() => setFilter('all')}>Show all conversations</Button>}</div>}
        </div>
      </section>

      {!selected ? <section className="col-span-1 hidden flex-col items-center justify-center bg-background px-8 text-center min-[900px]:flex xl:col-span-2"><div className="mb-4 grid size-14 place-items-center rounded-full bg-accent"><MessageSquare className="size-6 text-primary" /></div><h2 className="text-base font-semibold">Pick a conversation</h2><p className="mt-1 max-w-72 text-sm text-muted-foreground">Read the thread, reply, and mark the outcome so the Pipeline stays up to date.</p></section>
        : selected.channel === 'linkedin' && selected.accountId && selected.chatId ? <LinkedinThread key={selected.key} item={selected} accountId={selected.accountId} chatId={selected.chatId} canSend={!!accounts.find(a => a.id === selected.accountId)?.can_send} accountName={accountName(selected.accountId)} stage={stageFor(selected)} onBack={() => onSelect(undefined)} detailsOpen={detailsOpen} setDetailsOpen={setDetailsOpen} />
        : selected.channel === 'whatsapp' ? <WhatsappConversation key={selected.key} item={selected} stage={stageFor(selected)} onBack={() => onSelect(undefined)} />
        : <><section className="col-span-1 flex flex-col overflow-y-auto bg-background p-5"><Button variant="ghost" size="sm" className="mb-3 self-start min-[900px]:hidden" onClick={() => onSelect(undefined)}><ArrowLeft />Back</Button><EmailInbox initialThreadId={selected.key.slice(3)} embedded /></section><ChannelProspectDetails item={selected} stage={stageFor(selected)} /></>}
    </div>
  );
}

function LinkedinThread({ item, accountId, chatId, canSend, accountName, stage, onBack, detailsOpen, setDetailsOpen }: { item: InboxItem; accountId: string; chatId: string; canSend: boolean; accountName: string; stage: Stage; onBack: () => void; detailsOpen: boolean; setDetailsOpen: (o: boolean) => void }) {
  const qc = useQueryClient();
  const getMessages = useServerFn(linkedinMessages);
  const reply = useServerFn(replyLinkedinMessage);
  const assist = useServerFn(assistOutreachReply);
  const mark = useServerFn(markConversationOutcome);
  const saveTask = useSave('tasks', 'task', 'title');
  const saveNote = useSave('notes');
  const { data: contacts = [] } = useRows('contacts');
  const { data: companies = [] } = useRows('companies');
  const { data: board } = useOutreachBoard();
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'send' | 'assist' | OutcomeKey | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const messages = useInfiniteQuery({ queryKey: ['li-messages', accountId, chatId], initialPageParam: undefined as string | undefined, queryFn: ({ pageParam }) => getMessages({ data: { accountId, chatId, cursor: pageParam } }), getNextPageParam: last => last.cursor ?? undefined, retry: false });
  const all = [...(messages.data?.pages.flatMap(p => p.items) ?? [])].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [messages.dataUpdatedAt]);
  const contact = contacts.find(c => c.id === item.contactId);
  const company = companies.find(c => c.id === contact?.company_id)?.name as string | undefined;
  const progress = item.contactId ? board?.byContact.get(item.contactId) : undefined;
  const campaign = progress ? board?.campaignName.get(progress.campaignId) : undefined;
  const { data: steps } = useQuery({ queryKey: ['contact-steps', item.contactId], enabled: !!item.contactId, queryFn: async () => { const { data, error } = await supabase.from('linkedin_tasks').select('status,step_order').eq('contact_id', item.contactId ?? ''); if (error) throw error; return data ?? []; } });
  const total = steps?.length ?? 0, done = steps?.filter(s => s.status === 'done').length ?? 0, waiting = steps?.filter(s => s.status === 'pending').length ?? 0;
  const sequence = !total ? '—' : waiting ? `Running · step ${done} of ${total} done` : done === total ? `Finished · ${total} steps` : `Stopped at step ${done} of ${total}`;
  const title = [contact?.job_title, campaign].filter(Boolean).join(' · ') || 'LinkedIn conversation';
  const profile = /^https:\/\/(www\.)?linkedin\.com\//i.test(String(contact?.linkedin_url ?? '')) ? String(contact?.linkedin_url) : '';
  const picture = messages.data?.pages[0]?.picture || item.picture || contact?.profile_picture;
  const refreshLists = async () => { await Promise.all([qc.invalidateQueries({ queryKey: ['unified-inbox'] }), qc.invalidateQueries({ queryKey: ['outreach-board'] }), qc.invalidateQueries({ queryKey: ['contact-steps', item.contactId] })]); };
  const send = async () => {
    if (!text.trim() || busy || !canSend) return;
    setBusy('send');
    try { await reply({ data: { accountId, chatId, text } }); setText(''); await qc.invalidateQueries({ queryKey: ['li-messages', accountId, chatId] }); await refreshLists(); toast.success('Message sent'); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };
  const suggest = async () => {
    setBusy('assist');
    try { const r = await assist({ data: { mode: 'reply', projectId: null, text: all.map(m => `${m.is_sender ? 'Me' : 'Lead'}: ${m.text}`).join('\n').slice(-16000) } }); setText(r.suggested_reply); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };
  const outcome = async (key: OutcomeKey) => {
    setBusy(key);
    try { const r = await mark({ data: { accountId, chatId, outcome: key } }); await refreshLists(); toast.success(`Marked ${OUTCOMES[key].label.toLowerCase()}${r.stopped ? ` · ${r.stopped} remaining ${r.stopped === 1 ? 'step' : 'steps'} stopped` : ''}`); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };
  const followUp = () => saveTask.mutate({ title: `Follow up with ${item.name}`, contact_id: item.contactId, due_at: new Date(Date.now() + 86400000).toISOString(), status: 'pending', task_type: 'follow_up', priority: 'medium' });
  const addNote = () => { if (!note.trim() || !item.contactId) return; saveNote.mutate({ entity_type: 'contact', entity_id: item.contactId, body: note.trim() }, { onSuccess: () => setNote('') }); };
  const row = (label: string, value: React.ReactNode) => <div className="flex items-center justify-between gap-3 py-1.5 text-sm"><span className="shrink-0 text-muted-foreground">{label}</span><span className="min-w-0 truncate text-right font-medium">{value}</span></div>;
  const details = (
    <div className="space-y-6">
      <div><ConversationAvatar name={item.name} picture={picture} large /><h3 className="mt-3 text-lg font-semibold leading-snug">{item.name}</h3><p className="mt-0.5 text-sm text-muted-foreground">{[contact?.job_title, [contact?.city, contact?.country].filter(Boolean).join(', ')].filter(Boolean).join(' · ') || 'LinkedIn contact'}</p>{profile && <a href={profile} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline"><Linkedin className="size-4" />View LinkedIn profile</a>}</div>
      <div className="border-t pt-4"><p className="mb-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">Outreach</p>{row('Stage', <StageBadge stage={stage} small />)}{row('Campaign', campaign ?? '—')}{row('Sent from', accountName)}{row('Steps', sequence)}</div>
      <div className="border-t pt-4"><p className="mb-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">Details</p>{row('Email', contact?.email || (item.contactId ? <Link to="/prospects/$id" params={{ id: item.contactId }} className="text-primary hover:underline">Add email</Link> : '—'))}{row('Phone', contact?.phone || contact?.mobile || '—')}{row('Company', company || '—')}</div>
      <div className="border-t pt-4"><p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">Notes & tasks</p><form onSubmit={e => { e.preventDefault(); addNote(); }}><Input aria-label="Add a note for your team" placeholder="Add a note for your team…" className="border-0 bg-muted" value={note} onChange={e => setNote(e.target.value)} disabled={!item.contactId} /></form><Button variant="link" className="mt-2 h-auto p-0 font-semibold" disabled={saveTask.isPending || !item.contactId} onClick={followUp}><Plus />Add follow-up task</Button></div>
    </div>
  );
  return <>
    <section aria-label="Message thread" className="flex flex-col bg-background">
      <header className="flex items-center gap-3 border-b bg-card px-5 py-3"><Button variant="ghost" size="icon" className="size-8 shrink-0 min-[900px]:hidden" aria-label="Back to conversations" onClick={onBack}><ArrowLeft className="size-4" /></Button><ConversationAvatar name={item.name} picture={picture} /><div className="min-w-0 flex-1"><h2 className="truncate text-lg font-semibold leading-tight">{item.name}</h2><p className="truncate text-sm text-muted-foreground">{title}</p></div><Button variant="ghost" size="icon" className="size-8 shrink-0 xl:hidden" aria-label="Prospect details" onClick={() => setDetailsOpen(true)}><UserRound className="size-4" /></Button></header>
      <div className="flex flex-wrap items-center gap-2 border-b bg-card px-5 py-3"><span className="mr-1 text-sm text-muted-foreground">Mark outcome:</span>
        <Button variant="outline" size="sm" className={cn('border-success/40 text-success hover:bg-success-soft hover:text-success', stage === 'interested' && 'bg-success-soft')} disabled={!!busy} onClick={() => outcome('interested')}>{busy === 'interested' ? <Loader2 className="animate-spin" /> : <Check />}Interested</Button>
        <Button variant="outline" size="sm" className={cn(stage === 'lost' && 'bg-muted')} disabled={!!busy} onClick={() => outcome('not_interested')}>{busy === 'not_interested' ? <Loader2 className="animate-spin" /> : <X />}Not interested</Button>
        <Button size="sm" variant={stage === 'meeting' ? 'default' : 'outline'} disabled={!!busy} onClick={() => outcome('booked')}>{busy === 'booked' ? <Loader2 className="animate-spin" /> : <CalendarCheck />}Meeting booked</Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5" aria-label="Messages">
        {messages.error && <p role="alert" className="text-sm text-destructive">{messages.error.message}</p>}
        {messages.hasNextPage && <Button variant="ghost" className="mb-4 w-full text-xs" disabled={messages.isFetchingNextPage} onClick={() => messages.fetchNextPage()}>Older messages</Button>}
        {messages.isLoading && <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading messages…</p>}
        {all.map((m, i) => <div key={m.id}>{dayLabel(m.timestamp) !== dayLabel(all[i - 1]?.timestamp || '') && <p className="my-4 text-center"><span className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">{dayLabel(m.timestamp)}</span></p>}<div className={cn('mb-3 w-fit max-w-[80%] break-words rounded-2xl px-4 py-3 text-[15px] leading-6', m.is_sender ? 'ml-auto bg-primary text-primary-foreground' : 'mr-auto border bg-card')}><p className="whitespace-pre-wrap">{m.text || 'Attachment'}</p><time className={cn('mt-1 block text-xs', m.is_sender ? 'text-right text-primary-foreground/70' : 'text-muted-foreground')}>{clock(m.timestamp)}</time></div></div>)}
        {!messages.isLoading && !messages.error && !all.length && <p className="py-10 text-center text-sm text-muted-foreground">No messages in this conversation yet.</p>}
        <div ref={end} />
      </div>
      <div className="p-4 pt-2"><div className="rounded-xl border bg-card p-3 focus-within:border-primary/50"><Textarea aria-label={`Write a reply to ${item.name}`} className="max-h-40 min-h-12 resize-none border-0 bg-transparent px-1 text-[15px] shadow-none focus-visible:ring-0" rows={2} maxLength={4000} value={text} onChange={e => setText(e.target.value)} placeholder={canSend ? `Write a reply to ${item.name.split(' ')[0]}…` : 'You can read this conversation but not reply from this account'} disabled={!canSend} /><div className="mt-2 flex flex-wrap items-center justify-between gap-2"><Button variant="secondary" size="sm" className="rounded-full text-primary" disabled={!!busy || !all.length} onClick={suggest}>{busy === 'assist' ? <Loader2 className="animate-spin" /> : <Sparkles />}Suggest reply</Button><ReplyTemplates disabled={!!busy || !canSend} contact={contact ? { ...contact, company_name: company } : null} onInsert={value => setText(t => t ? `${t}
${value}` : value)} /><Button disabled={!text.trim() || !!busy || !canSend} onClick={send}>{busy === 'send' && <Loader2 className="animate-spin" />}Send on LinkedIn</Button></div></div></div>
    </section>
    <aside aria-label="Prospect details" className="hidden overflow-y-auto border-l p-6 xl:block">{details}</aside>
    <Sheet open={detailsOpen} onOpenChange={setDetailsOpen}><SheetContent className="w-[min(100%,360px)] overflow-y-auto"><SheetHeader className="mb-4 text-left"><SheetTitle>Prospect details</SheetTitle><SheetDescription className="sr-only">Stage, campaign and contact details for this conversation</SheetDescription></SheetHeader>{details}</SheetContent></Sheet>
  </>;
}
