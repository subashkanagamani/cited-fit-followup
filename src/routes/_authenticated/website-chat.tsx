import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useEffect, useState, useRef } from 'react';
import { Copy, ExternalLink, FileText, Globe, Link2, MessageSquare, MessageSquareText, Plus, RefreshCw, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { SettingsPage } from '@/components/crm/SettingsLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { addChatSource, chatSourceAction, getChatWidget, listChatSources, saveChatWidget } from '@/lib/chat-bot.functions';
import { PUBLIC_APP_URL } from '@/lib/public-url';
import { pageHead } from '@/lib/page-head';

export const Route = createFileRoute('/_authenticated/website-chat')({
  head: () => pageHead('Website chat', 'An AI chatbot for your website that answers from your content, captures leads, books meetings and hands off to your team.'),
  component: WebsiteChat,
});

type W = Awaited<ReturnType<typeof getChatWidget>>['widget'];
const FIELDS = [['name', 'Name'], ['email', 'Work email'], ['phone', 'Phone'], ['company', 'Company'], ['job_title', 'Job title']] as const;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const sel = 'h-9 w-full rounded-md border border-input bg-background px-2 text-sm';

function WebsiteChat() {
  const get = useServerFn(getChatWidget);
  const [tab, setTab] = useState<'setup' | 'knowledge' | 'install'>('setup');
  const { data, isPending, error } = useQuery({ queryKey: ['chat-widget'], queryFn: () => get() });
  if (isPending) return <p className="p-6 text-sm text-muted-foreground">Loading…</p>;
  if (error || !data) return <p className="p-6 text-sm text-destructive">{(error as Error)?.message ?? 'Could not load'}</p>;
  return (
    <SettingsPage wide title="Website chat" description="An AI assistant on your website that answers questions, captures leads and hands off to your team."
      actions={<Button variant="outline" asChild><Link to="/inbox" search={{ view: "chats" }}><MessageSquareText />Open chats</Link></Button>}
      tabs={<nav aria-label="Website chat settings" className="page-tabs">{([['setup', 'Setup'], ['knowledge', 'Knowledge'], ['install', 'Install']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}</nav>}>
      {tab === 'setup' ? <Setup w={data.widget} aiUsed={data.aiUsed} /> : tab === 'knowledge' ? <Knowledge /> : <Install w={data.widget} />}
    </SettingsPage>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return <section className="settings-section"><div className="settings-section-head"><div className="min-w-0 flex-1"><h2>{title}</h2>{hint && <p>{hint}</p>}</div></div><div className="space-y-3 p-5">{children}</div></section>;
}

function Setup({ w, aiUsed }: { w: W; aiUsed: number }) {
  const save = useServerFn(saveChatWidget);
  const qc = useQueryClient();
  const [f, setF] = useState(w);
  const [busy, setBusy] = useState(false);
  useEffect(() => setF(w), [w]);
  const set = <K extends keyof W>(k: K, v: W[K]) => setF(x => ({ ...x, [k]: v }));
  const hours = { tz: f.handoff_hours?.tz ?? 'Asia/Kolkata', days: f.handoff_hours?.days ?? [1, 2, 3, 4, 5], start: f.handoff_hours?.start ?? 9, end: f.handoff_hours?.end ?? 18 };
  const submit = async () => {
    setBusy(true);
    try {
      await save({ data: {
        enabled: f.enabled, bot_name: f.bot_name, company_name: f.company_name || null, greeting: f.greeting, suggestions: f.suggestions.filter(s => s.trim()), color: f.color, accent_color: f.accent_color || null, avatar_url: f.avatar_url || null, auto_open_seconds: f.auto_open_seconds ?? 5, position: f.position as 'right' | 'left',
        tone: f.tone as 'friendly', instructions: f.instructions, capture_mode: f.capture_mode, lead_fields: f.lead_fields as ('name' | 'email')[], qualify: f.qualify.filter(q => q.question.trim()),
        booking_url: f.booking_url ?? '', booking_rule: f.booking_rule, handoff_enabled: f.handoff_enabled, handoff_hours: hours, offline_message: f.offline_message,
        allowed_domains: f.allowed_domains.filter(d => d.trim()), show_branding: f.show_branding, monthly_ai_cap: f.monthly_ai_cap,
      } });
      toast.success('Chatbot saved');
      void qc.invalidateQueries({ queryKey: ['chat-widget'] });
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
      <div className="space-y-4">
        <Section title="Status">
          <label className="flex items-center justify-between gap-3"><span><span className="font-medium">Chatbot is {f.enabled ? 'on' : 'off'}</span><span className="block text-sm text-muted-foreground">When off, the chat button doesn't appear on your website. You can still test it on the preview page.</span></span><Switch checked={f.enabled} onCheckedChange={v => set('enabled', v)} /></label>
          <p className="text-xs text-muted-foreground">{aiUsed.toLocaleString('en-IN')} AI replies this month · limit {f.monthly_ai_cap.toLocaleString('en-IN')}. After the limit, chats go straight to your team (or the offline form).</p>
        </Section>
        <Section title="Look and greeting">
          <div className="grid gap-3 sm:grid-cols-2">
            <Label className="space-y-1.5">Assistant name<Input value={f.bot_name} maxLength={40} onChange={e => set('bot_name', e.target.value)} /></Label>
            <Label className="space-y-1.5">Company name<Input value={f.company_name ?? ''} maxLength={120} onChange={e => set('company_name', e.target.value)} /></Label>
            <Label className="space-y-1.5">Brand colour<div className="flex gap-2"><input type="color" aria-label="Brand colour" value={f.color} onChange={e => set('color', e.target.value)} className="h-9 w-12 cursor-pointer rounded border" /><Input value={f.color} onChange={e => set('color', e.target.value)} /></div></Label>
            <Label className="space-y-1.5">Accent colour <span className="font-normal text-muted-foreground">(chat, send and booking buttons)</span><div className="flex gap-2"><input type="color" aria-label="Accent colour" value={f.accent_color || f.color} onChange={e => set('accent_color', e.target.value)} className="h-9 w-12 cursor-pointer rounded border" /><Input value={f.accent_color ?? ''} placeholder="Same as brand colour" onChange={e => set('accent_color', e.target.value || null)} /></div></Label>
            <Label className="space-y-1.5">Position<select className={sel} value={f.position} onChange={e => set('position', e.target.value)}><option value="right">Bottom right</option><option value="left">Bottom left</option></select></Label>
            <Label className="space-y-1.5">Open automatically<select className={sel} value={String(f.auto_open_seconds ?? 5)} onChange={e => set('auto_open_seconds', Number(e.target.value))}><option value="0">Off — visitors click the button</option>{[3, 5, 10, 20, 30].map(n => <option key={n} value={n}>After {n} seconds on the page</option>)}</select></Label>
          </div>
          <AvatarPicker value={f.avatar_url ?? null} name={f.bot_name} color={f.color} onChange={v => set('avatar_url', v)} />
          <Label className="block space-y-1.5">Greeting<Textarea rows={2} maxLength={400} value={f.greeting} onChange={e => set('greeting', e.target.value)} /></Label>
          <div className="space-y-1.5"><p className="text-sm font-medium">Suggested questions <span className="font-normal text-muted-foreground">(shown as buttons before the first message)</span></p>
            {[0, 1, 2, 3].map(i => <Input key={i} value={f.suggestions[i] ?? ''} maxLength={80} placeholder={i === 0 ? 'e.g. How much does it cost?' : ''} onChange={e => { const s = [...f.suggestions]; s[i] = e.target.value; set('suggestions', s); }} />)}
          </div>
        </Section>
        <Section title="How it talks" hint="It answers only from your Knowledge and offers your team when it doesn't know.">
          <Label className="block space-y-1.5">Tone<select className={sel} value={f.tone} onChange={e => set('tone', e.target.value)}><option value="friendly">Friendly</option><option value="professional">Professional</option><option value="concise">Short and direct</option><option value="enthusiastic">Enthusiastic</option></select></Label>
          <Label className="block space-y-1.5">Extra instructions<Textarea rows={4} maxLength={3000} value={f.instructions} placeholder="e.g. Always mention our free 14-day trial. Don't discuss competitors. Prices are in INR." onChange={e => set('instructions', e.target.value)} /></Label>
        </Section>
        <Section title="Qualify and capture leads" hint="Visitors who share an email or phone become prospects.">
          <Label className="block space-y-1.5">Ask for contact details<select className={sel} value={f.capture_mode} onChange={e => set('capture_mode', e.target.value as W['capture_mode'])}><option value="when_interested">When the visitor shows interest (recommended)</option><option value="before_chat">Before the chat starts</option><option value="never">Never ask (still saved if they share them)</option></select></Label>
          <div className="flex flex-wrap gap-4">{FIELDS.map(([k, l]) => <label key={k} className="flex items-center gap-2 text-sm"><Checkbox checked={f.lead_fields.includes(k)} onCheckedChange={v => set('lead_fields', v === true ? [...f.lead_fields, k] : f.lead_fields.filter(x => x !== k))} />{l}</label>)}</div>
          <div className="space-y-2"><p className="text-sm font-medium">Qualifying questions <span className="font-normal text-muted-foreground">(asked naturally, one at a time, once the visitor is interested)</span></p>
            {f.qualify.map((q, i) => <div key={i} className="flex gap-2"><Input value={q.question} maxLength={200} onChange={e => { const n = [...f.qualify]; n[i] = { ...q, question: e.target.value }; set('qualify', n); }} /><Button variant="ghost" size="icon" aria-label="Remove question" onClick={() => set('qualify', f.qualify.filter((_, j) => j !== i))}><Trash2 className="size-4" /></Button></div>)}
            {f.qualify.length < 6 && <Button variant="outline" size="sm" onClick={() => set('qualify', [...f.qualify, { key: `q${Date.now().toString(36).slice(-5)}`, question: '' }])}><Plus />Add question</Button>}
          </div>
        </Section>
        <Section title="Book meetings" hint="Adds a Book a meeting button to the chat.">
          <Label className="block space-y-1.5">Booking link (Calendly, Google Calendar, Cal.com, HubSpot…)<Input value={f.booking_url ?? ''} placeholder="https://calendly.com/your-team/demo" onChange={e => set('booking_url', e.target.value)} /></Label>
          <Label className="block space-y-1.5">Offer it<select className={sel} value={f.booking_rule} onChange={e => set('booking_rule', e.target.value as W['booking_rule'])}><option value="qualified">Only to qualified visitors</option><option value="interested">To anyone who shows interest</option><option value="off">Never</option></select></Label>
        </Section>
        <Section title="Hand off to your team" hint="Visitors can ask for a person. Your team replies from Inbox → Website chat.">
          <label className="flex items-center gap-2 text-sm"><Switch checked={f.handoff_enabled} onCheckedChange={v => set('handoff_enabled', v)} />Allow live handoff during team hours</label>
          {f.handoff_enabled && <div className="grid gap-3 sm:grid-cols-3">
            <Label className="space-y-1.5">Time zone<Input value={hours.tz} onChange={e => set('handoff_hours', { ...hours, tz: e.target.value })} /></Label>
            <Label className="space-y-1.5">From (hour)<Input type="number" min={0} max={23} value={hours.start} onChange={e => set('handoff_hours', { ...hours, start: Number(e.target.value) })} /></Label>
            <Label className="space-y-1.5">Until (hour)<Input type="number" min={1} max={24} value={hours.end} onChange={e => set('handoff_hours', { ...hours, end: Number(e.target.value) })} /></Label>
            <div className="flex flex-wrap gap-3 sm:col-span-3">{DAYS.map((d, i) => <label key={d} className="flex items-center gap-1.5 text-sm"><Checkbox checked={hours.days.includes(i)} onCheckedChange={v => set('handoff_hours', { ...hours, days: v === true ? [...hours.days, i] : hours.days.filter(x => x !== i) })} />{d}</label>)}</div>
          </div>}
          <Label className="block space-y-1.5">Message when the team is offline<Textarea rows={2} maxLength={400} value={f.offline_message} onChange={e => set('offline_message', e.target.value)} /></Label>
        </Section>
        <Section title="Security and limits">
          <Label className="block space-y-1.5">Allowed websites <span className="font-normal text-muted-foreground">(one per line; empty = any site)</span><Textarea rows={2} value={f.allowed_domains.join('\n')} placeholder="example.com" onChange={e => set('allowed_domains', e.target.value.split('\n'))} /></Label>
          <Label className="block space-y-1.5">Monthly AI reply limit<Input type="number" min={0} value={f.monthly_ai_cap} onChange={e => set('monthly_ai_cap', Math.max(0, Number(e.target.value) || 0))} /></Label>
          <label className="flex items-center gap-2 text-sm"><Switch checked={f.show_branding} onCheckedChange={v => set('show_branding', v)} />Show "Powered by RevoLogic"</label>
        </Section>
        <div className="sticky bottom-0 flex justify-end border-t bg-background/95 py-3 backdrop-blur"><Button disabled={busy} onClick={() => void submit()}>{busy ? 'Saving…' : 'Save chatbot'}</Button></div>
      </div>
      <Preview f={f} />
    </div>
  );
}

/** Static look-alike of the widget so changes are visible before saving. */
/** The assistant's picture: uploaded, resized to 160×160 in the browser and saved with the settings. */
function AvatarPicker({ value, name, color, onChange }: { value: string | null; name: string; color: string; onChange: (v: string | null) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const pick = (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp|gif|svg\+xml)$/.test(file.type)) { toast.error('Choose a PNG, JPG, WebP or SVG image.'); return; }
    if (file.size > 5 * 1024 * 1024) { toast.error('Choose an image under 5 MB.'); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const size = 160, c = document.createElement('canvas');
      c.width = size; c.height = size;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, size, size);
      const s = Math.min(img.width, img.height);
      ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      URL.revokeObjectURL(url);
      onChange(c.toDataURL('image/jpeg', 0.88));
    };
    img.onerror = () => { URL.revokeObjectURL(url); toast.error("Couldn't read that image."); };
    img.src = url;
  };
  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-full text-lg font-bold text-white" style={{ background: color }}>{value ? <img src={value} alt="Assistant picture" className="size-full bg-white object-cover" /> : (name || 'A').charAt(0).toUpperCase()}</div>
      <div className="space-y-1">
        <p className="text-sm font-medium">Assistant picture</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()}>{value ? 'Change picture' : 'Upload picture'}</Button>
          {value && <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>Remove</Button>}
        </div>
        <p className="text-xs text-muted-foreground">{value ? 'Shown in the chat header.' : 'Without one, the chat uses your website’s icon.'}</p>
      </div>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" className="hidden" onChange={e => { pick(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}

function Preview({ f }: { f: W }) {
  return (
    <div className="hidden xl:block">
      <div className="sticky top-4 space-y-2">
        <p className="text-sm font-medium text-muted-foreground">Preview</p>
        <div className="overflow-hidden rounded-2xl border bg-background shadow-lg">
          <div className="flex items-center gap-2.5 px-4 py-3 text-white" style={{ background: f.color }}>
            <div className="grid size-9 place-items-center overflow-hidden rounded-full bg-white/20 font-bold">{f.avatar_url ? <img src={f.avatar_url} alt="" className="size-full bg-white object-cover" /> : (f.bot_name || 'A').charAt(0).toUpperCase()}</div>
            <div><p className="text-sm font-semibold">{f.bot_name}{f.company_name && !f.bot_name.toLowerCase().includes(f.company_name.toLowerCase()) ? ` · ${f.company_name}` : ''}</p><p className="text-xs opacity-90">AI assistant{f.handoff_enabled ? ' · team online' : ''}</p></div>
          </div>
          <div className="space-y-2 bg-muted/40 p-3">
            <div className="max-w-[85%] rounded-2xl rounded-bl-sm border bg-background px-3 py-2 text-sm">{f.greeting}</div>
            <div className="flex flex-wrap gap-1.5">{f.suggestions.filter(s => s.trim()).map(s => <span key={s} className="rounded-full border bg-background px-2.5 py-1 text-xs" style={{ borderColor: f.color, color: f.color }}>{s}</span>)}</div>
            <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm px-3 py-2 text-sm text-white" style={{ background: f.color }}>How much does it cost?</div>
            {f.booking_url && <span className="inline-block rounded-lg px-3 py-1.5 text-sm font-semibold text-white" style={{ background: f.accent_color || f.color }}>Book a meeting</span>}
          </div>
          <div className="border-t p-2.5 text-xs text-muted-foreground">Type your message…</div>
        </div>
      </div>
    </div>
  );
}

function Knowledge() {
  const list = useServerFn(listChatSources), add = useServerFn(addChatSource), act = useServerFn(chatSourceAction);
  const qc = useQueryClient();
  const { data: sources = [] } = useQuery({ queryKey: ['chat-sources'], queryFn: () => list(), refetchInterval: q => (q.state.data?.some(s => s.status === 'queued' || s.status === 'syncing') ? 4000 : false) });
  const [kind, setKind] = useState<'website' | 'page' | 'text' | 'qa' | 'file'>('website');
  const [url, setUrl] = useState(''), [maxPages, setMaxPages] = useState(50), [include, setInclude] = useState(''), [exclude, setExclude] = useState('');
  const [title, setTitle] = useState(''), [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ['chat-sources'] });
  type NewSource = { kind: 'website'; url: string; max_pages: number; include: string[]; exclude: string[] } | { kind: 'page'; url: string } | { kind: 'qa' | 'text'; title: string; body: string };
  const submit = async (payload: NewSource) => {
    setBusy(true);
    try { await add({ data: payload }); toast.success(payload.kind === 'website' ? 'Reading your website — this takes a few minutes for larger sites' : 'Added to knowledge'); setUrl(''); setTitle(''); setBody(''); void refresh(); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const { extractProjectFile } = await import('@/lib/project-files');
      const text = await extractProjectFile(file);
      if (!text.trim()) throw new Error('No text found in that file');
      await add({ data: { kind: 'file', title: file.name.slice(0, 200), body: text } });
      toast.success(`${file.name} added`); void refresh();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const totals = sources.reduce((t, s) => ({ pages: t.pages + s.pages, chunks: t.chunks + s.chunks }), { pages: 0, chunks: 0 });
  const KIND: Record<string, [string, typeof Globe]> = { website: ['Website', Globe], page: ['Page', Link2], text: ['Text', FileText], qa: ['Q&A', MessageSquare], file: ['Document', Upload] };
  return (
    <div className="space-y-4">
      <Section title="Add knowledge" hint="The assistant answers only from what you add here.">
        <div className="flex flex-wrap gap-1.5">{(['website', 'page', 'qa', 'text', 'file'] as const).map(k => <Button key={k} size="sm" variant={kind === k ? 'default' : 'outline'} onClick={() => setKind(k)}>{k === 'website' ? 'Whole website' : k === 'page' ? 'Single page' : k === 'qa' ? 'Q&A' : k === 'text' ? 'Text' : 'Document'}</Button>)}</div>
        {kind === 'website' && <div className="space-y-3">
          <Label className="block space-y-1.5">Website address<Input value={url} placeholder="https://example.com" onChange={e => setUrl(e.target.value)} /></Label>
          <div className="grid gap-3 sm:grid-cols-3">
            <Label className="space-y-1.5">Max pages<Input type="number" min={1} max={300} value={maxPages} onChange={e => setMaxPages(Math.min(300, Math.max(1, Number(e.target.value) || 1)))} /></Label>
            <Label className="space-y-1.5">Only these paths <span className="font-normal text-muted-foreground">(optional)</span><Input value={include} placeholder="/product, /pricing" onChange={e => setInclude(e.target.value)} /></Label>
            <Label className="space-y-1.5">Skip these paths<Input value={exclude} placeholder="/blog, /careers" onChange={e => setExclude(e.target.value)} /></Label>
          </div>
          <p className="text-xs text-muted-foreground">Uses your sitemap when there is one, otherwise follows links from the home page. Re-read automatically every week.</p>
          <Button disabled={busy || !url.trim()} onClick={() => void submit({ kind: 'website', url, max_pages: maxPages, include: include.split(',').map(s => s.trim()).filter(Boolean), exclude: exclude.split(',').map(s => s.trim()).filter(Boolean) })}>{busy ? 'Starting…' : 'Read website'}</Button>
        </div>}
        {kind === 'page' && <div className="space-y-3"><Label className="block space-y-1.5">Page address<Input value={url} placeholder="https://example.com/pricing" onChange={e => setUrl(e.target.value)} /></Label><Button disabled={busy || !url.trim()} onClick={() => void submit({ kind: 'page', url })}>Add page</Button></div>}
        {kind === 'qa' && <div className="space-y-3"><Label className="block space-y-1.5">Question<Input value={title} maxLength={300} placeholder="Do you offer a free trial?" onChange={e => setTitle(e.target.value)} /></Label><Label className="block space-y-1.5">Answer<Textarea rows={4} maxLength={5000} value={body} onChange={e => setBody(e.target.value)} /></Label><Button disabled={busy || !title.trim() || !body.trim()} onClick={() => void submit({ kind: 'qa', title, body })}>Add Q&amp;A</Button></div>}
        {kind === 'text' && <div className="space-y-3"><Label className="block space-y-1.5">Title<Input value={title} maxLength={200} placeholder="Pricing and plans" onChange={e => setTitle(e.target.value)} /></Label><Label className="block space-y-1.5">Text<Textarea rows={8} value={body} onChange={e => setBody(e.target.value)} /></Label><Button disabled={busy || !title.trim() || !body.trim()} onClick={() => void submit({ kind: 'text', title, body })}>Add text</Button></div>}
        {kind === 'file' && <div className="space-y-2"><Label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-muted"><Upload className="size-4" />{busy ? 'Reading…' : 'Choose a PDF, Word, TXT or Markdown file'}<input type="file" className="sr-only" accept=".pdf,.docx,.txt,.md" disabled={busy} onChange={e => { void onFile(e.target.files?.[0]); e.target.value = ''; }} /></Label><p className="text-xs text-muted-foreground">The file is read in your browser; only its text is stored.</p></div>}
      </Section>
      <Section title={`Knowledge (${sources.length})`} hint={`${totals.pages.toLocaleString('en-IN')} pages and documents · ${totals.chunks.toLocaleString('en-IN')} searchable passages`}>
        {!sources.length ? <p className="text-sm text-muted-foreground">Nothing added yet. Start with your website.</p> : (
          <div className="divide-y">{sources.map(s => { const [label, Icon] = KIND[s.kind] ?? ['', Globe]; return (
            <div key={s.id} className="flex flex-wrap items-center gap-3 py-3">
              <Icon className="size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{s.title}</p><p className="truncate text-xs text-muted-foreground">{label}{s.url ? ` · ${s.url}` : ''} · {s.pages} {s.kind === 'website' ? 'pages' : 'item'} · {s.chunks} passages</p>{s.last_error && <p className="text-xs text-destructive">{s.last_error}</p>}</div>
              <Badge variant={s.status === 'ready' ? 'secondary' : s.status === 'error' ? 'destructive' : 'outline'}>{s.status === 'ready' ? 'Ready' : s.status === 'error' ? 'Failed' : s.status === 'queued' ? 'Queued' : 'Reading…'}</Badge>
              <Button size="icon" variant="ghost" aria-label="Read again" disabled={s.status === 'syncing'} onClick={async () => { try { await act({ data: { id: s.id, action: 'resync' } }); void refresh(); } catch (e) { toast.error((e as Error).message); } }}><RefreshCw className="size-4" /></Button>
              <Button size="icon" variant="ghost" aria-label="Remove" onClick={async () => { try { await act({ data: { id: s.id, action: 'delete' } }); void refresh(); } catch (e) { toast.error((e as Error).message); } }}><Trash2 className="size-4" /></Button>
            </div>); })}</div>
        )}
      </Section>
    </div>
  );
}

function Install({ w }: { w: W }) {
  const snippet = `<script src="${PUBLIC_APP_URL}/api/public/chat/widget" data-key="${w.public_key}" async></script>`;
  const demo = `${PUBLIC_APP_URL}/api/public/chat/demo?key=${w.public_key}`;
  return (
    <div className="space-y-4">
      <Section title="Add the code to your website" hint="Paste it before </body> on every page, or in your site builder's footer scripts.">
        <pre className="overflow-x-auto rounded-lg bg-muted p-3 text-xs"><code>{snippet}</code></pre>
        <Button variant="outline" onClick={() => { void navigator.clipboard.writeText(snippet); toast.success('Code copied'); }}><Copy />Copy code</Button>
      </Section>
      <Section title="Turn it on" hint={w.enabled ? 'Your chatbot is on.' : 'Your chatbot is off — switch it on in Setup when you are happy with the answers.'}>
        <Badge variant={w.enabled ? 'secondary' : 'outline'}>{w.enabled ? 'On' : 'Off'}</Badge>
      </Section>
      <Section title="Test it" hint="Opens a preview page with your chatbot. Works while it's off; test chats appear in the Inbox.">
        <Button asChild><a href={demo} target="_blank" rel="noreferrer"><ExternalLink />Open preview page</a></Button>
      </Section>
    </div>
  );
}
