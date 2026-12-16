/*
 * One WhatsApp conversation in the Inbox, Gallabox-style: assign, resolve, AI/human hand-off, the 24-hour reply
 * window, delivery ticks, media, internal notes, quick replies ("/"), and approved templates once the window closes.
 * Same panes, bubbles and composer as the LinkedIn thread.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { AlertCircle, ArrowLeft, Bot, Check, CheckCheck, CheckCircle2, Clock, FileText, Image as ImageIcon, Loader2, MapPin, Mic, RotateCcw, StickyNote, UserRound, Video, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { supabase } from '@/integrations/supabase/client';
import { useSession } from '@/hooks/useAuth';
import { listWhatsappTemplates } from '@/lib/integrations.functions';
import { sendWhatsappReply } from '@/lib/whatsapp.functions';
import { sendWhatsappText, whatsappMedia } from '@/lib/whatsapp-inbox.functions';
import { markWhatsappOutcome } from '@/lib/campaign-builder.functions';
import { useRows } from '@/lib/crm-data';
import type { InboxItem } from '@/lib/unified-inbox';
import type { Stage } from '@/lib/prospect-stage';
import { cn } from '@/lib/utils';
import { ConversationAvatar } from './InboxContactDetails';
import { ChannelProspectDetails } from './ChannelProspectDetails';
import { OutcomeButtons } from './OutcomeButtons';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = (t: string) => (supabase as unknown as { from: (t: string) => any }).from(t);
type Conv = { id: string; address: string; contact_id: string | null; status: 'open' | 'resolved'; assigned_to: string | null; mode: 'ai' | 'human'; last_inbound_at: string | null; unread: number };
type Msg = { id: string; direction: 'inbound' | 'outbound'; body: string; kind: string; status: string; error: string | null; media: Record<string, unknown> | null; author_id: string | null; created_at: string };
type Note = { id: string; body: string; author_id: string; created_at: string };
type Member = { id: string; name: string };
const WINDOW_MS = 24 * 3600 * 1000;
const clock = (d: string) => new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
const dayLabel = (d: string) => new Date(d).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const left = (ms: number) => { const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000); return h ? `${h}h ${m}m` : `${m}m`; };
const MEDIA_ICON: Record<string, typeof ImageIcon> = { image: ImageIcon, sticker: ImageIcon, video: Video, audio: Mic, document: FileText, location: MapPin };

function useMembers() {
  return useQuery({ queryKey: ['workspace-members-names'], staleTime: 300000, queryFn: async (): Promise<Member[]> => {
    const { data: ws } = await supabase.rpc('current_workspace_id');
    const [{ data: m }, { data: p }] = await Promise.all([supabase.from('saas_workspace_members').select('user_id').eq('workspace_id', ws as string), supabase.from('profiles').select('id,full_name,email')]);
    return (m ?? []).map(x => { const pr = (p ?? []).find(y => y.id === x.user_id); return { id: x.user_id, name: pr?.full_name || pr?.email || 'Teammate' }; });
  } });
}

export function WhatsappConversation({ item, stage, onBack }: { item: InboxItem; stage: Stage; onBack: () => void }) {
  const address = item.key.slice(3);
  const qc = useQueryClient();
  const { user } = useSession();
  const { data: members = [] } = useMembers();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const { data: conv } = useQuery({ queryKey: ['wa-conv', address], refetchInterval: 15000, queryFn: async () => {
    const { data: ws } = await supabase.rpc('current_workspace_id');
    const { data } = await table('whatsapp_conversations').select('id,address,contact_id,status,assigned_to,mode,last_inbound_at,unread').eq('workspace_id', ws).eq('address', address).maybeSingle();
    return (data ?? null) as Conv | null;
  } });
  const { data: msgs = [], isLoading } = useQuery({ queryKey: ['wa-thread', address], refetchInterval: 8000, queryFn: async () => {
    const { data, error } = await table('whatsapp_messages').select('id,direction,body,kind,status,error,media,author_id,created_at').eq('address', address).order('created_at', { ascending: false }).limit(300);
    if (error) throw error;
    return ((data ?? []) as Msg[]).reverse();
  } });
  const { data: notes = [] } = useQuery({ queryKey: ['wa-notes', address], refetchInterval: 15000, queryFn: async () => {
    const { data } = await table('whatsapp_notes').select('id,body,author_id,created_at').eq('address', address).order('created_at').limit(200);
    return (data ?? []) as Note[];
  } });
  const update = async (patch: Partial<Pick<Conv, 'status' | 'assigned_to' | 'mode' | 'unread'>>, done?: string) => {
    if (!conv) return;
    const { error } = await table('whatsapp_conversations').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', conv.id);
    if (error) { toast.error(error.message); return; }
    await qc.invalidateQueries({ queryKey: ['wa-conv', address] });
    if (done) toast.success(done);
  };
  useEffect(() => { if (conv?.unread) void update({ unread: 0 }); }, [conv?.id, conv?.unread]); // eslint-disable-line react-hooks/exhaustive-deps

  const nameOf = (id: string | null) => members.find(m => m.id === id)?.name ?? 'Teammate';
  const windowLeft = conv?.last_inbound_at ? WINDOW_MS - (Date.now() - Date.parse(conv.last_inbound_at)) : -1;
  const open = windowLeft > 0;
  const timeline = useMemo(() => [...msgs.map(m => ({ at: m.created_at, m })), ...notes.map(n => ({ at: n.created_at, n }))].sort((a, b) => a.at.localeCompare(b.at)), [msgs, notes]);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [timeline.length]);

  const mark = useServerFn(markWhatsappOutcome);
  const [reviewing, setReviewing] = useState(false);
  const { data: outcome } = useQuery({ queryKey: ['wa-outcome', address], queryFn: async () => (await supabase.from('whatsapp_conversation_outcomes').select('*').eq('address', address).maybeSingle()).data });
  const markOutcome = async (key: 'interested' | 'not_interested' | 'booked') => {
    const last = msgs.filter(m => m.direction === 'inbound').at(-1) ?? msgs.at(-1);
    if (!item.contactId || !last) return;
    setReviewing(true);
    try { await mark({ data: { contactId: item.contactId, address, messageId: last.id, outcome: key, revision: outcome?.reviewed_at ?? null } }); await Promise.all(['wa-outcome', 'outreach-board', 'unified-inbox'].map(k => qc.invalidateQueries({ queryKey: k === 'wa-outcome' ? [k, address] : [k] }))); toast.success('Outcome saved'); }
    catch (e) { toast.error((e as Error).message); } finally { setReviewing(false); }
  };

  return <>
    <section aria-label="WhatsApp conversation" className="flex flex-col bg-background">
      <header className="flex flex-wrap items-center gap-3 border-b bg-card px-5 py-3">
        <Button variant="ghost" size="icon" className="size-8 shrink-0 min-[900px]:hidden" aria-label="Back to conversations" onClick={onBack}><ArrowLeft className="size-4" /></Button>
        <ConversationAvatar name={item.name} />
        <div className="min-w-0 flex-1"><h2 className="truncate text-lg font-semibold leading-tight">{item.name}</h2><p className="truncate text-sm text-muted-foreground">WhatsApp · +{address}</p></div>
        {conv && <Select value={conv.assigned_to ?? 'none'} onValueChange={v => void update({ assigned_to: v === 'none' ? null : v, ...(v !== 'none' ? { mode: 'human' as const } : {}) }, v === 'none' ? 'Unassigned' : `Assigned to ${nameOf(v)}`)}>
          <SelectTrigger className="h-8 w-40 text-sm" aria-label="Assign conversation"><UserRound className="size-3.5 text-muted-foreground" /><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="none">Unassigned</SelectItem>{user && <SelectItem value={user.id}>Me</SelectItem>}{members.filter(m => m.id !== user?.id).map(m => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}</SelectContent>
        </Select>}
        {conv && (conv.status === 'open'
          ? <Button size="sm" variant="outline" onClick={() => void update({ status: 'resolved' }, 'Resolved')}><CheckCircle2 />Resolve</Button>
          : <Button size="sm" variant="outline" onClick={() => void update({ status: 'open' }, 'Reopened')}><RotateCcw />Reopen</Button>)}
        <Button variant="ghost" size="icon" className="size-8 shrink-0 xl:hidden" aria-label="Contact details" onClick={() => setDetailsOpen(true)}><UserRound className="size-4" /></Button>
      </header>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b bg-card px-5">
        <OutcomeButtons value={outcome?.classification} busy={reviewing} disabled={!item.contactId} onChange={k => void markOutcome(k as 'interested' | 'not_interested' | 'booked')} />
        {conv && <span className="ml-auto flex items-center gap-2 py-2 text-sm">
          {conv.mode === 'ai' && !conv.assigned_to
            ? <><span className="inline-flex items-center gap-1.5 rounded-full bg-accent px-2.5 py-1 text-xs font-medium text-primary"><Bot className="size-3.5" />AI is replying</span><Button size="sm" variant="ghost" onClick={() => void update({ mode: 'human' }, 'You’ve taken over')}>Take over</Button></>
            : <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => void update({ mode: 'ai', assigned_to: null }, 'The AI assistant will answer new messages')}><Bot />Let AI reply</Button>}
        </span>}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5" aria-label="Messages">
        {isLoading && <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading messages…</p>}
        {timeline.map((row, i) => {
          const prev = timeline[i - 1];
          const day = dayLabel(row.at) !== (prev ? dayLabel(prev.at) : '') && <p className="my-4 text-center"><span className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">{dayLabel(row.at)}</span></p>;
          if ('n' in row && row.n) return <div key={row.n.id}>{day}<div className="mx-auto mb-3 max-w-[85%] rounded-xl border border-warning/40 bg-warning/10 px-4 py-2.5 text-sm"><p className="mb-0.5 flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><StickyNote className="size-3.5" />Note · {nameOf(row.n.author_id)} · {clock(row.n.created_at)}</p><p className="whitespace-pre-wrap">{row.n.body}</p></div></div>;
          const m = (row as { m: Msg }).m;
          const out = m.direction === 'outbound';
          return <div key={m.id}>{day}
            <div className={cn('mb-3 w-fit max-w-[80%] break-words rounded-2xl px-4 py-3 text-[15px] leading-6', !out ? 'mr-auto border bg-card' : m.kind === 'ai' ? 'ml-auto bg-accent text-foreground' : 'ml-auto bg-primary text-primary-foreground', m.status === 'failed' && 'ring-2 ring-destructive/50')}>
              {(m.kind === 'template' || m.kind === 'ai') && <p className={cn('mb-1 flex items-center gap-1 text-xs font-medium', m.kind === 'ai' ? 'text-primary' : 'text-primary-foreground/80')}>{m.kind === 'ai' ? <><Bot className="size-3.5" />AI assistant</> : 'Template'}</p>}
              {MEDIA_ICON[m.kind] ? <MediaBody msg={m} /> : <p className="whitespace-pre-wrap">{m.body}</p>}
              <span className={cn('mt-1 flex items-center justify-end gap-1 text-xs', out && m.kind !== 'ai' ? 'text-primary-foreground/70' : 'text-muted-foreground')}>
                {out && m.author_id && m.kind !== 'ai' && <span>{nameOf(m.author_id)} ·</span>}{clock(m.created_at)}{out && <Tick status={m.status} />}
              </span>
              {m.status === 'failed' && <p className="mt-1 flex items-start gap-1 text-xs font-medium text-destructive"><AlertCircle className="mt-0.5 size-3.5 shrink-0" />{m.error || 'Not delivered'}</p>}
            </div>
          </div>;
        })}
        {!isLoading && !timeline.length && <p className="py-10 text-center text-sm text-muted-foreground">No messages yet.</p>}
        <div ref={end} />
      </div>
      <Composer address={address} contactId={item.contactId} open={open} windowLeft={windowLeft} name={item.name} onSent={() => Promise.all(['wa-thread', 'wa-conv', 'wa-notes'].map(k => qc.invalidateQueries({ queryKey: [k, address] })))} />
    </section>
    <ChannelProspectDetails item={item} stage={stage} />
    <Sheet open={detailsOpen} onOpenChange={setDetailsOpen}><SheetContent className="w-[min(100%,360px)] overflow-y-auto p-0"><SheetHeader className="px-6 pt-6 text-left"><SheetTitle>Contact details</SheetTitle><SheetDescription className="sr-only">Details for this WhatsApp contact</SheetDescription></SheetHeader><div className="[&>aside]:block [&>aside]:border-0">{<ChannelProspectDetails item={item} stage={stage} />}</div></SheetContent></Sheet>
  </>;
}

function Tick({ status }: { status: string }) {
  if (status === 'failed') return <AlertCircle className="size-3.5 text-destructive" aria-label="Failed" />;
  if (status === 'read' || status === 'replied') return <CheckCheck className="size-3.5 text-sky-300" aria-label="Read" />;
  if (status === 'delivered') return <CheckCheck className="size-3.5" aria-label="Delivered" />;
  if (status === 'sent') return <Check className="size-3.5" aria-label="Sent" />;
  return <Clock className="size-3.5" aria-label="Sending" />;
}

function MediaBody({ msg }: { msg: Msg }) {
  const load = useServerFn(whatsappMedia);
  const [file, setFile] = useState<{ url: string; mime: string; filename: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const Icon = MEDIA_ICON[msg.kind] ?? FileText;
  const caption = msg.body;
  if (msg.kind === 'location') { const link = String(msg.media?.['caption'] ?? ''); return <a href={link} target="_blank" rel="noreferrer" className="flex items-center gap-2 underline"><MapPin className="size-4" />{caption}</a>; }
  const open = async () => {
    setBusy(true);
    try { const f = await load({ data: { messageId: msg.id } }); const bytes = Uint8Array.from(atob(f.base64), ch => ch.charCodeAt(0)); setFile({ url: URL.createObjectURL(new Blob([bytes], { type: f.mime })), mime: f.mime, filename: f.filename }); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  if (file?.mime.startsWith('image/')) return <div className="space-y-1"><img src={file.url} alt={caption} className="max-h-72 rounded-lg" />{!['Photo', 'Sticker'].includes(caption) && <p className="whitespace-pre-wrap">{caption}</p>}</div>;
  if (file?.mime.startsWith('audio/')) return <audio controls src={file.url} className="max-w-full" />;
  if (file?.mime.startsWith('video/')) return <video controls src={file.url} className="max-h-72 rounded-lg" />;
  if (file) return <a href={file.url} download={file.filename ?? 'file'} className="flex items-center gap-2 underline"><FileText className="size-4" />{file.filename ?? 'Download file'}</a>;
  return <button type="button" disabled={busy || !msg.media?.['id']} onClick={() => void open()} className="flex items-center gap-2 text-left underline-offset-2 hover:underline disabled:no-underline disabled:opacity-70">{busy ? <Loader2 className="size-4 animate-spin" /> : <Icon className="size-4" />}<span>{caption}</span>{msg.media?.['id'] ? <span className="text-xs opacity-70">· Open</span> : null}</button>;
}

function Composer({ address, contactId, open, windowLeft, name, onSent }: { address: string; contactId: string | null; open: boolean; windowLeft: number; name: string; onSent: () => Promise<unknown> }) {
  const [tab, setTab] = useState<'reply' | 'note'>('reply');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const sendText = useServerFn(sendWhatsappText);
  const { data: quick = [] } = useQuery({ queryKey: ['wa-quick-replies'], staleTime: 60000, queryFn: async () => ((await table('whatsapp_quick_replies').select('id,shortcut,body').order('shortcut')).data ?? []) as { id: string; shortcut: string; body: string }[] });
  const slash = tab === 'reply' && text.startsWith('/') && !text.includes(' ') ? text.slice(1).toLowerCase() : null;
  const matches = slash !== null ? quick.filter(q => q.shortcut.toLowerCase().includes(slash)).slice(0, 6) : [];
  const insert = (body: string) => { setText(body.replaceAll('{{name}}', name.split(' ')[0] ?? '')); setQuickOpen(false); };

  const send = async () => {
    const body = text.trim(); if (!body) return;
    setBusy(true);
    try {
      if (tab === 'note') {
        const { data: ws } = await supabase.rpc('current_workspace_id');
        const { error } = await table('whatsapp_notes').insert({ workspace_id: ws, address, body });
        if (error) throw error;
      } else await sendText({ data: { key: crypto.randomUUID(), address, text: body } });
      setText(''); await onSent();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };

  return <div className="p-4 pt-2">
    <div className="mb-2 flex items-center gap-1 text-sm">
      {(['reply', 'note'] as const).map(t => <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)} className={cn('rounded-md px-2.5 py-1 font-medium', tab === t ? (t === 'note' ? 'bg-warning/15 text-foreground' : 'bg-accent text-primary') : 'text-muted-foreground hover:text-foreground')}>{t === 'reply' ? 'Reply' : 'Internal note'}</button>)}
      {tab === 'reply' && <span className={cn('ml-auto flex items-center gap-1 text-xs', open ? 'text-muted-foreground' : 'text-destructive')}><Clock className="size-3.5" />{open ? `Reply window closes in ${left(windowLeft)}` : 'Reply window closed'}</span>}
    </div>
    {tab === 'reply' && !open
      ? <TemplateReply address={address} contactId={contactId} onSent={onSent} />
      : <div className={cn('relative rounded-xl border bg-card p-3 focus-within:border-primary/50', tab === 'note' && 'border-warning/50 bg-warning/5')}>
        {matches.length > 0 && <div className="absolute bottom-full left-0 mb-2 w-72 overflow-hidden rounded-lg border bg-popover shadow-md">{matches.map(q => <button key={q.id} type="button" onClick={() => insert(q.body)} className="block w-full px-3 py-2 text-left text-sm hover:bg-accent"><span className="font-medium">/{q.shortcut}</span><span className="block truncate text-xs text-muted-foreground">{q.body}</span></button>)}</div>}
        <Textarea aria-label={tab === 'note' ? 'Internal note' : `Reply to ${name}`} className="max-h-40 min-h-12 resize-none border-0 bg-transparent px-1 text-[15px] shadow-none focus-visible:ring-0" rows={2} maxLength={4096} value={text} onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (matches[0]) insert(matches[0].body); else void send(); } }}
          placeholder={tab === 'note' ? 'Only your team sees notes' : 'Type a message, or / for quick replies'} />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          {tab === 'reply' ? <Popover open={quickOpen} onOpenChange={setQuickOpen}><PopoverTrigger asChild><Button variant="secondary" size="sm" className="rounded-full text-primary"><Zap />Quick replies</Button></PopoverTrigger>
            <PopoverContent align="start" className="w-80 p-0"><div className="max-h-72 overflow-y-auto">{quick.length ? quick.map(q => <button key={q.id} type="button" onClick={() => insert(q.body)} className="block w-full border-b px-3 py-2 text-left text-sm last:border-0 hover:bg-accent"><span className="font-medium">/{q.shortcut}</span><span className="block truncate text-xs text-muted-foreground">{q.body}</span></button>) : <p className="p-4 text-sm text-muted-foreground">No quick replies yet.</p>}</div><Link to="/whatsapp" search={{ tab: 'quick' }} className="block border-t px-3 py-2 text-sm font-medium text-primary hover:bg-accent">Manage quick replies</Link></PopoverContent></Popover> : <span />}
          <Button disabled={!text.trim() || busy} onClick={() => void send()}>{busy && <Loader2 className="animate-spin" />}{tab === 'note' ? 'Add note' : 'Send'}</Button>
        </div>
      </div>}
  </div>;
}

/** Outside the 24-hour window WhatsApp only allows an approved template, and only to people who opted in. */
function TemplateReply({ address, contactId, onSent }: { address: string; contactId: string | null; onSent: () => Promise<unknown> }) {
  const templatesFn = useServerFn(listWhatsappTemplates);
  const send = useServerFn(sendWhatsappReply);
  const { data: templates = [], isLoading } = useQuery({ queryKey: ['whatsapp-templates'], queryFn: () => templatesFn(), retry: false });
  const { data: contacts = [] } = useRows('contacts');
  const contact = contacts.find(c => c.id === contactId);
  const approved = templates.filter(t => t.status === 'APPROVED');
  const [pick, setPick] = useState('');
  const [params, setParams] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const t = approved.find(x => `${x.name}|${x.language}` === pick);
  const count = t ? new Set([...t.body.matchAll(/\{\{(\d+)\}\}/g)].map(m => m[1])).size : 0;
  const preview = t ? t.body.replace(/\{\{(\d+)\}\}/g, (_, n) => params[Number(n) - 1] || `{{${n}}}`) : '';
  if (contact && !contact.whatsapp_opt_in) return <div className="rounded-xl border bg-card p-4 text-sm"><p className="font-medium">The reply window has closed</p><p className="mt-1 text-muted-foreground">This contact hasn’t opted in to WhatsApp messages, so a template can’t be sent. You can reply again as soon as they message you.</p>{contactId && <Button asChild variant="outline" size="sm" className="mt-3"><Link to="/prospects/$id" params={{ id: contactId }}>Open contact</Link></Button>}</div>;
  return <div className="space-y-3 rounded-xl border bg-card p-3">
    <p className="text-sm text-muted-foreground">The 24-hour window has closed. Send an approved template to restart the conversation.</p>
    <Select value={pick} onValueChange={v => { setPick(v); setParams([]); }}><SelectTrigger aria-label="Template"><SelectValue placeholder={isLoading ? 'Loading templates…' : approved.length ? 'Choose a template' : 'No approved templates yet'} /></SelectTrigger><SelectContent>{approved.map(x => <SelectItem key={`${x.name}|${x.language}`} value={`${x.name}|${x.language}`}>{x.name} · {x.language}</SelectItem>)}</SelectContent></Select>
    {t && <>
      {Array.from({ length: count }, (_, i) => <Input key={i} aria-label={`Value for {{${i + 1}}}`} placeholder={`Value for {{${i + 1}}}`} value={params[i] ?? ''} onChange={e => setParams(p => { const n = [...p]; n[i] = e.target.value; return n; })} />)}
      <p className="whitespace-pre-wrap rounded-lg bg-muted/60 p-3 text-sm">{preview}</p>
    </>}
    <div className="flex justify-end"><Button disabled={!t || !contactId || busy || params.filter(Boolean).length < count} onClick={async () => {
      if (!t || !contactId) return; setBusy(true);
      try { await send({ data: { key: crypto.randomUUID(), contactId, template: t.name, language: t.language, params: params.slice(0, count), address } }); setPick(''); setParams([]); await onSent(); toast.success('Template sent'); }
      catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
    }}>{busy && <Loader2 className="animate-spin" />}Send template</Button></div>
  </div>;
}
