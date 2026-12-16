/*
 * Settings → WhatsApp (Gallabox-style channel page): number health, templates with a ready-made library,
 * automatic replies (welcome, business hours, keywords, opt-out, AI assistant), quick replies and the business
 * profile. Conversations live in the Inbox and broadcasts in Campaigns.
 */
import { useEffect, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { AlertCircle, Bot, Copy, ExternalLink, Loader2, Phone, Plus, Reply, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { supabase } from '@/integrations/supabase/client';
import { useIntegrations } from '@/components/campaigns/CampaignUi';
import { CATEGORY_LABEL, fillVars, languageName, type WaButton } from '@/components/campaigns/WhatsappUi';
import { saveWhatsappAutomation } from '@/lib/whatsapp-broadcast.functions';
import { saveWhatsappProfile, whatsappHealth, whatsappProfile, whatsappResync, VERTICALS } from '@/lib/whatsapp-inbox.functions';
import { DEFAULT_AUTOMATION, parseAutomation, type WhatsappAutomation } from '@/lib/whatsapp-automation';
import { TEMPLATE_LIBRARY } from '@/lib/whatsapp-library';
import { shortWhen } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { SettingsRow, SettingsSection, StatusText } from './SettingsLayout';
import { FilterChip } from './PageHeader';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = (t: string) => (supabase as unknown as { from: (t: string) => any }).from(t);
const QUALITY: Record<string, { label: string; tone: 'ok' | 'warn' | 'off' }> = { green: { label: 'High', tone: 'ok' }, yellow: { label: 'Medium', tone: 'warn' }, red: { label: 'Low', tone: 'warn' } };
const STATUS: Record<string, { label: string; tone: 'ok' | 'warn' | 'off' }> = { APPROVED: { label: 'Approved', tone: 'ok' }, PENDING: { label: 'In review', tone: 'off' }, IN_APPEAL: { label: 'In review', tone: 'off' }, REJECTED: { label: 'Rejected', tone: 'warn' }, PAUSED: { label: 'Paused', tone: 'warn' }, DISABLED: { label: 'Disabled', tone: 'warn' } };
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** A WhatsApp message as the recipient sees it, small enough for a card. */
export function BubblePreview({ header, body, footer, buttons = [] }: { header?: string | undefined; body: string; footer?: string | undefined; buttons?: WaButton[] }) {
  return (
    <div className="rounded-lg bg-[#ECE5DD] p-3">
      <div className="max-w-full rounded-lg rounded-tl-none bg-white p-2 text-[13px] leading-snug text-[#111B21] shadow-sm">
        {header && <p className="pb-1 font-semibold">{header}</p>}
        <p className="line-clamp-6 whitespace-pre-wrap break-words">{body}</p>
        {footer && <p className="pt-1 text-[11px] text-[#667781]">{footer}</p>}
      </div>
      {buttons.slice(0, 3).map((b, i) => <div key={i} className="mt-1 flex items-center justify-center gap-1.5 rounded-lg bg-white py-1.5 text-[12px] font-medium text-[#0B7FD4] shadow-sm">{b.type === 'URL' ? <ExternalLink className="size-3" /> : b.type === 'PHONE_NUMBER' ? <Phone className="size-3" /> : <Reply className="size-3" />}{b.text}</div>)}
    </div>
  );
}

// ---------- Overview ----------
export function WhatsappOverview({ account }: { account: { number?: string; name?: string; quality?: string; dailyLimit?: number | null; error?: string } }) {
  const since = new Date(Date.now() - 7 * 86400000).toISOString();
  const { data: stats } = useQuery({ queryKey: ['wa-overview-stats'], queryFn: async () => {
    const count = async (q: PromiseLike<{ count: number | null }>) => (await q).count ?? 0;
    const [conversations, received, sent, failed] = await Promise.all([
      count(table('whatsapp_conversations').select('id', { count: 'exact', head: true }).gte('last_message_at', since)),
      count(table('whatsapp_messages').select('id', { count: 'exact', head: true }).eq('direction', 'inbound').gte('created_at', since)),
      count(table('whatsapp_messages').select('id', { count: 'exact', head: true }).eq('direction', 'outbound').gte('created_at', since)),
      count(table('whatsapp_messages').select('id', { count: 'exact', head: true }).eq('status', 'failed').gte('created_at', since)),
    ]);
    const { data: recentFailed } = await table('whatsapp_messages').select('id,address,body,error,created_at').eq('status', 'failed').gte('created_at', since).order('created_at', { ascending: false }).limit(10);
    return { conversations, received, sent, failed, recentFailed: (recentFailed ?? []) as { id: string; address: string; body: string; error: string | null; created_at: string }[] };
  } });
  const { data: status } = useIntegrations();
  const a = parseAutomation(status?.whatsapp?.config?.['automation']);
  const q = QUALITY[account.quality ?? ''];
  return <>
    {account.error && <p role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/5 px-5 py-3 text-sm text-destructive"><AlertCircle className="mt-0.5 size-4 shrink-0" />{account.error}</p>}
    <ConnectionHealth />
    <SettingsSection title="Number" description="As Meta reports it.">
      <SettingsRow label="Phone number"><p className="pt-2 text-sm font-medium">{account.number || '—'}</p></SettingsRow>
      <SettingsRow label="Display name" hint="Shown to people you message."><p className="pt-2 text-sm">{account.name || '—'}</p></SettingsRow>
      <SettingsRow label="Quality rating" hint="Falls when people block or report your messages."><p className="pt-2">{q ? <StatusText tone={q.tone}>{q.label}</StatusText> : <StatusText tone="off">Not rated yet</StatusText>}</p></SettingsRow>
      <SettingsRow label="Messaging limit" hint="New conversations you can start per day."><p className="pt-2 text-sm">{account.dailyLimit === 0 ? 'Unlimited' : account.dailyLimit ? `${account.dailyLimit.toLocaleString('en-IN')} a day` : '—'}</p></SettingsRow>
    </SettingsSection>
    <SettingsSection title="Last 7 days" flush>
      <div className="grid grid-cols-2 divide-x divide-y sm:grid-cols-4 sm:divide-y-0">{([['Conversations', stats?.conversations], ['Received', stats?.received], ['Sent', stats?.sent], ['Failed', stats?.failed]] as const).map(([l, v]) => <div key={l} className="px-5 py-4"><p className="text-xs text-muted-foreground">{l}</p><p className={cn('mt-1 text-2xl font-semibold tabular-nums', l === 'Failed' && v ? 'text-destructive' : '')}>{v ?? '…'}</p></div>)}</div>
    </SettingsSection>
    <SettingsSection title="Automatic replies" actions={<Button variant="outline" size="sm" asChild><Link to="/whatsapp" search={{ tab: 'automation' }}>Edit</Link></Button>}>
      {([['AI assistant', a.ai.enabled], ['Welcome message', a.welcome.enabled], ['Away message', a.away.enabled], ['Keyword replies', a.rules.length > 0], ['STOP to unsubscribe', a.optout.enabled]] as const).map(([l, on]) => <div key={l} className="flex items-center justify-between py-3 text-sm"><span>{l}{l === 'Keyword replies' && a.rules.length ? ` (${a.rules.length})` : ''}</span><StatusText ok={on}>{on ? 'On' : 'Off'}</StatusText></div>)}
    </SettingsSection>
    {!!stats?.recentFailed.length && <SettingsSection title="Messages that failed" description="Meta’s reason for each, newest first." flush>
      <div className="divide-y">{stats.recentFailed.map(f => <div key={f.id} className="px-5 py-3 text-sm"><div className="flex items-center justify-between gap-3"><Link to="/inbox" search={{ c: `wa:${f.address}` }} className="font-medium hover:underline">+{f.address}</Link><span className="text-xs text-muted-foreground">{shortWhen(f.created_at)}</span></div><p className="truncate text-muted-foreground">{f.body}</p><p className="mt-0.5 text-xs text-destructive">{f.error || 'No reason given'}</p></div>)}</div>
    </SettingsSection>}
  </>;
}

function ConnectionHealth() {
  const qc = useQueryClient();
  const load = useServerFn(whatsappHealth);
  const resync = useServerFn(whatsappResync);
  const { data: h, isLoading, refetch } = useQuery({ queryKey: ['wa-health'], queryFn: () => load(), staleTime: 60000 });
  const [busy, setBusy] = useState(false);
  const healthy = !!h && h.tokenOk && h.subscribed !== false;
  return <SettingsSection title="Connection" description={isLoading ? 'Checking…' : healthy ? 'Messages and delivery updates are reaching RevoLogic.' : 'Something needs attention.'}
    actions={<>
      <Button variant="outline" size="sm" disabled={busy} onClick={async () => { setBusy(true); try { await resync(); toast.success('Resynced'); await Promise.all([refetch(), qc.invalidateQueries({ queryKey: ['wa-account'] })]); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } }}>{busy && <Loader2 className="animate-spin" />}Resync</Button>
      <Button variant="ghost" size="sm" asChild><Link to="/whatsapp/connect">Reconnect</Link></Button>
    </>}>
    {h && <>
      <div className="flex items-center justify-between py-3 text-sm"><span>Connected</span><span className="text-muted-foreground">{h.connectedVia === 'facebook' ? 'Through Meta' : 'With your own Meta app'}{h.coexistence ? ' · also on the WhatsApp Business app' : ''}</span></div>
      <div className="flex items-center justify-between py-3 text-sm"><span>Access</span>{h.tokenOk ? <StatusText ok>Working</StatusText> : <StatusText tone="warn">{h.tokenError || 'Expired — reconnect'}</StatusText>}</div>
      <div className="flex items-center justify-between py-3 text-sm"><span>Message tracking</span>{h.subscribed === null ? <StatusText tone="off">Couldn’t check</StatusText> : h.subscribed ? <StatusText ok>On</StatusText> : <StatusText tone="warn">Off — press Resync</StatusText>}</div>
      <div className="flex items-center justify-between py-3 text-sm"><span>Last message received</span><span className="text-muted-foreground">{h.lastEventAt ? shortWhen(h.lastEventAt) : 'None yet'}</span></div>
    </>}
  </SettingsSection>;
}

// ---------- Templates ----------
type Tpl = { name: string; language: string; status: string; category: string; body: string; footer: string; header: { format: string; text: string } | null; buttons: WaButton[]; rejectedReason: string };
export function WhatsappTemplates({ templates, error }: { templates: Tpl[]; error: Error | null }) {
  const navigate = useNavigate();
  const [view, setView] = useState<'mine' | 'library'>(templates.length ? 'mine' : 'library');
  const [chip, setChip] = useState<'all' | 'APPROVED' | 'PENDING' | 'REJECTED'>('all');
  const [q, setQ] = useState('');
  const [useCase, setUseCase] = useState('All');
  const inGroup = (t: Tpl, c: typeof chip) => c === 'all' || (c === 'PENDING' ? ['PENDING', 'IN_APPEAL'].includes(t.status) : t.status === c);
  const mine = templates.filter(t => inGroup(t, chip) && `${t.name} ${t.body}`.toLowerCase().includes(q.toLowerCase()));
  const lib = TEMPLATE_LIBRARY.filter(t => (useCase === 'All' || t.useCase === useCase) && `${t.title} ${t.body}`.toLowerCase().includes(q.toLowerCase()));
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-2">
      <nav className="page-tabs mr-2 border-0" aria-label="Templates">{([['mine', `My templates`], ['library', 'Library']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)}>{l}{k === 'mine' && <span className="page-tab-count">{templates.length}</span>}</button>)}</nav>
      <div className="relative ml-auto w-full sm:w-64"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input value={q} onChange={e => setQ(e.target.value)} placeholder="Search templates" className="h-9 bg-card pl-9" /></div>
    </div>
    {view === 'mine' ? <>
      <div className="flex flex-wrap gap-2">{([['all', 'All'], ['APPROVED', 'Approved'], ['PENDING', 'In review'], ['REJECTED', 'Rejected']] as const).map(([v, l]) => <FilterChip key={v} active={chip === v} onClick={() => setChip(v)} count={templates.filter(t => inGroup(t, v)).length}>{l}</FilterChip>)}</div>
      {error && <p role="alert" className="rounded-lg bg-destructive/5 px-4 py-3 text-sm text-destructive">{error.message}</p>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{mine.map(t => { const s = STATUS[t.status] ?? { label: t.status.toLowerCase(), tone: 'off' as const }; return (
        <article key={`${t.name}|${t.language}`} className="flex flex-col overflow-hidden rounded-xl border bg-card">
          <div className="p-3"><BubblePreview header={t.header?.format === 'TEXT' ? t.header.text : t.header?.format ? `[${t.header.format.toLowerCase()}]` : undefined} body={t.body} footer={t.footer} buttons={t.buttons} /></div>
          <div className="mt-auto space-y-2 border-t px-4 py-3">
            <div className="flex items-start justify-between gap-2"><p className="min-w-0 truncate font-mono text-sm font-semibold">{t.name}</p>
              <DropdownMenu><DropdownMenuTrigger asChild><Button size="sm" variant="ghost" className="-mr-2 h-7 px-2 text-muted-foreground">More</Button></DropdownMenuTrigger><DropdownMenuContent align="end">
                {t.status === 'APPROVED' && <DropdownMenuItem onSelect={() => navigate({ to: '/whatsapp/broadcast/$broadcastId', params: { broadcastId: 'new' }, search: { template: `${t.name}|${t.language}` } })}>Use in a broadcast</DropdownMenuItem>}
                <DropdownMenuItem asChild><Link to="/whatsapp/templates/$templateId" params={{ templateId: 'new' }} search={{ from: `${t.name}|${t.language}` }}>{t.status === 'REJECTED' ? 'Edit and resubmit' : 'Copy as new'}</Link></DropdownMenuItem>
              </DropdownMenuContent></DropdownMenu></div>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground"><StatusText tone={s.tone}>{s.label}</StatusText><span>{CATEGORY_LABEL[t.category] ?? t.category}</span><span>{languageName(t.language)}</span></p>
            {t.status === 'REJECTED' && t.rejectedReason && <p className="text-xs text-destructive">{t.rejectedReason.replace(/_/g, ' ').toLowerCase()}</p>}
          </div>
        </article>); })}</div>
      {!mine.length && !error && <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">{templates.length ? 'No templates match.' : <>No templates yet. <button type="button" className="font-medium text-primary hover:underline" onClick={() => setView('library')}>Start from the library</button> or create your own.</>}</div>}
    </> : <>
      <div className="flex flex-wrap gap-2">{['All', 'Sales', 'Meetings', 'Events', 'Service', 'Payments'].map(u => <FilterChip key={u} active={useCase === u} onClick={() => setUseCase(u)}>{u}</FilterChip>)}</div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{lib.map(t => (
        <article key={t.id} className="flex flex-col overflow-hidden rounded-xl border bg-card">
          <div className="p-3"><BubblePreview body={fillVars(t.body, t.samples)} footer={t.footer} buttons={(t.buttons ?? []).map(b => ({ type: b.type, text: b.text }))} /></div>
          <div className="mt-auto flex items-center justify-between gap-3 border-t px-4 py-3">
            <div className="min-w-0"><p className="truncate text-sm font-semibold">{t.title}</p><p className="text-xs text-muted-foreground">{t.useCase} · {CATEGORY_LABEL[t.category]}</p></div>
            <Button size="sm" variant="outline" asChild><Link to="/whatsapp/templates/$templateId" params={{ templateId: 'new' }} search={{ library: t.id }}>Use</Link></Button>
          </div>
        </article>))}</div>
      <p className="text-xs text-muted-foreground">Library templates open in the editor so you can adjust them. Every template is reviewed by Meta before you can send it.</p>
    </>}
  </div>;
}

// ---------- Automatic replies ----------
export function WhatsappAutomations() {
  const qc = useQueryClient();
  const save = useServerFn(saveWhatsappAutomation);
  const { data: status } = useIntegrations();
  const stored = status?.whatsapp?.config?.['automation'];
  const [a, setA] = useState<WhatsappAutomation>(DEFAULT_AUTOMATION);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setA(parseAutomation(stored)); }, [stored]);
  const { data: bot } = useQuery({ queryKey: ['chat-widget-exists'], queryFn: async () => ((await table('chat_widgets').select('id').limit(1).maybeSingle()).data ?? null) as { id: string } | null });
  const set = (patch: Partial<WhatsappAutomation>) => setA(v => ({ ...v, ...patch }));
  const setRule = (i: number, patch: Partial<WhatsappAutomation['rules'][number]>) => set({ rules: a.rules.map((r, j) => j === i ? { ...r, ...patch } : r) });
  const submit = async () => {
    setBusy(true);
    try {
      const clean = { ...a, rules: a.rules.map(r => ({ ...r, keywords: r.keywords.map(k => k.trim()).filter(Boolean) })).filter(r => r.keywords.length && r.reply.trim()) };
      await save({ data: clean });
      toast.success('Saved');
      await qc.invalidateQueries({ queryKey: ['integrations'] });
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const toggle = (on: boolean, onChange: (v: boolean) => void, label: string) => <Switch checked={on} onCheckedChange={onChange} aria-label={label} />;
  return <>
    <SettingsSection title={<span className="inline-flex items-center gap-2"><Bot className="size-4 text-muted-foreground" />AI assistant</span>} description="Answers WhatsApp messages from your website-chat Knowledge until a teammate takes over." actions={toggle(a.ai.enabled, v => set({ ai: { ...a.ai, enabled: v } }), 'AI assistant')}>
      {!bot && <p className="py-3 text-sm text-muted-foreground">Set up the assistant first in <Link to="/website-chat" className="font-medium text-primary hover:underline">Settings → Website chat</Link>: its Knowledge, tone and booking link are used here too.</p>}
      {a.ai.enabled && <SettingsRow label="Hand-off message" hint="Sent when it passes the chat to your team." htmlFor="wa-handoff"><Input id="wa-handoff" maxLength={500} value={a.ai.handoff_text} onChange={e => set({ ai: { ...a.ai, handoff_text: e.target.value } })} /></SettingsRow>}
      {a.ai.enabled && <p className="py-3 text-xs text-muted-foreground">It stops in a chat once someone replies, assigns it, or clicks Take over. It shares the website chat’s monthly AI limit.</p>}
    </SettingsSection>

    <SettingsSection title="Welcome message" description="Sent once, the first time someone messages this number." actions={toggle(a.welcome.enabled, v => set({ welcome: { ...a.welcome, enabled: v } }), 'Welcome message')}>
      {a.welcome.enabled && <div className="py-4"><Textarea aria-label="Welcome message" rows={3} maxLength={1000} value={a.welcome.text} onChange={e => set({ welcome: { ...a.welcome, text: e.target.value } })} /></div>}
    </SettingsSection>

    <SettingsSection title="Away message" description={a.ai.enabled ? 'Not sent while the AI assistant is on — it answers around the clock.' : 'Sent outside working hours, at most once every 12 hours per person.'} actions={toggle(a.away.enabled, v => set({ away: { ...a.away, enabled: v } }), 'Away message')}>
      {a.away.enabled && <>
        <SettingsRow label="Message" htmlFor="wa-away"><Textarea id="wa-away" rows={3} maxLength={1000} value={a.away.text} onChange={e => set({ away: { ...a.away, text: e.target.value } })} /></SettingsRow>
        <SettingsRow label="Working days"><div className="flex flex-wrap gap-1.5">{DAYS.map((d, i) => <FilterChip key={d} active={a.away.days.includes(i)} onClick={() => set({ away: { ...a.away, days: a.away.days.includes(i) ? a.away.days.filter(x => x !== i) : [...a.away.days, i] } })}>{d}</FilterChip>)}</div></SettingsRow>
        <SettingsRow label="Working hours" hint={a.away.tz}><div className="flex items-center gap-2"><Input aria-label="Opens at (hour)" className="w-20" type="number" min={0} max={23} value={a.away.start_hour} onChange={e => set({ away: { ...a.away, start_hour: Math.max(0, Math.min(23, Number(e.target.value))) } })} /><span className="text-sm text-muted-foreground">to</span><Input aria-label="Closes at (hour)" className="w-20" type="number" min={1} max={24} value={a.away.end_hour} onChange={e => set({ away: { ...a.away, end_hour: Math.max(1, Math.min(24, Number(e.target.value))) } })} /><span className="text-sm text-muted-foreground">hrs</span></div></SettingsRow>
      </>}
    </SettingsSection>

    <SettingsSection title="Keyword replies" description="Instant answers to common words like “price” or “brochure”. The first match replies." actions={<Button variant="outline" size="sm" disabled={a.rules.length >= 20} onClick={() => set({ rules: [...a.rules, { keywords: [''], reply: '', match: 'contains' }] })}><Plus />Add</Button>}>
      {a.rules.map((r, i) => <div key={i} className="space-y-2 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <Select value={r.match} onValueChange={v => setRule(i, { match: v as 'exact' | 'contains' })}><SelectTrigger className="h-9 w-44" aria-label="How the keyword matches"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="contains">Message contains</SelectItem><SelectItem value="exact">Message is exactly</SelectItem></SelectContent></Select>
          <Input className="h-9 min-w-[180px] flex-1" aria-label="Keywords" placeholder="price, pricing, cost" value={r.keywords.join(', ')} onChange={e => setRule(i, { keywords: e.target.value.split(',').map(k => k.trimStart()).slice(0, 10) })} />
          <Button variant="ghost" size="icon" className="size-9" aria-label="Remove reply" onClick={() => set({ rules: a.rules.filter((_, j) => j !== i) })}><Trash2 className="size-4" /></Button>
        </div>
        <Textarea aria-label="Reply" rows={2} maxLength={1000} placeholder="Our plans start at …" value={r.reply} onChange={e => setRule(i, { reply: e.target.value })} />
      </div>)}
    </SettingsSection>

    <SettingsSection title="STOP to unsubscribe" description="Replies like STOP remove WhatsApp consent; broadcasts and sequences skip them. START subscribes again." actions={toggle(a.optout.enabled, v => set({ optout: { ...a.optout, enabled: v } }), 'STOP to unsubscribe')}>
      {a.optout.enabled && <SettingsRow label="Confirmation" htmlFor="wa-optout"><Input id="wa-optout" maxLength={500} value={a.optout.reply} onChange={e => set({ optout: { ...a.optout, reply: e.target.value } })} /></SettingsRow>}
    </SettingsSection>
    <div className="flex justify-end"><Button disabled={busy || !status?.whatsapp} onClick={() => void submit()}>{busy && <Loader2 className="animate-spin" />}Save automatic replies</Button></div>
  </>;
}

// ---------- Quick replies ----------
export function WhatsappQuickReplies() {
  const qc = useQueryClient();
  const { data: rows = [] } = useQuery({ queryKey: ['wa-quick-replies'], queryFn: async () => ((await table('whatsapp_quick_replies').select('id,shortcut,body').order('shortcut')).data ?? []) as { id: string; shortcut: string; body: string }[] });
  const [shortcut, setShortcut] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ['wa-quick-replies'] });
  const add = async () => {
    const key = shortcut.trim().replace(/^\//, '').toLowerCase().replace(/\s+/g, '-');
    if (!key || !body.trim()) return;
    setBusy(true);
    const { data: ws } = await supabase.rpc('current_workspace_id');
    const { error } = await table('whatsapp_quick_replies').insert({ workspace_id: ws, shortcut: key, body: body.trim() });
    setBusy(false);
    if (error) { toast.error(error.code === '23505' ? 'That shortcut is already used.' : error.message); return; }
    setShortcut(''); setBody(''); await refresh();
  };
  return <>
    <SettingsSection title="Add a quick reply" description="Type / and the shortcut in an Inbox reply to insert it. {{name}} becomes the person’s first name.">
      <div className="space-y-2 py-4">
        <div className="flex items-center gap-2"><span className="text-sm text-muted-foreground">/</span><Input aria-label="Shortcut" className="max-w-56" placeholder="pricing" maxLength={40} value={shortcut} onChange={e => setShortcut(e.target.value)} /></div>
        <Textarea aria-label="Reply text" rows={3} maxLength={4000} placeholder="Hi {{name}}, our plans start at …" value={body} onChange={e => setBody(e.target.value)} />
        <div className="flex justify-end"><Button disabled={busy || !shortcut.trim() || !body.trim()} onClick={() => void add()}><Plus />Add</Button></div>
      </div>
    </SettingsSection>
    <SettingsSection title="Saved replies" description={`${rows.length} saved`} flush>
      <div className="divide-y">{rows.map(r => <div key={r.id} className="flex items-start gap-3 px-5 py-3"><div className="min-w-0 flex-1"><p className="text-sm font-medium">/{r.shortcut}</p><p className="whitespace-pre-wrap text-sm text-muted-foreground">{r.body}</p></div>
        <Button variant="ghost" size="icon" className="size-8" aria-label={`Copy /${r.shortcut}`} onClick={() => void navigator.clipboard.writeText(r.body).then(() => toast.success('Copied'))}><Copy className="size-4" /></Button>
        <Button variant="ghost" size="icon" className="size-8" aria-label={`Delete /${r.shortcut}`} onClick={async () => { const { error } = await table('whatsapp_quick_replies').delete().eq('id', r.id); if (error) toast.error(error.message); else await refresh(); }}><Trash2 className="size-4" /></Button></div>)}
        {!rows.length && <p className="px-5 py-6 text-sm text-muted-foreground">No quick replies yet.</p>}</div>
    </SettingsSection>
  </>;
}

// ---------- Business profile ----------
const VERTICAL_LABEL: Record<string, string> = { OTHER: 'Other', AUTO: 'Automotive', BEAUTY: 'Beauty, spa and salon', APPAREL: 'Clothing and apparel', EDU: 'Education', ENTERTAIN: 'Entertainment', EVENT_PLAN: 'Event planning', FINANCE: 'Finance and banking', GROCERY: 'Food and grocery', GOVT: 'Public service', HOTEL: 'Hotel and lodging', HEALTH: 'Medical and health', NONPROFIT: 'Non-profit', PROF_SERVICES: 'Professional services', RETAIL: 'Shopping and retail', TRAVEL: 'Travel and transportation', RESTAURANT: 'Restaurant' };
export function WhatsappProfile() {
  const load = useServerFn(whatsappProfile);
  const save = useServerFn(saveWhatsappProfile);
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['wa-profile'], queryFn: () => load(), retry: false });
  const [f, setF] = useState({ about: '', address: '', description: '', email: '', web1: '', web2: '', vertical: 'OTHER' });
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (data) setF({ about: data.about, address: data.address, description: data.description, email: data.email, web1: data.websites[0] ?? '', web2: data.websites[1] ?? '', vertical: data.vertical }); }, [data]);
  if (isLoading) return <p className="text-sm text-muted-foreground">Loading profile…</p>;
  if (error) return <p role="alert" className="text-sm text-destructive">{(error as Error).message}</p>;
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF(v => ({ ...v, [k]: e.target.value }));
  return <form onSubmit={async e => {
    e.preventDefault(); setBusy(true);
    try { await save({ data: { about: f.about, address: f.address, description: f.description, email: f.email, websites: [f.web1, f.web2].map(w => w.trim()).filter(Boolean), vertical: f.vertical as (typeof VERTICALS)[number] } }); toast.success('Profile saved'); await refetch(); }
    catch (err) { toast.error((err as Error).message); } finally { setBusy(false); }
  }}>
    <SettingsSection title="Business profile" description="What people see when they tap your name in WhatsApp." footer={<Button disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button>}>
      {data?.picture && <SettingsRow label="Profile photo" hint="Change it in WhatsApp Manager."><img src={data.picture} alt="WhatsApp profile" className="size-14 rounded-full border object-cover" /></SettingsRow>}
      <SettingsRow label="About" hint="Up to 139 characters." htmlFor="wp-about"><Input id="wp-about" maxLength={139} value={f.about} onChange={set('about')} /></SettingsRow>
      <SettingsRow label="Description" htmlFor="wp-desc"><Textarea id="wp-desc" rows={3} maxLength={512} value={f.description} onChange={set('description')} /></SettingsRow>
      <SettingsRow label="Category"><Select value={f.vertical} onValueChange={v => setF(x => ({ ...x, vertical: v }))}><SelectTrigger aria-label="Category"><SelectValue /></SelectTrigger><SelectContent>{VERTICALS.map(v => <SelectItem key={v} value={v}>{VERTICAL_LABEL[v] ?? v}</SelectItem>)}</SelectContent></Select></SettingsRow>
      <SettingsRow label="Address" htmlFor="wp-address"><Input id="wp-address" maxLength={256} value={f.address} onChange={set('address')} /></SettingsRow>
      <SettingsRow label="Email" htmlFor="wp-email"><Input id="wp-email" type="email" maxLength={128} value={f.email} onChange={set('email')} /></SettingsRow>
      <SettingsRow label="Websites" hint="Up to two."><div className="space-y-2"><Input aria-label="Website 1" type="url" placeholder="https://" value={f.web1} onChange={set('web1')} /><Input aria-label="Website 2" type="url" placeholder="https://" value={f.web2} onChange={set('web2')} /></div></SettingsRow>
    </SettingsSection>
  </form>;
}
