import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useEffect, useRef, useState } from 'react';
import { Bot, CheckCircle2, ExternalLink, Send, Settings2, Trash2, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { PageHeader } from '@/components/crm/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { supabase } from '@/integrations/supabase/client';
import { chatAgentReply, chatDelete, chatMarkRead, chatSetStatus } from '@/lib/chat-bot.functions';
import { pageHead } from '@/lib/page-head';

export const Route = createFileRoute('/_authenticated/chats')({
  validateSearch: z.object({ c: z.string().uuid().optional() }),
  head: () => pageHead('Website chats', 'Live and past conversations from your website chatbot. Take over from the assistant at any time.'),
  component: Chats,
});

type Conv = { id: string; status: 'bot' | 'waiting' | 'human' | 'closed'; lead: Record<string, unknown>; qualified: boolean | null; contact_id: string | null; page_url: string | null; referrer: string | null; utm: Record<string, string>; last_message_at: string; team_unread: number; created_at: string; meeting_offered_at: string | null };
type Msg = { id: number; role: 'visitor' | 'bot' | 'agent' | 'system'; content: string; meta: Record<string, unknown>; created_at: string };
const FILTERS = [['live', 'Needs you'], ['leads', 'Leads'], ['all', 'All']] as const;
const STATUS: Record<Conv['status'], [string, 'default' | 'secondary' | 'outline' | 'destructive']> = { waiting: ['Waiting for team', 'destructive'], human: ['With team', 'default'], bot: ['Assistant', 'secondary'], closed: ['Closed', 'outline'] };
const time = (d: string) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const visitorName = (c: Conv) => String(c.lead['name'] ?? c.lead['email'] ?? '') || `Visitor ${c.id.slice(0, 4).toUpperCase()}`;

function Chats() {
  const { c: selected } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>('all');
  const { data: convs = [] } = useQuery({
    queryKey: ['chat-conversations'], refetchInterval: 5000,
    queryFn: async () => {
      const { data: ws } = await supabase.rpc('current_workspace_id');
      const { data, error } = await (supabase as unknown as { from: (t: string) => any }).from('chat_conversations').select('id,status,lead,qualified,contact_id,page_url,referrer,utm,last_message_at,team_unread,created_at,meeting_offered_at').eq('workspace_id', ws).order('last_message_at', { ascending: false }).limit(200); // eslint-disable-line @typescript-eslint/no-explicit-any
      if (error) throw error;
      return (data ?? []) as Conv[];
    },
  });
  const shown = convs.filter(c => filter === 'all' ? true : filter === 'live' ? c.status === 'waiting' || c.status === 'human' : !!c.contact_id);
  const current = convs.find(c => c.id === selected) ?? null;
  const waiting = convs.filter(c => c.status === 'waiting').length;
  return (
    <div className="space-y-4">
      <PageHeader title="Website chats" subtitle={waiting ? `${waiting} visitor${waiting > 1 ? 's are' : ' is'} waiting for your team` : 'Conversations from your website chatbot. Reply to take over from the assistant.'}>
        <Button variant="outline" asChild><Link to="/website-chat"><Settings2 />Chatbot settings</Link></Button>
      </PageHeader>
      <div className="grid min-h-[70vh] overflow-hidden rounded-xl border bg-card lg:grid-cols-[320px_1fr]">
        <aside className="flex min-h-0 flex-col border-b lg:border-b-0 lg:border-r">
          <div className="flex gap-1 border-b p-2">{FILTERS.map(([k, l]) => <Button key={k} size="sm" variant={filter === k ? 'default' : 'ghost'} onClick={() => setFilter(k)}>{l}{k === 'live' && waiting ? <Badge variant="destructive" className="ml-1">{waiting}</Badge> : null}</Button>)}</div>
          <div className="max-h-[70vh] flex-1 overflow-y-auto">
            {!shown.length ? <p className="p-6 text-center text-sm text-muted-foreground">{convs.length ? 'Nothing here.' : <>No chats yet. <Link to="/website-chat" className="text-primary hover:underline">Set up your chatbot</Link> and add it to your website.</>}</p> : shown.map(c => (
              <button key={c.id} type="button" onClick={() => navigate({ search: { c: c.id }, replace: true })} className={`flex w-full flex-col gap-1 border-b px-3 py-2.5 text-left hover:bg-muted/50 ${selected === c.id ? 'bg-muted' : ''}`}>
                <span className="flex items-center justify-between gap-2"><span className={`truncate text-sm ${c.team_unread ? 'font-semibold' : 'font-medium'}`}>{visitorName(c)}</span><span className="shrink-0 text-xs text-muted-foreground">{time(c.last_message_at)}</span></span>
                <span className="flex flex-wrap items-center gap-1.5"><Badge variant={STATUS[c.status][1]} className="text-[11px]">{STATUS[c.status][0]}</Badge>{c.contact_id && <Badge variant="outline" className="text-[11px]">Lead</Badge>}{c.qualified && <Badge variant="outline" className="text-[11px]">Qualified</Badge>}{c.team_unread > 0 && <span className="text-xs text-primary">{c.team_unread} new</span>}</span>
                {c.page_url && <span className="truncate text-xs text-muted-foreground">{c.page_url.replace(/^https?:\/\//, '')}</span>}
              </button>
            ))}
          </div>
        </aside>
        {current ? <Thread key={current.id} conv={current} onDeleted={() => navigate({ search: {}, replace: true })} /> : <div className="grid place-items-center p-10 text-sm text-muted-foreground">Choose a conversation</div>}
      </div>
    </div>
  );
}

function Thread({ conv, onDeleted }: { conv: Conv; onDeleted: () => void }) {
  const qc = useQueryClient();
  const reply = useServerFn(chatAgentReply), setStatus = useServerFn(chatSetStatus), read = useServerFn(chatMarkRead), remove = useServerFn(chatDelete);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const { data: msgs = [] } = useQuery({
    queryKey: ['chat-messages', conv.id], refetchInterval: conv.status === 'closed' ? false : 3000,
    queryFn: async () => {
      const { data, error } = await (supabase as unknown as { from: (t: string) => any }).from('chat_messages').select('id,role,content,meta,created_at').eq('conversation_id', conv.id).order('id').limit(500); // eslint-disable-line @typescript-eslint/no-explicit-any
      if (error) throw error;
      return (data ?? []) as Msg[];
    },
  });
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs.length]);
  useEffect(() => { if (conv.team_unread) void read({ data: { cid: conv.id } }).then(() => qc.invalidateQueries({ queryKey: ['chat-conversations'] })); }, [conv.id, conv.team_unread, read, qc]);
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ['chat-messages', conv.id] }), qc.invalidateQueries({ queryKey: ['chat-conversations'] })]);
  const send = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try { await reply({ data: { cid: conv.id, text: text.trim() } }); setText(''); await refresh(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const status = async (s: 'bot' | 'human' | 'closed') => { try { await setStatus({ data: { cid: conv.id, status: s } }); await refresh(); } catch (e) { toast.error((e as Error).message); } };
  const { data: questions = [] } = useQuery({ queryKey: ['chat-widget-questions'], staleTime: 300000, queryFn: async () => {
    const { data } = await (supabase as unknown as { from: (t: string) => any }).from('chat_widgets').select('qualify').limit(1).maybeSingle(); // eslint-disable-line @typescript-eslint/no-explicit-any
    return ((data?.qualify ?? []) as { key: string; question: string }[]);
  } });
  const LABEL: Record<string, string> = { name: 'Name', email: 'Email', phone: 'Phone', company: 'Company', job_title: 'Job title' };
  const label = (k: string) => k.startsWith('q_') ? questions.find(q => `q_${q.key}` === k)?.question ?? 'Answer' : LABEL[k] ?? k;
  const lead = Object.entries(conv.lead).filter(([k, v]) => v && !k.startsWith('_'));
  return (
    <div className="grid min-h-0 xl:grid-cols-[1fr_280px]">
      <div className="flex min-h-0 flex-col">
        <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2.5">
          <p className="mr-auto font-medium">{visitorName(conv)}</p>
          <Badge variant={STATUS[conv.status][1]}>{STATUS[conv.status][0]}</Badge>
          {conv.status !== 'human' && conv.status !== 'closed' && <Button size="sm" variant="outline" onClick={() => void status('human')}><UserRound />Take over</Button>}
          {conv.status === 'human' && <Button size="sm" variant="outline" onClick={() => void status('bot')}><Bot />Hand back to assistant</Button>}
          {conv.status !== 'closed' && <Button size="sm" variant="ghost" onClick={() => void status('closed')}><CheckCircle2 />Close</Button>}
          {confirmDelete ? <><span className="text-xs text-muted-foreground">Delete this chat for good?</span><Button size="sm" variant="destructive" onClick={async () => { try { await remove({ data: { cid: conv.id } }); onDeleted(); await qc.invalidateQueries({ queryKey: ['chat-conversations'] }); toast.success('Chat deleted'); } catch (e) { toast.error((e as Error).message); } }}>Delete</Button><Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>Cancel</Button></>
            : <Button size="icon" variant="ghost" aria-label="Delete chat" onClick={() => setConfirmDelete(true)}><Trash2 className="size-4" /></Button>}
        </div>
        <div className="max-h-[60vh] flex-1 space-y-2 overflow-y-auto bg-muted/30 p-4">
          {msgs.map(m => m.role === 'system' ? <p key={m.id} className="text-center text-xs text-muted-foreground">{m.content}</p> : (
            <div key={m.id} className={`flex flex-col ${m.role === 'visitor' ? 'items-start' : 'items-end'}`}>
              <span className="mb-0.5 text-[11px] text-muted-foreground">{m.role === 'visitor' ? 'Visitor' : m.role === 'bot' ? 'Assistant' : String(m.meta['author'] ?? 'Team')} · {time(m.created_at)}</span>
              <div className={`max-w-[80%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-sm ${m.role === 'visitor' ? 'rounded-bl-sm border bg-background' : m.role === 'bot' ? 'rounded-br-sm bg-secondary' : 'rounded-br-sm bg-primary text-primary-foreground'}`}>{m.content}</div>
              {Array.isArray(m.meta['sources']) && (m.meta['sources'] as { url: string; title: string }[]).length > 0 && <span className="mt-0.5 text-[11px] text-muted-foreground">Sources: {(m.meta['sources'] as { url: string; title: string }[]).map(s => s.title).join(' · ')}</span>}
              {typeof m.meta['booking'] === 'string' && <span className="mt-0.5 text-[11px] text-muted-foreground">Offered the booking link</span>}
              {Array.isArray(m.meta['form']) && <span className="mt-0.5 text-[11px] text-muted-foreground">Asked for: {(m.meta['form'] as string[]).join(', ')}</span>}
            </div>
          ))}
          <div ref={end} />
        </div>
        <div className="flex gap-2 border-t p-3">
          <Textarea rows={2} value={text} placeholder={conv.status === 'human' ? 'Reply to the visitor…' : 'Reply to take over from the assistant…'} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }} />
          <Button disabled={busy || !text.trim()} onClick={() => void send()} aria-label="Send"><Send /></Button>
        </div>
      </div>
      <aside className="space-y-4 border-t p-4 text-sm xl:border-l xl:border-t-0">
        <div><p className="mb-1 font-medium">Visitor</p>
          {lead.length ? <dl className="space-y-1">{lead.map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{label(k)}</dt><dd className="break-words">{String(v)}</dd></div>)}</dl> : <p className="text-muted-foreground">No details shared yet.</p>}
          {conv.contact_id && <Link to="/prospects/$id" params={{ id: conv.contact_id }} className="mt-2 inline-flex items-center gap-1 text-primary hover:underline">Open prospect <ExternalLink className="size-3" /></Link>}
        </div>
        <div className="space-y-1"><p className="font-medium">Visit</p>
          {conv.page_url && <p className="break-all text-muted-foreground">Page: <a href={conv.page_url} target="_blank" rel="noreferrer" className="text-primary hover:underline">{conv.page_url.replace(/^https?:\/\//, '')}</a></p>}
          {conv.referrer && <p className="break-all text-muted-foreground">From: {conv.referrer.replace(/^https?:\/\//, '')}</p>}
          {Object.entries(conv.utm ?? {}).map(([k, v]) => <p key={k} className="text-muted-foreground">{k}: {v}</p>)}
          <p className="text-muted-foreground">Started {time(conv.created_at)}</p>
          {conv.qualified !== null && <p className="text-muted-foreground">Qualified: {conv.qualified ? 'Yes' : 'No'}</p>}
          {conv.meeting_offered_at && <p className="text-muted-foreground">Booking link offered {time(conv.meeting_offered_at)}</p>}
        </div>
      </aside>
    </div>
  );
}
