/*
 * Website chat inside the Inbox: same three panes, row style, bubbles, composer and details column as the
 * LinkedIn/email/WhatsApp inbox, so a chatbot conversation is handled exactly like any other conversation.
 * Chatbot configuration stays in Settings → Website chat.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ArrowLeft, Bot, CheckCircle2, ExternalLink, Globe, Loader2, MessageSquare, Search, Settings2, Trash2, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { supabase } from '@/integrations/supabase/client';
import { chatAgentReply, chatDelete, chatMarkRead, chatSetStatus } from '@/lib/chat-bot.functions';
import { shortWhen } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { ConversationAvatar } from './InboxContactDetails';
import { FilterChip } from './PageHeader';

type Conv = { id: string; status: 'bot' | 'waiting' | 'human' | 'closed'; lead: Record<string, unknown>; qualified: boolean | null; contact_id: string | null; page_url: string | null; referrer: string | null; utm: Record<string, string>; last_message_at: string; team_unread: number; created_at: string; meeting_offered_at: string | null };
type Msg = { id: number; role: 'visitor' | 'bot' | 'agent' | 'system'; content: string; meta: Record<string, unknown>; created_at: string };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = (t: string) => (supabase as unknown as { from: (t: string) => any }).from(t);
const STATUS: Record<Conv['status'], { label: string; tone: string }> = {
  waiting: { label: 'Waiting for you', tone: 'bg-destructive/10 text-destructive' },
  human: { label: 'You’re chatting', tone: 'bg-accent text-primary' },
  bot: { label: 'Assistant', tone: 'bg-muted text-muted-foreground' },
  closed: { label: 'Closed', tone: 'bg-muted text-muted-foreground' },
};
const visitorName = (c: Conv) => String(c.lead['name'] ?? c.lead['email'] ?? '') || `Visitor ${c.id.slice(0, 4).toUpperCase()}`;
const clock = (d: string) => new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

/** Waiting + unread website chats, for the Inbox switch and the menu badge. */
export function useWebsiteChatCounts() {
  return useQuery({
    queryKey: ['chat-counts'], refetchInterval: 15000, staleTime: 10000,
    queryFn: async () => {
      const { data: ws } = await supabase.rpc('current_workspace_id');
      const [{ count: waiting }, { count: unread }, { count: any }] = await Promise.all([
        table('chat_conversations').select('id', { count: 'exact', head: true }).eq('workspace_id', ws).eq('status', 'waiting'),
        table('chat_conversations').select('id', { count: 'exact', head: true }).eq('workspace_id', ws).gt('team_unread', 0),
        table('chat_conversations').select('id', { count: 'exact', head: true }).eq('workspace_id', ws),
      ]);
      return { waiting: (waiting as number) ?? 0, unread: (unread as number) ?? 0, any: (any as number) ?? 0 };
    },
  });
}

/** Messages | Website chat, shown under the Inbox title in both views. */
export function InboxViewSwitch({ view, onView }: { view: 'messages' | 'chats'; onView: (v: 'messages' | 'chats') => void }) {
  const { data } = useWebsiteChatCounts();
  const badge = data?.waiting || data?.unread || 0;
  return (
    <div role="tablist" aria-label="Inbox view" className="inbox-switch">
      <button type="button" role="tab" aria-selected={view === 'messages'} onClick={() => onView('messages')}>Messages</button>
      <button type="button" role="tab" aria-selected={view === 'chats'} onClick={() => onView('chats')}>Website chat{badge > 0 && <span className={cn('inbox-switch-count', data?.waiting && 'is-urgent')}>{badge}</span>}</button>
    </div>
  );
}

const FILTERS = [['needs', 'Needs you'], ['leads', 'Leads'], ['all', 'All']] as const;
type Filter = (typeof FILTERS)[number][0];

export function WebsiteChatInbox({ selectedId, onSelect, switcher }: { selectedId?: string | undefined; onSelect: (id?: string) => void; switcher: ReactNode }) {
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const { data: convs = [], isPending, error } = useQuery({
    queryKey: ['chat-conversations'], refetchInterval: 5000,
    queryFn: async () => {
      const { data: ws } = await supabase.rpc('current_workspace_id');
      const { data, error } = await table('chat_conversations').select('id,status,lead,qualified,contact_id,page_url,referrer,utm,last_message_at,team_unread,created_at,meeting_offered_at').eq('workspace_id', ws).order('last_message_at', { ascending: false }).limit(300);
      if (error) throw error;
      return (data ?? []) as Conv[];
    },
  });
  const counts = { needs: convs.filter(c => c.status === 'waiting' || c.status === 'human').length, leads: convs.filter(c => c.contact_id).length, all: convs.length };
  const shown = convs.filter(c => (filter === 'all' || (filter === 'needs' ? c.status === 'waiting' || c.status === 'human' || c.id === selectedId : !!c.contact_id))
    && `${visitorName(c)} ${c.page_url ?? ''}`.toLowerCase().includes(search.toLowerCase()));
  const selected = convs.find(c => c.id === selectedId);

  return (
    <div className="inbox-shell">
      <section aria-label="Website chats" className={cn('flex flex-col border-r', selected && 'hidden min-[900px]:flex')}>
        <div className="space-y-3 p-5 pb-3">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-2xl font-semibold">Inbox</h1>
            <Button asChild size="icon" variant="ghost" className="size-8" aria-label="Chatbot settings" title="Chatbot settings"><Link to="/website-chat"><Settings2 className="size-4" /></Link></Button>
          </div>
          {switcher}
          <div className="relative"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Search website chats" className="h-10 border-0 bg-muted pl-9" placeholder="Search by name, email or page" value={search} onChange={e => setSearch(e.target.value)} /></div>
          <div className="flex flex-wrap gap-2">{FILTERS.map(([k, l]) => <FilterChip key={k} active={filter === k} onClick={() => setFilter(k)} count={counts[k]}>{l}</FilterChip>)}</div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t">
          {error && <p role="alert" className="p-5 text-sm text-destructive">{(error as Error).message}</p>}
          {isPending && <p className="flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading chats…</p>}
          {shown.map(c => {
            const unread = c.team_unread > 0; const waiting = c.status === 'waiting';
            return (
              <button key={c.id} type="button" onClick={() => onSelect(c.id)} aria-current={c.id === selectedId ? 'true' : undefined} className={cn('flex w-full items-start gap-3 border-b border-l-[3px] border-l-transparent px-5 py-4 text-left transition-colors hover:bg-accent/50', c.id === selectedId && 'border-l-primary bg-accent/60')}>
                <ConversationAvatar name={visitorName(c)} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">{unread && <span className="size-2 shrink-0 self-center rounded-full bg-primary" aria-label="Unread" />}<span className={cn('min-w-0 flex-1 truncate text-[15px]', unread ? 'font-bold' : waiting ? 'font-semibold' : 'font-medium')}>{visitorName(c)}</span><time className={cn('shrink-0 text-xs', waiting ? 'font-semibold text-primary' : 'text-muted-foreground')}>{shortWhen(c.last_message_at)}</time></span>
                  <span className="mt-0.5 block truncate text-sm text-muted-foreground">{c.page_url ? c.page_url.replace(/^https?:\/\/(www\.)?/, '') : 'Website visitor'}</span>
                  <span className="mt-1.5 flex items-center gap-2 text-xs text-muted-foreground"><Globe className="size-3.5 shrink-0 text-primary" aria-label="Website chat" /><span className="min-w-0 flex-1 truncate">Website chat{c.contact_id ? ' · Lead' : ''}</span><span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', STATUS[c.status].tone)}>{STATUS[c.status].label}</span></span>
                </span>
              </button>
            );
          })}
          {!isPending && !shown.length && <div className="px-8 py-14 text-center"><MessageSquare className="mx-auto mb-3 size-7 text-muted-foreground/50" />
            {convs.length ? <><p className="text-sm font-medium">No chats match</p><p className="mt-1 text-sm text-muted-foreground">Try another filter or clear the search.</p></>
              : <><p className="text-sm font-medium">No website chats yet</p><p className="mt-1 text-sm text-muted-foreground">Visitors’ conversations with your chatbot appear here.</p><Button asChild variant="outline" size="sm" className="mt-4"><Link to="/website-chat">Set up the chatbot</Link></Button></>}
          </div>}
        </div>
      </section>
      {selected ? <Thread key={selected.id} conv={selected} onBack={() => onSelect(undefined)} />
        : <section className="col-span-1 hidden flex-col items-center justify-center bg-background px-8 text-center min-[900px]:flex xl:col-span-2"><div className="mb-4 grid size-14 place-items-center rounded-full bg-accent"><MessageSquare className="size-6 text-primary" /></div><h2 className="text-base font-semibold">Pick a chat</h2><p className="mt-1 max-w-72 text-sm text-muted-foreground">Reply to take over from the assistant, or hand the chat back.</p></section>}
    </div>
  );
}

function Thread({ conv, onBack }: { conv: Conv; onBack: () => void }) {
  const qc = useQueryClient();
  const reply = useServerFn(chatAgentReply), setStatus = useServerFn(chatSetStatus), read = useServerFn(chatMarkRead), remove = useServerFn(chatDelete);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const { data: msgs = [], isLoading } = useQuery({
    queryKey: ['chat-messages', conv.id], refetchInterval: conv.status === 'closed' ? false : 3000,
    queryFn: async () => {
      const { data, error } = await table('chat_messages').select('id,role,content,meta,created_at').eq('conversation_id', conv.id).order('id').limit(500);
      if (error) throw error;
      return (data ?? []) as Msg[];
    },
  });
  const { data: questions = [] } = useQuery({ queryKey: ['chat-widget-questions'], staleTime: 300000, queryFn: async () => {
    const { data } = await table('chat_widgets').select('qualify').limit(1).maybeSingle();
    return ((data?.qualify ?? []) as { key: string; question: string }[]);
  } });
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [msgs.length]);
  useEffect(() => { if (conv.team_unread) void read({ data: { cid: conv.id } }).then(() => Promise.all([qc.invalidateQueries({ queryKey: ['chat-conversations'] }), qc.invalidateQueries({ queryKey: ['chat-counts'] })])); }, [conv.id, conv.team_unread, read, qc]);
  const refresh = () => Promise.all(['chat-messages', 'chat-conversations', 'chat-counts'].map(k => qc.invalidateQueries({ queryKey: k === 'chat-messages' ? [k, conv.id] : [k] })));
  const send = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try { await reply({ data: { cid: conv.id, text: text.trim() } }); setText(''); await refresh(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const status = async (s: 'bot' | 'human' | 'closed') => { try { await setStatus({ data: { cid: conv.id, status: s } }); await refresh(); } catch (e) { toast.error((e as Error).message); } };
  const del = async () => { try { await remove({ data: { cid: conv.id } }); onBack(); await refresh(); toast.success('Chat deleted'); } catch (e) { toast.error((e as Error).message); } };

  const LABEL: Record<string, string> = { name: 'Name', email: 'Email', phone: 'Phone', company: 'Company', job_title: 'Job title' };
  const label = (k: string) => k.startsWith('q_') ? questions.find(q => `q_${q.key}` === k)?.question ?? 'Answer' : LABEL[k] ?? k;
  const lead = Object.entries(conv.lead).filter(([k, v]) => v && !k.startsWith('_'));
  const name = visitorName(conv);
  const details = (
    <div className="space-y-6 text-sm">
      <div className="flex flex-col items-center text-center"><ConversationAvatar name={name} large /><p className="mt-3 text-base font-semibold">{name}</p><span className={cn('mt-1 rounded-full px-2 py-0.5 text-xs font-medium', STATUS[conv.status].tone)}>{STATUS[conv.status].label}</span></div>
      <section><h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Visitor</h3>
        {lead.length ? <dl className="space-y-2">{lead.map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{label(k)}</dt><dd className="break-words">{String(v)}</dd></div>)}</dl> : <p className="text-muted-foreground">No details shared yet.</p>}
        {conv.contact_id && <Button asChild variant="outline" size="sm" className="mt-3 w-full"><Link to="/prospects/$id" params={{ id: conv.contact_id }}>Open prospect <ExternalLink className="size-3.5" /></Link></Button>}
      </section>
      <section><h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Visit</h3>
        <dl className="space-y-2">
          {conv.page_url && <div><dt className="text-xs text-muted-foreground">Page</dt><dd className="break-all"><a href={conv.page_url} target="_blank" rel="noreferrer" className="text-primary hover:underline">{conv.page_url.replace(/^https?:\/\/(www\.)?/, '')}</a></dd></div>}
          {conv.referrer && <div><dt className="text-xs text-muted-foreground">Came from</dt><dd className="break-all">{conv.referrer.replace(/^https?:\/\//, '')}</dd></div>}
          {Object.entries(conv.utm ?? {}).map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd>{v}</dd></div>)}
          <div><dt className="text-xs text-muted-foreground">Started</dt><dd>{shortWhen(conv.created_at)}</dd></div>
          {conv.qualified !== null && <div><dt className="text-xs text-muted-foreground">Qualified</dt><dd>{conv.qualified ? 'Yes' : 'No'}</dd></div>}
          {conv.meeting_offered_at && <div><dt className="text-xs text-muted-foreground">Booking link offered</dt><dd>{shortWhen(conv.meeting_offered_at)}</dd></div>}
        </dl>
      </section>
      <section className="border-t pt-4">{confirmDelete
        ? <div className="space-y-2"><p className="text-muted-foreground">Delete this chat for good?</p><div className="flex gap-2"><Button size="sm" variant="destructive" onClick={() => void del()}>Delete</Button><Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>Cancel</Button></div></div>
        : <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => setConfirmDelete(true)}><Trash2 />Delete chat</Button>}</section>
    </div>
  );

  return <>
    <section aria-label="Chat thread" className="flex flex-col bg-background">
      <header className="flex items-center gap-3 border-b bg-card px-5 py-3"><Button variant="ghost" size="icon" className="size-8 shrink-0 min-[900px]:hidden" aria-label="Back to chats" onClick={onBack}><ArrowLeft className="size-4" /></Button><ConversationAvatar name={name} /><div className="min-w-0 flex-1"><h2 className="truncate text-lg font-semibold leading-tight">{name}</h2><p className="truncate text-sm text-muted-foreground">Website chat{conv.page_url ? ` · ${conv.page_url.replace(/^https?:\/\/(www\.)?/, '')}` : ''}</p></div><Button variant="ghost" size="icon" className="size-8 shrink-0 xl:hidden" aria-label="Visitor details" onClick={() => setDetailsOpen(true)}><UserRound className="size-4" /></Button></header>
      <div className="flex flex-wrap items-center gap-2 border-b bg-card px-5 py-3">
        <span className="mr-1 text-sm text-muted-foreground">{conv.status === 'human' ? 'You’re replying.' : conv.status === 'closed' ? 'This chat is closed.' : conv.status === 'waiting' ? 'The visitor asked for a person.' : 'The assistant is replying.'}</span>
        {conv.status !== 'human' && conv.status !== 'closed' && <Button size="sm" variant="outline" onClick={() => void status('human')}><UserRound />Take over</Button>}
        {conv.status === 'human' && <Button size="sm" variant="outline" onClick={() => void status('bot')}><Bot />Hand back to assistant</Button>}
        {conv.status !== 'closed' && <Button size="sm" variant="ghost" onClick={() => void status('closed')}><CheckCircle2 />Close</Button>}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5" aria-label="Messages">
        {isLoading && <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading messages…</p>}
        {msgs.map(m => m.role === 'system' ? <p key={m.id} className="my-4 text-center"><span className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">{m.content}</span></p> : (
          <div key={m.id} className={cn('mb-3 w-fit max-w-[80%] break-words rounded-2xl px-4 py-3 text-[15px] leading-6', m.role === 'visitor' ? 'mr-auto border bg-card' : m.role === 'bot' ? 'ml-auto bg-accent text-foreground' : 'ml-auto bg-primary text-primary-foreground')}>
            <p className="whitespace-pre-wrap">{m.content}</p>
            {Array.isArray(m.meta['sources']) && (m.meta['sources'] as { title: string }[]).length > 0 && <p className="mt-1 text-xs opacity-70">Sources: {(m.meta['sources'] as { title: string }[]).map(s => s.title).join(' · ')}</p>}
            {typeof m.meta['booking'] === 'string' && <p className="mt-1 text-xs opacity-70">Offered the booking link</p>}
            {Array.isArray(m.meta['form']) && <p className="mt-1 text-xs opacity-70">Asked for {(m.meta['form'] as string[]).join(', ')}</p>}
            <time className={cn('mt-1 block text-xs', m.role === 'agent' ? 'text-right text-primary-foreground/70' : m.role === 'bot' ? 'text-right text-muted-foreground' : 'text-muted-foreground')}>{m.role === 'bot' ? 'Assistant · ' : m.role === 'agent' ? `${String(m.meta['author'] ?? 'Team')} · ` : ''}{clock(m.created_at)}</time>
          </div>
        ))}
        <div ref={end} />
      </div>
      {conv.status !== 'closed' && <div className="p-4 pt-2"><div className="rounded-xl border bg-card p-3 focus-within:border-primary/50"><Textarea aria-label={`Reply to ${name}`} className="max-h-40 min-h-12 resize-none border-0 bg-transparent px-1 text-[15px] shadow-none focus-visible:ring-0" rows={2} maxLength={4000} value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }} placeholder={conv.status === 'human' ? `Reply to ${name.split(' ')[0]}…` : 'Reply to take over from the assistant…'} /><div className="mt-2 flex justify-end"><Button disabled={!text.trim() || busy} onClick={() => void send()}>{busy && <Loader2 className="animate-spin" />}Send</Button></div></div></div>}
    </section>
    <aside aria-label="Visitor details" className="hidden overflow-y-auto border-l p-6 xl:block">{details}</aside>
    <Sheet open={detailsOpen} onOpenChange={setDetailsOpen}><SheetContent className="w-[min(100%,360px)] overflow-y-auto"><SheetHeader className="mb-4 text-left"><SheetTitle>Visitor details</SheetTitle><SheetDescription className="sr-only">What the visitor shared and how they arrived</SheetDescription></SheetHeader>{details}</SheetContent></Sheet>
  </>;
}
