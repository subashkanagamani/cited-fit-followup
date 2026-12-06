import { useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { AlertTriangle, Braces, Check, Eye, Linkedin, Loader2, Mail, MessageCircle, MessageSquare, Plus, Sparkles, UserMinus, UserPlus, ThumbsUp, Send, type LucideIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { draftCampaignStep } from '@/lib/campaign-builder.functions';
import { sendTestFromMailbox } from '@/lib/mailboxes.functions';
import { useSession } from '@/hooks/useAuth';
import { builderChecks, isWritten, stepInfo, stepDays, type BuilderCheck } from '@/lib/campaign-steps';
import { personalizeMessage } from '@/lib/linkedin-rules';
import type { SequenceAction, SequenceStep } from '@/lib/sequence-graph';
import { initials } from '@/lib/dates';
import { cn } from '@/lib/utils';

export type AiBrief = { offer: string; tone: string; goal: string };
type Lead = Record<string, unknown> & { id: string };
const ICON: Record<SequenceAction, LucideIcon> = { view_profile: Eye, send_invitation: UserPlus, send_invitation_plain: UserPlus, send_message: MessageSquare, withdraw_invitation: UserMinus, send_email: Mail, send_whatsapp: MessageCircle };
const TOKENS: [string, string][] = [['first_name', 'First name'], ['last_name', 'Last name'], ['company', 'Company'], ['job_title', 'Job title'], ['city', 'City']];
const leadName = (l: Lead) => [l['first_name'], l['last_name']].filter(Boolean).join(' ') || 'Prospect';

export function ChecksList({ checks }: { checks: BuilderCheck[] }) {
  return <ul className="space-y-3 text-sm">{checks.map(c => <li key={c.text} className="flex gap-2.5">{c.ok ? <Check className="mt-0.5 size-4 shrink-0 text-success" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0 text-highlight-foreground" />}<span className="min-w-0">{c.text}</span></li>)}</ul>;
}

/** Step 3 of the campaign builder: every message in one place, with a live preview for a real prospect. */
export function CampaignWrite({ steps, setSteps, brief, setBrief, leads, senderName, onAddStep, testMailbox }: { steps: SequenceStep[]; setSteps: (s: SequenceStep[]) => void; brief: AiBrief; setBrief: (b: AiBrief) => void; leads: Lead[]; senderName: string; onAddStep: () => void; testMailbox?: string | undefined }) {
  const draft = useServerFn(draftCampaignStep);
  const sendTest = useServerFn(sendTestFromMailbox);
  const { user } = useSession();
  const [testing, setTesting] = useState(false);
  const days = stepDays(steps);
  const visible = steps.map((s, i) => ({ s, i })).filter(x => !x.s.conditionOnly);
  const firstText = visible.find(x => stepInfo(x.s).kind)?.i ?? -1;
  const [picked, setPicked] = useState(firstText);
  const index = steps[picked] && stepInfo(steps[picked]).kind ? picked : firstText;
  const step = steps[index];
  const info = step ? stepInfo(step) : null;
  const [leadId, setLeadId] = useState('');
  const lead = leads.find(l => l.id === leadId) ?? leads[0];
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const span = (days.at(-1) ?? 1);
  const setText = (m: string) => setSteps(steps.map((s, i) => (i === index ? { ...s, m } : s)));
  const isEmail = step?.a === 'send_email';
  const [subject = '', ...rest] = (step?.m ?? '').split('\n');
  const body = isEmail ? rest.join('\n') : step?.m ?? '';
  const setBody = (value: string) => setText(isEmail ? `${subject}\n${value}` : value);
  const insert = (token: string) => {
    const el = box.current, text = `{{${token}}}`;
    const at = el ? el.selectionStart : body.length, to = el ? el.selectionEnd : body.length;
    setBody(body.slice(0, at) + text + body.slice(to));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at + text.length, at + text.length); });
  };
  const write = async () => {
    if (!step || !info?.kind) return;
    const before = step.m;
    setBusy(true);
    try {
      const r = await draft({ data: { kind: info.kind, brief, senderName: senderName.split(' ')[0] ?? '', day: days[index] ?? 1, earlier: steps.slice(0, index).filter(s => isWritten(s)).map(s => s.m).slice(-10) } });
      setText(r.text);
      toast.success('Draft written. Read it and edit before you continue.', before.trim() ? { action: { label: 'Undo', onClick: () => setText(before) } } : undefined);
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const test = async () => {
    if (!step || !testMailbox || !user?.email) return;
    setTesting(true);
    try { await sendTest({ data: { id: testMailbox, to: user.email, key: crypto.randomUUID(), subject, body, ...(lead ? { contactId: lead.id } : {}) } }); toast.success(`Test sent to ${user.email}${lead ? `, filled in for ${leadName(lead)}` : ''}`); }
    catch (e) { toast.error((e as Error).message); } finally { setTesting(false); }
  };
  const filled = lead ? personalizeMessage(step?.m ?? '', lead) : step?.m ?? '';
  const [filledSubject = '', ...filledRest] = filled.split('\n');
  const heading = !step ? '' : step.do === 'inmail' ? 'InMail' : step.a === 'send_invitation' ? 'Connection request note' : step.a === 'send_message' ? 'LinkedIn message' : step.a === 'send_email' ? 'Email' : 'WhatsApp template';
  const hint = !step ? '' : step.do === 'inmail' ? `Sent on Day ${days[index]} to prospects you are not connected with, using InMail credits (connected prospects get it as a normal message).` : step.a === 'send_invitation' ? `Sent with the request on Day ${days[index]}. LinkedIn allows up to 300 characters.` : step.a === 'send_message' ? `Sent on Day ${days[index]} to prospects who are connected with you.` : step.a === 'send_email' ? `Sent on Day ${days[index]} from your verified sending address.` : 'First line: the approved template as name|language. Then one line for each value the template needs.';
  const over = !!info?.limit && body.length > info.limit;

  return (
    <div className="mx-auto grid max-w-[1500px] items-start gap-6 md:grid-cols-[220px_minmax(0,1fr)] lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[320px_minmax(0,1fr)_360px]">
      <section aria-label="Sequence" className="min-w-0">
        <h2 className="mb-3 text-sm font-semibold text-muted-foreground">Sequence · {visible.length} {visible.length === 1 ? 'step' : 'steps'} over {span} {span === 1 ? 'day' : 'days'}</h2>
        <ol className="space-y-3">
          {visible.map(({ s, i }) => { const meta = stepInfo(s); const Icon = s.do === 'like_post' ? ThumbsUp : s.do === 'inmail' ? Send : ICON[s.a]; const writable = !!meta.kind; const done = isWritten(s); const label = s.a === 'send_message' && s.condition === 'connected' ? 'Message if connected' : s.a === 'send_email' && s.condition === 'no_reply' ? 'Email if no reply' : meta.title; return (
            <li key={i}><button type="button" disabled={!writable} aria-current={i === index ? 'step' : undefined} onClick={() => setPicked(i)} className={cn('flex w-full items-start gap-3 rounded-xl border bg-card p-4 text-left transition-colors', i === index ? 'border-2 border-primary p-[15px]' : writable ? 'hover:border-primary/50' : 'cursor-default')}>
              <span className={cn('grid size-10 shrink-0 place-items-center rounded-lg', i === index ? 'bg-accent text-primary' : 'bg-muted text-muted-foreground')}><Icon className="size-5" /></span>
              <span className="min-w-0 flex-1"><span className="block text-xs text-muted-foreground">Day {days[i]}</span><span className="block truncate text-[15px] font-semibold">{label}</span><span className={cn('block truncate text-sm', writable && !done ? 'text-highlight-foreground' : 'text-muted-foreground')}>{meta.channel} · {!writable ? 'automatic' : !done ? 'not written yet' : meta.limit ? `${s.m.length} / ${meta.limit} chars` : 'written'}</span></span>
              {(!writable || done) && <Check className="mt-1 size-4 shrink-0 text-success" aria-label="Ready" />}
            </button></li>
          ); })}
        </ol>
        <button type="button" onClick={onAddStep} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed py-4 text-sm font-semibold text-primary hover:bg-accent/50"><Plus className="size-4" />Add step</button>
      </section>

      <section className="surface min-w-0 p-6 sm:p-8">
        {!step || !info ? <div className="py-16 text-center"><p className="font-semibold">Nothing to write yet</p><p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">This campaign has no step with a message. Add a connection request with a note, a message or an email first.</p><Button variant="outline" className="mt-4" onClick={onAddStep}><Plus />Add step</Button></div> : <>
          <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h2 className="text-xl font-semibold">{heading}</h2><p className="mt-1 text-sm text-muted-foreground">{hint}</p></div><div className="flex shrink-0 flex-wrap gap-2">{isEmail && <Button variant="outline" disabled={testing || !testMailbox || !subject.trim() || !body.trim()} title={testMailbox ? `Sends this email to ${user?.email ?? 'you'} from your first chosen mailbox` : 'Choose a mailbox in Sending to send a test'} onClick={test}>{testing ? <Loader2 className="animate-spin" /> : <Send />}Send test</Button>}{info.kind !== 'whatsapp' && <Button variant="secondary" className="border border-primary/20 text-primary" disabled={busy} onClick={write}>{busy ? <Loader2 className="animate-spin" /> : <Sparkles />}Write with AI</Button>}</div></div>
          <div className="mt-5 rounded-xl border bg-card p-4 focus-within:border-primary/50">
            {isEmail && <Input aria-label="Email subject" placeholder="Subject" maxLength={200} className="mb-2 border-0 border-b bg-transparent px-1 text-[15px] font-semibold shadow-none focus-visible:ring-0" value={subject} onChange={e => setText(`${e.target.value.replace(/\n/g, ' ')}\n${body}`)} />}
            <Textarea ref={box} aria-label={heading} rows={isEmail ? 9 : 5} maxLength={4000} className="min-h-28 resize-y border-0 bg-transparent px-1 text-[15px] leading-7 shadow-none focus-visible:ring-0" placeholder={step.a === 'send_whatsapp' ? 'welcome_offer|en\n{{first_name}}' : 'Hi {{first_name}}, …'} value={body} onChange={e => setBody(e.target.value)} />
            <div className="mt-2 flex items-center justify-between gap-3 border-t pt-3">
              <DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" size="sm" className="rounded-full"><Braces />Insert variable</Button></DropdownMenuTrigger><DropdownMenuContent align="start">{TOKENS.map(([token, label]) => <DropdownMenuItem key={token} onSelect={() => insert(token)}>{label}<span className="ml-auto pl-4 text-xs text-muted-foreground">{`{{${token}}}`}</span></DropdownMenuItem>)}<DropdownMenuItem onSelect={() => { const el = box.current, text = '{{RANDOM | Hi | Hello | Hey}}'; const at = el ? el.selectionStart : body.length; setBody(body.slice(0, at) + text + body.slice(el ? el.selectionEnd : body.length)); }}>Spintax (vary wording)<span className="ml-auto pl-4 text-xs text-muted-foreground">{'{{RANDOM | a | b}}'}</span></DropdownMenuItem></DropdownMenuContent></DropdownMenu>
              {info.limit && <span className={cn('text-sm font-semibold tabular-nums', over ? 'text-destructive' : 'text-success')}>{body.length} / {info.limit}</span>}
            </div>
          </div>
          <div className="mt-5 rounded-xl bg-accent/60 p-5">
            <h3 className="flex items-center gap-2 font-semibold"><Sparkles className="size-4 text-primary" />AI brief for this campaign</h3>
            <div className="mt-3 grid gap-3 lg:grid-cols-3">
              {([['offer', 'Offer', 'Websites & SEO for startups', 600], ['tone', 'Tone', 'Friendly, short', 200], ['goal', 'Goal', 'Book a 15-min call', 200]] as const).map(([key, label, example, max]) => <label key={key} className="block rounded-lg border bg-card px-3 py-2"><span className="block text-xs text-muted-foreground">{label}</span><input className="w-full min-w-0 bg-transparent text-[15px] font-medium outline-hidden placeholder:font-normal placeholder:text-muted-foreground/70" placeholder={example} maxLength={max} value={brief[key]} onChange={e => setBrief({ ...brief, [key]: e.target.value })} /></label>)}
            </div>
            <p className="mt-3 text-sm text-muted-foreground">“Write with AI” drafts this step from the brief, and each prospect’s name and company are filled in when it is sent. Nothing is sent until you launch. For a different message per prospect, researched from their company, use <Link to="/ai-outreach" className="font-semibold text-primary hover:underline">Write messages with AI</Link>.</p>
          </div>
        </>}
      </section>

      <aside aria-label="Preview" className="min-w-0 space-y-5 md:col-span-2 xl:col-span-1">
        <div className="flex items-center justify-between gap-3"><h2 className="text-sm font-semibold text-muted-foreground">Preview</h2>{leads.length > 0 && <Select value={lead?.id ?? ''} onValueChange={setLeadId}><SelectTrigger aria-label="Preview for prospect" className="h-9 w-auto max-w-56 gap-2 bg-card"><SelectValue /></SelectTrigger><SelectContent align="end">{leads.slice(0, 200).map(l => <SelectItem key={l.id} value={l.id}>{leadName(l)}</SelectItem>)}</SelectContent></Select>}</div>
        <div className="surface p-5">
          {!step ? <p className="text-sm text-muted-foreground">Choose a step to see how it reads.</p> : <>
            <div className="flex items-center gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-sm font-bold text-primary-foreground">{initials(senderName || 'You')}</span><div className="min-w-0 flex-1"><p className="truncate font-semibold">{senderName || 'You'}</p><p className="truncate text-sm text-muted-foreground">{step.a === 'send_invitation' ? 'wants to connect' : step.a === 'send_email' ? `to ${String(lead?.['email'] || 'the prospect')}` : `to ${lead ? leadName(lead) : 'the prospect'}`}</p></div>{info?.channel === 'LinkedIn' ? <Linkedin className="size-5 shrink-0 text-primary" aria-label="LinkedIn" /> : info?.channel === 'Email' ? <Mail className="size-5 shrink-0 text-primary" aria-label="Email" /> : <MessageCircle className="size-5 shrink-0 text-primary" aria-label="WhatsApp" />}</div>
            {isEmail && filledSubject.trim() && <p className="mt-4 font-semibold">{filledSubject}</p>}
            <p className="mt-3 whitespace-pre-wrap break-words text-[15px] leading-7">{(isEmail ? filledRest.join('\n') : filled).trim() || <span className="text-muted-foreground">Nothing written yet.</span>}</p>
            {!lead && <p className="mt-3 text-xs text-muted-foreground">Choose a list in Audience to preview with a real prospect.</p>}
          </>}
        </div>
        <div className="surface p-5"><h3 className="mb-3 font-semibold">Before you send</h3><ChecksList checks={builderChecks(steps, leads)} /></div>
      </aside>
    </div>
  );
}
