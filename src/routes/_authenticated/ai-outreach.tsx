import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useQuery, useQueryClient, queryOptions } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, Check, ChevronRight, Globe, Linkedin, Loader2, Mail, MessageCircle, Rocket, Search, ShieldCheck, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { ContactImportDialog } from '@/components/crm/ContactImportDialog';
import { ListPagination } from '@/components/crm/ListPagination';
import { PageHeader } from '@/components/crm/PageHeader';
import { LeadResearchWorkspace, continueResearch } from '@/components/outreach/LeadResearchWorkspace';
import { usePagination } from '@/hooks/usePagination';
import { createPersonalizedCampaign } from '@/lib/personalized-outreach.functions';
import { startLeadResearch, learnResearchOffering, saveResearchOffering, approvedResearchDrafts } from '@/lib/lead-research.functions';
import { researchSourceSchema, type ResearchSource } from '@/lib/lead-research';
import { emptyOffering, offeringProfileSchema, outreachBriefSchema, type OfferingProfile } from '@/lib/personalized-outreach';
import { launchedCampaign, stageLabel, type AiStage } from '@/lib/ai-campaigns';
import { cn } from '@/lib/utils';
import { z } from 'zod';

/**
 * AI campaigns, kept apart from manual ones (Campaigns → AI campaigns):
 * - no `job`: "New AI campaign" — 1 Who to reach, 2 Your offer, 3 Review and start. Starting queues research; nothing sends.
 * - `job`: that AI campaign — research progress, per-lead review and approval, then Launch, which turns the approved
 *   messages into a normal campaign through the existing hand-off (recipient and copy approval are rechecked there).
 */
const dataOptions = queryOptions({ queryKey: ['ai-campaign-setup'], queryFn: async () => {
  const contacts = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('contacts').select('id,first_name,last_name,email,linkedin_url,job_title,do_not_contact,exclusion_reason,email_opt_in,companies(name)').order('id').range(from, from + 999);
    if (error) throw error;
    contacts.push(...data);
    if (data.length < 1000) break;
  }
  const [lists, settings, projects] = await Promise.all([
    supabase.from('contact_lists').select('id,name,contact_ids').order('name'),
    supabase.from('outreach_settings').select('offer,tone,ai_paused_reason,offering_profile,offering_sources').maybeSingle(),
    supabase.from('client_projects').select('id,name,profile,status,offering_sources').not('status', 'in', '(archived,failed)').order('name'),
  ]);
  for (const result of [lists, settings, projects]) if (result.error) throw result.error;
  return { contacts, lists: lists.data ?? [], settings: settings.data, projects: projects.data ?? [] };
} });

export const Route = createFileRoute('/_authenticated/ai-outreach')({
  validateSearch: (s: Record<string, unknown>): { job?: string } => (typeof s['job'] === 'string' && /^[0-9a-f-]{36}$/i.test(s['job']) ? { job: s['job'] } : {}),
  head: () => ({ meta: [
    { title: 'AI campaign — RevoLogic' },
    { name: 'description', content: 'Upload leads, answer a few questions, and review messages AI researched and wrote for each lead.' },
  ] }),
  component: AiCampaign,
});

function AiCampaign() {
  const { job } = Route.useSearch();
  return job ? <AiCampaignPage key={job} jobId={job} /> : <NewAiCampaign />;
}

type Channel = 'linkedin' | 'email';
type CampaignSetup = Awaited<ReturnType<NonNullable<typeof dataOptions.queryFn>>>;
type Contact = CampaignSetup['contacts'][number];
const STEPS = ['Who to reach', 'Your offer', 'Review and start'] as const;
const GOALS = ['A reply to start a conversation', 'A short introductory call', 'A product demo'];

const unreachable = (c: Contact, channel: Channel) =>
  c.do_not_contact || c.exclusion_reason ? 'Do not contact' : channel === 'email' ? (!c.email ? 'No email address' : !c.email_opt_in ? 'Email not allowed' : '') : !c.linkedin_url ? 'No LinkedIn profile' : '';

function Stepper({ step }: { step: number }) {
  return (
    <ol className="flex flex-wrap items-center gap-2 text-sm" aria-label="Steps">
      {STEPS.map((label, i) => (
        <li key={label} className="flex items-center gap-2" aria-current={i === step ? 'step' : undefined}>
          {i > 0 && <ChevronRight className="size-4 text-muted-foreground" />}
          <span className={cn('grid size-6 place-items-center rounded-full text-xs font-semibold', i < step ? 'bg-success text-success-foreground' : i === step ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground')}>{i < step ? <Check className="size-3.5" /> : i + 1}</span>
          <span className={cn(i === step ? 'font-semibold' : 'text-muted-foreground')}>{label}</span>
        </li>
      ))}
    </ol>
  );
}

function Question({ n, label, hint, htmlFor, children }: { n: number; label: string; hint?: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={htmlFor} className="flex gap-2 text-[15px]"><span className="text-muted-foreground">{n}.</span>{label}</Label>
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      {children}
    </div>
  );
}

function NewAiCampaign() {
  const { data, isPending, error } = useQuery(dataOptions);
  if (error) return <p role="alert" className="text-destructive">{(error as Error).message}</p>;
  if (isPending || !data) return <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading your leads…</p>;
  return <Wizard data={data} />;
}

function Wizard({ data }: { data: CampaignSetup }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const learn = useServerFn(learnResearchOffering);
  const saveOffering = useServerFn(saveResearchOffering);
  const start = useServerFn(startLeadResearch);
  const initialProfile = offeringProfileSchema.safeParse(data.settings?.offering_profile);
  const initialSources = z.array(researchSourceSchema).safeParse(data.settings?.offering_sources);

  const [step, setStep] = useState(0);
  const top = useRef<HTMLDivElement>(null);
  // Each step opens at its top, not where the last one was scrolled to.
  useEffect(() => { top.current?.scrollIntoView({ block: 'start' }); }, [step]);
  const [channel, setChannel] = useState<Channel>('linkedin');
  const [listId, setListId] = useState('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [projectId, setProjectId] = useState('');
  const [offering, setOffering] = useState<OfferingProfile>({ ...emptyOffering, ...(initialProfile.success ? initialProfile.data : {}) });
  const [sources, setSources] = useState<ResearchSource[]>(initialSources.success ? initialSources.data : []);
  const [learning, setLearning] = useState(false);
  const [offer, setOffer] = useState(data.settings?.offer ?? '');
  const [audience, setAudience] = useState('');
  const [goal, setGoal] = useState(GOALS[0]!);
  const [tone, setTone] = useState(data.settings?.tone || 'Friendly, plain and short');
  const [language, setLanguage] = useState('English');
  const [followups, setFollowups] = useState(2);
  const [delayDays, setDelayDays] = useState(3);
  const [name, setName] = useState('');
  const [starting, setStarting] = useState(false);

  const list = data.lists.find(l => l.id === listId);
  const leads = useMemo(() => data.contacts.filter(c => (listId === 'all' || list?.contact_ids.includes(c.id)) && `${c.first_name ?? ''} ${c.last_name ?? ''} ${c.email ?? ''} ${c.job_title ?? ''} ${c.companies?.name ?? ''}`.toLowerCase().includes(query.toLowerCase())), [data.contacts, listId, list, query]);
  const pages = usePagination(leads, `${query}:${listId}:${channel}`);
  const reachable = leads.filter(c => !unreachable(c, channel));
  const chosen = data.contacts.filter(c => selected.includes(c.id) && !unreachable(c, channel));
  const website = offering.website.trim();
  const host = (() => { try { return new URL(/^https?:\/\//.test(website) ? website : `https://${website}`).hostname; } catch { return ''; } })();
  const websiteRead = !!host && sources.some(s => { try { return new URL(s.url).hostname === host; } catch { return false; } });
  const offerReady = websiteRead && offer.trim().length > 0 && goal.trim().length > 0 && tone.trim().length > 0 && language.trim().length > 0;
  const setField = (patch: Partial<OfferingProfile>) => { if (patch.website !== undefined && patch.website !== offering.website) setSources([]); setOffering(o => ({ ...o, ...patch })); };

  const pickProject = (v: string) => {
    const p = data.projects.find(x => x.id === v);
    const prof = offeringProfileSchema.safeParse(v === 'workspace' ? data.settings?.offering_profile : p?.profile);
    const src = z.array(researchSourceSchema).safeParse(v === 'workspace' ? data.settings?.offering_sources : p?.offering_sources);
    setProjectId(v === 'workspace' ? '' : v); setOffering({ ...emptyOffering, ...(prof.success ? prof.data : {}) }); setSources(src.success ? src.data : []);
  };
  const readWebsite = async () => {
    if (!website) { toast.error('Enter your website first'); return; }
    setLearning(true);
    try {
      const proposal = await learn({ data: { website } });
      setOffering(proposal.profile); setSources(proposal.sources);
      if (!offer.trim()) setOffer(proposal.profile.offering);
      if (!audience.trim() && proposal.profile.targetMarket) setAudience(proposal.profile.targetMarket);
      toast.success(`Read ${proposal.sources.length} ${proposal.sources.length === 1 ? 'page' : 'pages'} — check the answers below`);
    } catch (e) { toast.error((e as Error).message); }
    finally { setLearning(false); }
  };
  const begin = async () => {
    const profile = offeringProfileSchema.safeParse(offering);
    const brief = outreachBriefSchema.safeParse({ offer, offering: profile.success ? profile.data : undefined, audience, goal, tone, language, channel, followups, delayDays });
    if (!profile.success || !brief.success) { setStep(1); toast.error('Check the answers about your offer'); return; }
    if (!chosen.length) { setStep(0); toast.error('Choose at least one lead'); return; }
    setStarting(true);
    try {
      await saveOffering({ data: { profile: profile.data, sources: sources.slice(0, 3), ...(projectId ? { projectId } : {}) } });
      const title = name.trim() || `AI ${channel === 'linkedin' ? 'LinkedIn' : 'email'} campaign · ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`;
      const job = await start({ data: { name: title.slice(0, 100), brief: brief.data, contactIds: chosen.slice(0, 2000).map(c => c.id), requestKey: crypto.randomUUID(), ...(projectId ? { projectId } : {}) } });
      await qc.invalidateQueries({ queryKey: ['ai-campaign-drafts'] });
      toast.success('AI research started. Nothing is sent until you launch.');
      void continueResearch(job.id).catch(() => { /* the scheduled job carries on */ }).finally(() => qc.invalidateQueries({ queryKey: ['lead-research-items'] }));
      navigate({ to: '/ai-outreach', search: { job: job.id } });
    } catch (e) { toast.error((e as Error).message); }
    finally { setStarting(false); }
  };

  return (
    <div ref={top} className="scroll-mt-24 space-y-6">
      <Link to="/campaigns" search={{ kind: 'ai' }} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />AI campaigns</Link>
      <PageHeader title="New AI campaign" subtitle="Upload leads and answer a few questions. AI researches each lead and writes their messages; you approve them before anything sends." tabs={<Stepper step={step} />} />
      {data.settings?.ai_paused_reason && <div role="alert" className="rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">{data.settings.ai_paused_reason} <Link to="/settings" className="font-semibold underline">Settings</Link></div>}

      {step === 0 && <section className="space-y-6">
        <div className="space-y-3">
          <h2 className="font-semibold">Where will you reach them?</h2>
          <div role="radiogroup" aria-label="Channel" className="grid gap-3 sm:grid-cols-3">
            {([['linkedin', Linkedin, 'LinkedIn', 'A connection request, then messages once they accept.'], ['email', Mail, 'Email', 'Cold emails and follow-ups from your own mailboxes.']] as const).map(([k, Icon, title, text]) => (
              <button key={k} type="button" role="radio" aria-checked={channel === k} onClick={() => setChannel(k)} className={cn('rounded-xl border p-4 text-left transition', channel === k ? 'border-primary ring-2 ring-primary' : 'hover:border-primary/40')}>
                <Icon className="size-5 text-primary" /><p className="mt-2 font-semibold">{title}</p><p className="mt-1 text-sm text-muted-foreground">{text}</p>
              </button>
            ))}
            <div aria-disabled="true" className="rounded-xl border border-dashed p-4 text-left opacity-70">
              <MessageCircle className="size-5 text-muted-foreground" /><p className="mt-2 font-semibold">WhatsApp <span className="ml-1 rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">Later</span></p><p className="mt-1 text-sm text-muted-foreground">First messages must be approved templates, so AI can't write them freely yet.</p>
            </div>
          </div>
        </div>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Which leads?</h2><ContactImportDialog label="Upload leads" onImported={ids => { setListId('all'); setQuery(''); qc.invalidateQueries({ queryKey: dataOptions.queryKey }).then(() => setSelected(s => [...new Set([...s, ...ids])].slice(0, 2000))); }} /></div>
          <div className="flex flex-wrap gap-2">
            <Select value={listId} onValueChange={setListId}><SelectTrigger className="w-56" aria-label="List"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All prospects</SelectItem>{data.lists.map(l => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent></Select>
            <div className="relative min-w-48 flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" placeholder="Search name, role or company" aria-label="Search leads" value={query} onChange={e => setQuery(e.target.value)} /></div>
            <Button variant="outline" disabled={!reachable.length} onClick={() => setSelected(s => [...new Set([...s, ...reachable.map(c => c.id)])].slice(0, 2000))}>Select all reachable ({reachable.length})</Button>
            {selected.length > 0 && <Button variant="ghost" onClick={() => setSelected([])}>Clear</Button>}
          </div>
          <div className="surface divide-y">
            {pages.pageRows.map(c => { const why = unreachable(c, channel); return (
              <label key={c.id} className={cn('flex items-center gap-3 px-4 py-3', why && 'opacity-60')}>
                <Checkbox disabled={!!why} checked={!why && selected.includes(c.id)} onCheckedChange={v => setSelected(ids => v ? [...ids, c.id].slice(0, 2000) : ids.filter(id => id !== c.id))} aria-label={`Select ${c.first_name ?? ''} ${c.last_name ?? ''}`} />
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{[c.first_name, c.last_name].filter(Boolean).join(' ') || c.email || 'Unnamed lead'}</span><span className="block truncate text-sm text-muted-foreground">{[c.job_title, c.companies?.name].filter(Boolean).join(' · ') || 'No role or company'}</span></span>
                {why && <span className="shrink-0 text-xs text-muted-foreground">{why}</span>}
              </label>
            ); })}
            {!leads.length && <p className="px-4 py-10 text-center text-sm text-muted-foreground">{query ? 'No leads match.' : 'No leads here yet. Upload a CSV to start.'}</p>}
          </div>
          <ListPagination {...pages} />
        </div>
        <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 border-t bg-background py-4">
          <p className="text-sm"><b>{chosen.length}</b> {chosen.length === 1 ? 'lead' : 'leads'} selected{selected.length >= 2000 && ' (2,000 is the most per campaign)'}</p>
          <Button disabled={!chosen.length} onClick={() => setStep(1)}>Continue<ChevronRight className="size-4" /></Button>
        </div>
      </section>}

      {step === 1 && <section className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-7">
          {data.projects.length > 0 && <div className="space-y-2"><Label>Selling for</Label><Select value={projectId || 'workspace'} onValueChange={pickProject}><SelectTrigger className="w-72" aria-label="Selling for"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="workspace">Your company</SelectItem>{data.projects.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent></Select></div>}
          <div className="surface space-y-3 p-5">
            <Label htmlFor="ai-website" className="text-[15px]">Your website</Label>
            <p className="text-sm text-muted-foreground">AI reads it first and fills in the answers below for you to check.</p>
            <div className="flex flex-wrap gap-2"><Input id="ai-website" className="min-w-56 flex-1" placeholder="https://yourcompany.com" maxLength={500} value={offering.website} onChange={e => setField({ website: e.target.value })} /><Button variant={websiteRead ? 'outline' : 'default'} disabled={learning || !website} onClick={readWebsite}>{learning ? <Loader2 className="size-4 animate-spin" /> : <Globe className="size-4" />}{learning ? 'Reading…' : websiteRead ? 'Read again' : 'Read my website'}</Button></div>
            {websiteRead ? <p className="flex items-center gap-1.5 text-sm text-success"><Check className="size-4" />Read {sources.length} {sources.length === 1 ? 'page' : 'pages'} from {host}</p> : <p className="text-sm text-muted-foreground">AI needs to read your website before it can research leads.</p>}
          </div>
          <Question n={1} htmlFor="ai-offer" label="Which service are you selling in this campaign?" hint="One service per campaign works best."><Textarea id="ai-offer" rows={3} maxLength={5000} value={offer} onChange={e => setOffer(e.target.value)} placeholder="SEO and AI-search visibility for B2B SaaS websites" /></Question>
          <Question n={2} htmlFor="ai-audience" label="Who is it for, and who should be skipped?"><Textarea id="ai-audience" rows={3} maxLength={2000} value={audience} onChange={e => setAudience(e.target.value)} placeholder="Founders and marketing heads at 10–200 person SaaS companies. Skip agencies and competitors." /></Question>
          <Question n={3} htmlFor="ai-proof" label="What proof can the messages mention?" hint="Clients, results, case studies — facts only. Leave empty if none."><Textarea id="ai-proof" rows={3} maxLength={2000} value={offering.proofPoints} onChange={e => setField({ proofPoints: e.target.value })} /></Question>
          <Question n={4} htmlFor="ai-goal" label="What do you want from them?">
            <div className="flex flex-wrap gap-2">{GOALS.map(g => <Button key={g} type="button" size="sm" variant={goal === g ? 'default' : 'outline'} onClick={() => setGoal(g)}>{g}</Button>)}</div>
            <Input id="ai-goal" maxLength={1000} value={goal} onChange={e => setGoal(e.target.value)} />
          </Question>
          <div className="grid gap-6 sm:grid-cols-2">
            <Question n={5} htmlFor="ai-tone" label="Tone"><Input id="ai-tone" maxLength={200} value={tone} onChange={e => setTone(e.target.value)} /></Question>
            <Question n={6} htmlFor="ai-language" label="Language"><Input id="ai-language" maxLength={100} value={language} onChange={e => setLanguage(e.target.value)} /></Question>
          </div>
          <Question n={7} label="How many follow-ups?">
            <div className="flex flex-wrap items-center gap-2">
              <Select value={String(followups)} onValueChange={v => setFollowups(Number(v))}><SelectTrigger className="w-40" aria-label="Follow-ups"><SelectValue /></SelectTrigger><SelectContent>{[0, 1, 2, 3].map(n => <SelectItem key={n} value={String(n)}>{n === 0 ? 'None' : `${n} follow-up${n > 1 ? 's' : ''}`}</SelectItem>)}</SelectContent></Select>
              {followups > 0 && <><span className="text-sm text-muted-foreground">every</span><Input type="number" min={1} max={30} className="w-20" aria-label="Days between messages" value={delayDays} onChange={e => setDelayDays(Math.min(30, Math.max(1, Number(e.target.value) || 1)))} /><span className="text-sm text-muted-foreground">days</span></>}
            </div>
          </Question>
          <details className="surface p-5">
            <summary className="cursor-pointer font-semibold">Business details AI read from your website</summary>
            <p className="mt-1 text-sm text-muted-foreground">AI compares these with each lead's own business before writing. Correct anything that's wrong.</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {([['company', 'Company name'], ['industry', 'Your industry'], ['location', 'Location'], ['companySize', 'Company size'], ['targetMarket', 'Who you serve'], ['pricing', 'Pricing or engagement model']] as const).map(([k, label]) => <div key={k} className="space-y-1.5"><Label htmlFor={`ai-${k}`}>{label}</Label><Input id={`ai-${k}`} maxLength={1000} value={offering[k]} onChange={e => setField({ [k]: e.target.value } as Partial<OfferingProfile>)} /></div>)}
              {([['offering', 'What you sell'], ['valueProps', 'Results clients get'], ['differentiators', 'Why choose you']] as const).map(([k, label]) => <div key={k} className="space-y-1.5 sm:col-span-2"><Label htmlFor={`ai-${k}`}>{label}</Label><Textarea id={`ai-${k}`} rows={2} maxLength={3000} value={offering[k]} onChange={e => setField({ [k]: e.target.value } as Partial<OfferingProfile>)} /></div>)}
            </div>
          </details>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <Button variant="ghost" onClick={() => setStep(0)}><ArrowLeft className="size-4" />Back</Button>
            <div className="flex items-center gap-3">{!offerReady && <span className="text-sm text-muted-foreground">{websiteRead ? 'Answer questions 1 and 4 to continue' : 'Read your website to continue'}</span>}<Button disabled={!offerReady} onClick={() => setStep(2)}>Continue<ChevronRight className="size-4" /></Button></div>
          </div>
        </div>
        <aside className="h-fit rounded-xl bg-accent p-5 text-sm text-secondary-foreground">
          <p className="font-semibold text-foreground">How AI writes each message</p>
          <ol className="mt-3 list-decimal space-y-2 pl-4">
            <li>One fact about the lead, quoted from their website or public pages.</li>
            <li>One of your services that fits it.</li>
            <li>Your proof, only if you gave some.</li>
            <li>One easy question as the ask.</li>
          </ol>
          <p className="mt-3">It never invents pain points, numbers, funding or familiarity.</p>
        </aside>
      </section>}

      {step === 2 && <section className="max-w-3xl space-y-7">
        <div className="space-y-2"><Label htmlFor="ai-name" className="text-[15px]">Campaign name</Label><Input id="ai-name" maxLength={100} value={name} onChange={e => setName(e.target.value)} placeholder={`AI ${channel === 'linkedin' ? 'LinkedIn' : 'email'} campaign · ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`} /></div>
        <div className="space-y-3">
          <h2 className="text-[15px] font-semibold">Before anything sends</h2>
          <div role="radiogroup" aria-label="Approval" className="space-y-2">
            <div role="radio" aria-checked="true" className="flex gap-3 rounded-xl border border-primary p-4 ring-2 ring-primary"><ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" /><div><p className="font-semibold">Review every message</p><p className="text-sm text-muted-foreground">You check each lead's research and messages, approve them, then launch.</p></div></div>
            <div role="radio" aria-checked="false" aria-disabled="true" className="flex gap-3 rounded-xl border border-dashed p-4 opacity-70"><Sparkles className="mt-0.5 size-5 shrink-0 text-muted-foreground" /><div><p className="font-semibold">Auto-send messages that pass the quality check <span className="ml-1 rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">Later</span></p><p className="text-sm text-muted-foreground">Comes with the AI quality check. Until then, every message is reviewed.</p></div></div>
          </div>
        </div>
        <dl className="surface grid gap-x-6 gap-y-3 p-5 text-sm sm:grid-cols-[160px_minmax(0,1fr)]">
          <dt className="text-muted-foreground">Channel</dt><dd className="font-medium">{channel === 'linkedin' ? 'LinkedIn' : 'Email'}</dd>
          <dt className="text-muted-foreground">Leads</dt><dd className="font-medium">{chosen.length}</dd>
          <dt className="text-muted-foreground">Selling</dt><dd className="line-clamp-2 font-medium">{offer}</dd>
          <dt className="text-muted-foreground">Asking for</dt><dd className="font-medium">{goal}</dd>
          <dt className="text-muted-foreground">Messages per lead</dt><dd className="font-medium">{followups + 1}{followups > 0 ? `, ${delayDays} days apart` : ''}</dd>
        </dl>
        <div className="space-y-2 text-sm">
          <p className="font-semibold">What happens next</p>
          <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
            <li>AI reads each lead's company website and public pages in the background. You can leave this page.</li>
            <li>It scores how well each lead fits, from 0 to 5, and sets aside weak fits and competitors.</li>
            <li>It writes the messages. You review, edit and approve them, then launch.</li>
          </ol>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <Button variant="ghost" onClick={() => setStep(1)}><ArrowLeft className="size-4" />Back</Button>
          <Button disabled={starting || !!data.settings?.ai_paused_reason} onClick={begin}>{starting ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}Start AI research</Button>
        </div>
      </section>}
    </div>
  );
}

function AiCampaignPage({ jobId }: { jobId: string }) {
  const qc = useQueryClient();
  const getDrafts = useServerFn(approvedResearchDrafts);
  const create = useServerFn(createPersonalizedCampaign);
  const [confirming, setConfirming] = useState(false);
  const [launching, setLaunching] = useState(false);
  const job = useQuery({ queryKey: ['ai-campaign', jobId], queryFn: async () => { const r = await supabase.from('lead_research_jobs').select('*').eq('id', jobId).maybeSingle(); if (r.error) throw r.error; return r.data; } });
  const items = useQuery({ queryKey: ['ai-campaign-items', jobId], refetchInterval: 10000, queryFn: async () => { const r = await supabase.from('lead_research_items').select('state,approved').eq('job_id', jobId).limit(2000); if (r.error) throw r.error; return r.data; } });
  const launched = useQuery({ queryKey: ['ai-campaign-launched', jobId], queryFn: () => launchedCampaign(jobId) });
  const brief = outreachBriefSchema.safeParse(job.data?.brief);
  const channel: Channel = brief.success && brief.data.channel === 'linkedin' ? 'linkedin' : 'email';
  const all = items.data ?? [];
  const done = all.filter(i => ['review', 'blocked', 'failed'].includes(i.state)).length;
  const approved = all.filter(i => i.approved && i.state === 'review').length;
  const stage: AiStage = job.data?.state === 'paused' ? 'paused' : job.data?.state === 'failed' || job.data?.state === 'cancelled' ? 'stopped' : done < all.length ? 'researching' : 'review';

  const launch = async () => {
    if (!job.data || !brief.success) return;
    setLaunching(true);
    try {
      const result = await getDrafts({ data: { jobId, channel } });
      if (!result.drafts.length) throw new Error('Approve at least one lead first');
      await create({ data: { name: job.data.name, brief: result.brief, drafts: result.drafts, jobId, ...(result.projectId ? { projectId: result.projectId } : {}) } });
      await Promise.all([qc.invalidateQueries({ queryKey: ['ai-campaign-launched', jobId] }), qc.invalidateQueries({ queryKey: ['ai-campaign-drafts'] }), qc.invalidateQueries({ queryKey: ['email-sequences'] }), qc.invalidateQueries()]);
      toast.success('Campaign created. Choose the sending account and start it.');
    } catch (e) { toast.error((e as Error).message); }
    finally { setLaunching(false); setConfirming(false); }
  };

  if (job.isPending) return <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading AI campaign…</p>;
  if (job.error || !job.data) return <div className="space-y-3"><p className="font-semibold">This AI campaign isn't available.</p><Link to="/campaigns" search={{ kind: 'ai' }} className="text-primary underline">Back to AI campaigns</Link></div>;
  const Icon = channel === 'linkedin' ? Linkedin : Mail;
  return (
    <div className="space-y-6">
      <Link to="/campaigns" search={{ kind: 'ai' }} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />AI campaigns</Link>
      <PageHeader title={job.data.name} subtitle={<span className="inline-flex items-center gap-1.5"><Icon className="size-4" />{channel === 'linkedin' ? 'LinkedIn' : 'Email'} · {all.length} leads · {launched.data ? 'Launched' : stageLabel[stage]}</span>}>
        {launched.data
          ? <Button asChild><Link to="/campaigns" search={{ kind: 'ai' }}>Open in Campaigns<ChevronRight className="size-4" /></Link></Button>
          : <Button disabled={!approved || launching} onClick={() => setConfirming(true)}><Rocket className="size-4" />{approved ? `Launch with ${approved} approved` : 'Launch campaign'}</Button>}
      </PageHeader>

      <ol className="grid gap-3 sm:grid-cols-3" aria-label="Progress">
        {[
          { title: 'Research', text: `${done} of ${all.length} leads researched${done < all.length && stage === 'researching' ? ` · about ${Math.max(1, all.length - done)} min left, carries on if you leave` : ''}`, state: done === all.length && all.length > 0 ? 'done' : 'now' },
          { title: 'Review', text: `${approved} approved · ${all.filter(i => i.state === 'review' && !i.approved).length} waiting · ${all.filter(i => i.state === 'blocked').length} set aside`, state: approved > 0 && done === all.length ? 'done' : done > 0 ? 'now' : 'next' },
          { title: 'Launch', text: launched.data ? 'Created as a campaign' : 'Turns approved messages into a campaign', state: launched.data ? 'done' : 'next' },
        ].map((s, i) => (
          <li key={s.title} className={cn('rounded-xl border p-4', s.state === 'now' && 'border-primary')}>
            <p className="flex items-center gap-2 font-semibold"><span className={cn('grid size-6 place-items-center rounded-full text-xs', s.state === 'done' ? 'bg-success text-success-foreground' : s.state === 'now' ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground')}>{s.state === 'done' ? <Check className="size-3.5" /> : i + 1}</span>{s.title}</p>
            <p className="mt-1 text-sm text-muted-foreground">{s.text}</p>
          </li>
        ))}
      </ol>

      {launched.data && <div role="status" className="flex flex-wrap items-center gap-3 rounded-lg bg-success-soft px-4 py-3 text-sm"><Check className="size-4 text-success" /><span className="flex-1">Launched as a {launched.data.channel === 'linkedin' ? 'LinkedIn campaign draft' : 'paused email sequence'}. Next, choose the sending account and start it. Changes made on this page no longer affect it.</span><Link to="/campaigns" search={{ kind: 'ai' }} className="font-semibold text-primary hover:underline">Open in Campaigns →</Link></div>}
      {!launched.data && done > 0 && !approved && <p className="rounded-lg bg-accent px-4 py-3 text-sm">Open each lead below, check the research and messages, edit anything, then press <b>Approve research &amp; copy</b>. Only approved leads are launched.</p>}

      <LeadResearchWorkspace jobId={jobId} fixed={{ channel }} />

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Launch with {approved} approved {approved === 1 ? 'lead' : 'leads'}?</AlertDialogTitle>
            <AlertDialogDescription>Leads you haven't approved are left out. The campaign is created {channel === 'linkedin' ? 'as a draft' : 'paused'}, so nothing sends until you choose the sending account and start it.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction disabled={launching} onClick={e => { e.preventDefault(); void launch(); }}>{launching ? 'Launching…' : 'Launch campaign'}</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
