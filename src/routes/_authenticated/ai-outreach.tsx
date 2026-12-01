import { createFileRoute, Link } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useSuspenseQuery, useQueryClient, queryOptions } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Check, ChevronRight, Download, FileText, Globe, Linkedin, Loader2, Mail, Pause, Save, Search, ShieldCheck, Sparkles, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { ContactImportDialog } from '@/components/crm/ContactImportDialog';
import { ListPagination } from '@/components/crm/ListPagination';
import { LeadResearchWorkspace, continueResearch } from '@/components/outreach/LeadResearchWorkspace';
import { usePagination } from '@/hooks/usePagination';
import { generateLeadOutreach, createPersonalizedCampaign, saveOfferingProfile, learnOffering } from '@/lib/personalized-outreach.functions';
import { startLeadResearch, learnResearchOffering, saveResearchOffering } from '@/lib/lead-research.functions';
import { researchSourceSchema, type ResearchSource } from '@/lib/lead-research';
import { saveProjectOfferingProfile } from '@/lib/projects.functions';
import { emptyOffering, offeringProfileSchema, outreachBriefSchema, outreachDraftSchema, type OfferingProfile, type OutreachBrief, type OutreachDraft } from '@/lib/personalized-outreach';
import { download, toCsv } from '@/lib/csv';
import { z } from 'zod';

const dataOptions = queryOptions({ queryKey: ['ai-outreach-data'], queryFn: async () => {
  const contacts = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('contacts').select('id,first_name,last_name,email,linkedin_url,job_title,headline,do_not_contact,exclusion_reason,email_opt_in,custom_fields,companies(name)').order('id').range(from, from + 999);
    if (error) throw error;
    contacts.push(...data);
    if (data.length < 1000) break;
  }
  const [lists, saved, settings, projects] = await Promise.all([
    supabase.from('contact_lists').select('id,name,contact_ids').order('name'),
    supabase.from('saved_configurations').select('*').eq('entity', 'ai_outreach').eq('kind', 'view').order('created_at', { ascending: false }),
    supabase.from('outreach_settings').select('offer,tone,ai_paused_reason,offering_profile,offering_sources').maybeSingle(),
    supabase.from('client_projects').select('id,name,profile,status,offering_sources').not('status', 'in', '(archived,failed)').order('name'),
  ]);
  for (const result of [lists, saved, settings, projects]) if (result.error) throw result.error;
  return { contacts, lists: lists.data ?? [], saved: saved.data ?? [], settings: settings.data, projects: projects.data ?? [] };
} });

export const Route = createFileRoute('/_authenticated/ai-outreach')({
  head: () => ({ meta: [
    { title: 'AI outreach — RevoLogic' },
    { name: 'description', content: 'Research uploaded leads, assess buyer fit and review source-backed email, LinkedIn and WhatsApp pitches with RevoLogic.' },
    { property: 'og:title', content: 'AI outreach — RevoLogic' },
    { property: 'og:description', content: 'Research uploaded leads and turn verified facts into personalized pitches and follow-ups.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' },
  ] }),
  loader: ({ context }) => context.queryClient.ensureQueryData(dataOptions),
  component: AiOutreach,
});

const savedSchema = z.object({ brief: outreachBriefSchema, selected: z.array(z.string()), drafts: z.array(outreachDraftSchema), projectId: z.string().optional() });
function AiOutreach() {
  const { data } = useSuspenseQuery(dataOptions);
  const qc = useQueryClient();
  const generate = useServerFn(generateLeadOutreach);
  const createCampaign = useServerFn(createPersonalizedCampaign);
  const saveOffering = useServerFn(saveOfferingProfile);
  const saveProjectOffering = useServerFn(saveProjectOfferingProfile);
  const learn = useServerFn(learnOffering);
  const startResearch = useServerFn(startLeadResearch);
  const deepLearn = useServerFn(learnResearchOffering);
  const saveResearchProfile = useServerFn(saveResearchOffering);
  const savedOffering = offeringProfileSchema.safeParse(data.settings?.offering_profile);
  const [tab, setTab] = useState('leads');
  const [projectId, setProjectId] = useState('');
  const [query, setQuery] = useState('');
  const [listId, setListId] = useState('all');
  const [selected, setSelected] = useState<string[]>([]);
  const [offering, setOffering] = useState<OfferingProfile>({ ...emptyOffering, ...(savedOffering.success ? savedOffering.data : {}) });
  const [offeringSaved, setOfferingSaved] = useState(true);
  const [learning, setLearning] = useState(false);
  const [researchJobId, setResearchJobId] = useState('');
  const [autoResearch, setAutoResearchState] = useState(false);
  const [pendingAuto, setPendingAuto] = useState<string[]>([]);
  useEffect(() => { if (localStorage.getItem('revologic:auto-research') === 'on') setAutoResearchState(true); }, []);
  const setAutoResearch = (v: boolean) => { setAutoResearchState(v); localStorage.setItem('revologic:auto-research', v ? 'on' : 'off'); };
  const [offeringSources, setOfferingSources] = useState<ResearchSource[]>(() => {
    const parsed = z.array(researchSourceSchema).safeParse(data.settings?.offering_sources); return parsed.success ? parsed.data : [];
  });
  const [brief, setBrief] = useState<OutreachBrief>({ offer: data.settings?.offer ?? '', offering: savedOffering.success ? { ...emptyOffering, ...savedOffering.data } : undefined, audience: '', goal: 'Ask whether they are open to a short introductory call', tone: data.settings?.tone || 'Professional and concise', language: 'English', channel: 'email', followups: 2, delayDays: 3 });
  const [drafts, setDrafts] = useState<OutreachDraft[]>([]);
  const [name, setName] = useState('');
  const [savedId, setSavedId] = useState('');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [creating, setCreating] = useState(false);
  const [campaignDialog, setCampaignDialog] = useState(false);
  const [campaign, setCampaign] = useState<{ id: string; channel: 'email' | 'linkedin' } | null>(null);
  const [activeId, setActiveId] = useState('');
  const [step, setStep] = useState(0);
  const [draftFilter, setDraftFilter] = useState('all');
  const [progress, setProgress] = useState({ completed: 0, total: 0 });
  const pause = useRef(false);
  const eligible = (c: typeof data.contacts[number]) => !c.do_not_contact && !c.exclusion_reason;
  const list = data.lists.find(l => l.id === listId);
  const leads = data.contacts.filter(c => (listId === 'all' || list?.contact_ids.includes(c.id)) && `${c.first_name} ${c.last_name} ${c.email ?? ''} ${c.job_title ?? ''} ${c.companies?.name ?? ''}`.toLowerCase().includes(query.toLowerCase()));
  const pages = usePagination(leads, `${query}:${listId}`);
  const selectedLeads = data.contacts.filter(c => selected.includes(c.id) && eligible(c));
  const validDrafts = drafts.filter(d => selectedLeads.some(c => c.id === d.contactId));
  const approved = validDrafts.filter(d => d.approved);
  const review = validDrafts.filter(d => draftFilter === 'all' || (draftFilter === 'approved' ? d.approved : !d.approved));
  const reviewPages = usePagination(review, draftFilter, 25);
  const active = review.find(d => d.contactId === activeId) ?? review[0];
  const person = data.contacts.find(c => c.id === active?.contactId);
  const message = active?.messages[Math.min(step, active.messages.length - 1)];
  const changeBrief = (patch: Partial<OutreachBrief>) => {
    if (drafts.length && !confirm('Changing the brief clears the current drafts. Continue?')) return;
    setBrief(b => ({ ...b, ...patch })); setDrafts([]); setCampaign(null);
  };
  const changeOffering = (patch: Partial<OfferingProfile>) => {
    if (patch.website !== undefined && patch.website !== offering.website) setOfferingSources([]);
    setOffering(o => { const next = { ...o, ...patch }; setBrief(b => ({ ...b, offering: next })); return next; });
    setOfferingSaved(false); setDrafts([]); setCampaign(null);
  };
  const persistOffering = async () => {
    const parsed = offeringProfileSchema.safeParse(offering);
    if (!parsed.success) { toast.error('Check the offering details'); return; }
    try { await saveResearchProfile({ data: { profile: parsed.data, sources: offeringSources, ...(projectId ? { projectId } : {}) } }); setOfferingSaved(true); qc.invalidateQueries({ queryKey: dataOptions.queryKey }); toast.success(projectId ? 'Offering saved for this project' : 'Offering profile saved for this workspace'); }
    catch (e) { toast.error((e as Error).message); }
  };
  const learnFromWebsite = async () => {
    if (!offering.website.trim()) { toast.error('Enter your website address first'); return; }
    setLearning(true);
    try {
      const proposal = await deepLearn({ data: { website: offering.website.trim() } });
      changeOffering(proposal.profile); setOfferingSources(proposal.sources);
      setBrief(b => ({ ...b, offering: proposal.profile, offer: b.offer || proposal.profile.offering }));
      toast.success('Offering details filled from your website — review them, then save');
    } catch (e) { toast.error((e as Error).message); }
    finally { setLearning(false); }
  };
  const saveDrafts = async (next = drafts, currentId = savedId) => {
    const config = { brief, selected, drafts: next, projectId } as unknown as NonNullable<Json>;
    const values = { name: name.trim() || `Outreach ${new Date().toLocaleDateString()}`, kind: 'view', entity: 'ai_outreach', config };
    const result = currentId ? await supabase.from('saved_configurations').update(values).eq('id', currentId).select('id').single() : await supabase.from('saved_configurations').insert(values).select('id').single();
    if (result.error) throw result.error;
    setSavedId(result.data.id);
    await qc.invalidateQueries({ queryKey: dataOptions.queryKey });
    return result.data.id;
  };
  const research = async (ids: string[]) => {
    const parsed = outreachBriefSchema.safeParse(brief);
    if (!parsed.success) { setTab('brief'); toast.error('Add your offer, goal, tone and language'); return; }
    if (!ids.length) { toast.error('Select at least one eligible lead'); return; }
    if (!offeringSaved || !offeringSources.length) { setPendingAuto(ids); setTab('brief'); toast.error('Learn from your website, review the sources and save your offering first'); return; }
    setBusy(true); setTab('research');
    try {
      const batches: string[][] = []; for (let i = 0; i < ids.length; i += 2000) batches.push(ids.slice(i, i + 2000));
      const base = name.trim() || `Lead research ${new Date().toLocaleDateString()}`;
      let job = { id: '' };
      for (const [i, batch] of batches.entries()) job = await startResearch({ data: { name: batches.length > 1 ? `${base} (${i + 1}/${batches.length})` : base, brief: parsed.data, contactIds: batch, requestKey: crypto.randomUUID(), ...(projectId ? { projectId } : {}) } });
      setResearchJobId(job.id); await qc.invalidateQueries({ queryKey: ['lead-research-jobs'] });
      if (batches.length > 1) toast.message(`${ids.length} leads split into ${batches.length} research batches; all continue hourly`);
      toast.success('Research queued; results are saved and nothing will be sent');
      await continueResearch(job.id);
      await qc.invalidateQueries({ queryKey: ['lead-research-items'] });
      await qc.invalidateQueries({ queryKey: ['lead-research-jobs'] });
    } catch (error) { toast.error((error as Error).message); qc.invalidateQueries({ queryKey: ['lead-research-jobs'] }); }
    finally { setBusy(false); }
  };
  const run = () => research(selectedLeads.map(c => c.id));
  const imported = (ids: string[]) => { setSelected(ids); setListId('all'); qc.invalidateQueries({ queryKey: dataOptions.queryKey }); if (autoResearch) void research(ids); else toast.success('Leads saved as contacts. Research was not run.'); };
  useEffect(() => { if (autoResearch && pendingAuto.length && offeringSaved && offeringSources.length && !busy) { const ids = pendingAuto; setPendingAuto([]); toast.message('Service profile saved — starting research for your uploaded leads'); void research(ids); } }, [autoResearch, pendingAuto, offeringSaved, offeringSources.length, busy]);
  const editMessage = (patch: Partial<{ subject: string; body: string }>) => {
    if (!active) return;
    setDrafts(ds => ds.map(d => d.contactId === active.contactId ? { ...d, approved: false, messages: d.messages.map((m, i) => i === step ? { ...m, ...patch } : m) } : d)); setCampaign(null);
  };
  const loadSaved = (id: string) => {
    const row = data.saved.find(s => s.id === id);
    const parsed = savedSchema.safeParse(row?.config);
    if (!row || !parsed.success) { toast.error('This saved draft could not be opened'); return; }
    setName(row.name); setSavedId(id); setBrief(parsed.data.brief); setProjectId(parsed.data.projectId ?? ''); setSelected(parsed.data.selected); setDrafts(parsed.data.drafts); setActiveId(''); setStep(0); setCampaign(null); setTab('drafts');
  };
  return <div className="space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><div className="mb-2 flex items-center gap-2 text-sm text-muted-foreground"><Sparkles className="size-4 text-primary" />Outreach studio</div><h1 className="font-display text-3xl font-semibold">AI outreach</h1></div>
      <div className="flex flex-wrap gap-2"><ContactImportDialog label="Upload lead set" onImported={imported} /><Button disabled={busy || !!data.settings?.ai_paused_reason || !selectedLeads.length} onClick={run}><Sparkles className="size-4" />{busy ? 'Researching leads…' : 'Research & write outreach'}</Button></div>
    </div>
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-y py-4 text-sm">
      <span className="flex items-center gap-2"><Users className="size-4 text-primary" /><b>{selectedLeads.length}</b> selected leads</span>
      <span className="flex items-center gap-2"><FileText className="size-4 text-primary" /><b>{validDrafts.length}</b> drafted</span>
      <span className="flex items-center gap-2"><Check className="size-4 text-success" /><b>{approved.length}</b> approved</span>
      <span className="ml-auto flex items-center gap-2 text-muted-foreground"><ShieldCheck className="size-4 text-success" />Drafts only · nothing sent</span>
    </div>
    {data.settings?.ai_paused_reason && <div role="alert" className="border-l-2 border-destructive pl-4 text-sm text-destructive">{data.settings.ai_paused_reason} <Button asChild variant="link"><Link to="/settings">Settings</Link></Button></div>}
    <div className="flex flex-wrap gap-2">
      <Select value={projectId || 'workspace'} disabled={busy} onValueChange={v => { if (drafts.length && !confirm('Changing project clears current drafts. Continue?')) return; const p = data.projects.find(p => p.id === v); const parsed = offeringProfileSchema.safeParse(v === 'workspace' ? data.settings?.offering_profile : p?.profile); const profile = parsed.success ? parsed.data : emptyOffering; const sourceData=z.array(researchSourceSchema).safeParse(v==='workspace'?data.settings?.offering_sources:p?.offering_sources); setOfferingSources(sourceData.success?sourceData.data:[]); setProjectId(v === 'workspace' ? '' : v); setOffering(profile); setBrief(b => ({ ...b, offering: profile })); setOfferingSaved(true); setDrafts([]); setCampaign(null); }}><SelectTrigger className="w-56" aria-label="Outreach project"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="workspace">Workspace offering</SelectItem>{data.projects.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent></Select>
      <Input className="max-w-xs" placeholder="Outreach name" aria-label="Outreach name" maxLength={100} value={name} disabled={busy} onChange={e => setName(e.target.value)} />
      <Select value={savedId} disabled={busy} onValueChange={loadSaved}><SelectTrigger className="w-56" aria-label="Saved outreach"><SelectValue placeholder="Open saved outreach" /></SelectTrigger><SelectContent>{data.saved.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}{!data.saved.length && <SelectItem value="empty" disabled>No saved outreach</SelectItem>}</SelectContent></Select>
      <Button variant="outline" size="icon" title="Save outreach" aria-label="Save outreach" disabled={busy || saving} onClick={async () => { setSaving(true); try { await saveDrafts(); toast.success('Outreach saved'); } catch (e) { toast.error((e as Error).message); } finally { setSaving(false); } }}><Save className="size-4" /></Button>
      {savedId && <Button variant="ghost" size="icon" title="Delete saved outreach" aria-label="Delete saved outreach" disabled={busy} onClick={async () => { if (!confirm('Delete this saved outreach?')) return; const { error } = await supabase.from('saved_configurations').delete().eq('id', savedId); if (error) toast.error(error.message); else { setSavedId(''); qc.invalidateQueries({ queryKey: dataOptions.queryKey }); } }}><Trash2 className="size-4" /></Button>}
    </div>
    <label className="flex items-center gap-2 text-sm"><Checkbox checked={autoResearch} disabled={busy} onCheckedChange={v=>setAutoResearch(v===true)}/>Research leads automatically after upload <span className="text-muted-foreground">(off: leads are only saved as contacts)</span></label>
    <Tabs value={tab} onValueChange={setTab}>
      <TabsList className="mb-5 flex h-auto w-fit max-w-full flex-wrap"><TabsTrigger value="leads">1. Leads</TabsTrigger><TabsTrigger value="brief">2. Brief</TabsTrigger><TabsTrigger value="research">3. Research & copy</TabsTrigger><TabsTrigger value="drafts">4. Campaign drafts</TabsTrigger></TabsList>
      <TabsContent value="leads" className="space-y-4">
        <div className="flex flex-wrap gap-3"><div className="relative min-w-48 flex-1"><Search className="absolute left-3 top-3 size-4 text-muted-foreground" /><Input className="pl-9" placeholder="Search leads, roles or companies" value={query} onChange={e => setQuery(e.target.value)} /></div><Select value={listId} onValueChange={setListId}><SelectTrigger className="w-56"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All leads</SelectItem>{data.lists.map(l => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent></Select><Button variant="outline" disabled={busy} onClick={() => { const ids = leads.filter(eligible).map(c => c.id); if (ids.length > 2000) { toast.error('Select up to 2,000 leads in one outreach'); return; } setSelected([...new Set([...selected, ...ids])]); }}>Select eligible</Button><Button variant="ghost" disabled={busy} onClick={() => setSelected([])}>Clear</Button></div>
        <div className="divide-y border-y">{pages.pageRows.map(c => <label key={c.id} className="flex items-start gap-3 py-4"><Checkbox className="mt-1" disabled={busy || !eligible(c)} checked={selected.includes(c.id)} onCheckedChange={v => setSelected(ids => v ? [...ids, c.id].slice(0,2000) : ids.filter(id => id !== c.id))} /><div className="min-w-0 flex-1"><p className="font-medium">{c.first_name} {c.last_name}</p><p className="break-words text-sm text-muted-foreground">{[c.job_title,c.companies?.name].filter(Boolean).join(' · ') || 'No role or company details'}</p></div><div className="max-w-[40%] text-right text-xs text-muted-foreground"><p className="break-all">{brief.channel === 'email' ? c.email : c.linkedin_url}</p>{!eligible(c) && <Badge variant="secondary">Suppressed</Badge>}</div></label>)}{!leads.length && <div className="py-14 text-center"><Users className="mx-auto mb-3 size-8 text-muted-foreground" /><h2 className="font-medium">No leads yet</h2><div className="mt-4"><ContactImportDialog label="Upload lead set" onImported={imported} /></div></div>}</div>
        <ListPagination {...pages} /><div className="flex justify-end"><Button onClick={() => setTab('brief')} disabled={!selected.length}>Continue<ChevronRight className="size-4" /></Button></div>
      </TabsContent>
      <TabsContent value="brief">
        <fieldset disabled={busy} className="grid gap-x-8 gap-y-6 lg:grid-cols-2">
          <div className="space-y-5">
            <div className="space-y-4 rounded-lg border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-medium">Our offering</h2><p className="text-xs text-muted-foreground">Saved for this workspace — the AI compares this with each lead's own services before writing.</p></div><Button variant="outline" size="sm" disabled={offeringSaved} onClick={persistOffering}><Save className="size-4" />{offeringSaved ? 'Saved' : 'Save offering'}</Button></div>
              <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-2"><Label htmlFor="offering-company">Our company</Label><Input id="offering-company" maxLength={200} value={offering.company} onChange={e => changeOffering({ company: e.target.value })} placeholder="RevoLogic" /></div><div className="space-y-2"><Label htmlFor="offering-website">Website</Label><div className="flex gap-2"><Input id="offering-website" maxLength={500} value={offering.website} onChange={e => changeOffering({ website: e.target.value })} placeholder="https://…" /><Button type="button" variant="outline" size="sm" className="shrink-0" disabled={learning} onClick={learnFromWebsite}>{learning ? <Loader2 className="size-4 animate-spin" /> : <Globe className="size-4" />}{learning ? 'Reading…' : 'Learn from website'}</Button></div><p className="text-xs text-muted-foreground">Reads your website and fills the fields below for your review.</p></div></div>
              {offeringSources.length>0&&<details><summary className="cursor-pointer text-xs font-medium">Offering sources · {offeringSources.length}</summary><ul className="mt-2 space-y-1 text-xs">{offeringSources.map(s=><li key={s.id}><a href={s.url} target="_blank" rel="noopener noreferrer" className="break-all text-primary underline">{s.title}</a><span className="ml-2 text-muted-foreground">{new Date(s.fetchedAt).toLocaleDateString()}</span></li>)}</ul></details>}
              <div className="space-y-2"><Label htmlFor="offering-what">What we sell</Label><Textarea id="offering-what" rows={3} maxLength={3000} value={offering.offering} onChange={e => changeOffering({ offering: e.target.value })} placeholder="Services or products, delivery model, typical engagement" /></div>
              <div className="space-y-2"><Label htmlFor="offering-value">Value propositions</Label><Textarea id="offering-value" rows={2} maxLength={2000} value={offering.valueProps} onChange={e => changeOffering({ valueProps: e.target.value })} placeholder="The outcomes clients get, one per line" /></div>
              <div className="space-y-2"><Label htmlFor="offering-diff">What makes us different</Label><Textarea id="offering-diff" rows={2} maxLength={2000} value={offering.differentiators} onChange={e => changeOffering({ differentiators: e.target.value })} placeholder="Why choose us over alternatives or in-house" /></div>
              <div className="space-y-2"><Label htmlFor="offering-proof">Proof points</Label><Textarea id="offering-proof" rows={2} maxLength={2000} value={offering.proofPoints} onChange={e => changeOffering({ proofPoints: e.target.value })} placeholder="Results, client types, years of experience — facts only" /></div>
              <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-2"><Label htmlFor="offering-location">Location</Label><Input id="offering-location" maxLength={500} value={offering.location} onChange={e => changeOffering({ location: e.target.value })} placeholder="Chennai, India — serving clients worldwide" /></div><div className="space-y-2"><Label htmlFor="offering-size">Company size</Label><Input id="offering-size" maxLength={200} value={offering.companySize} onChange={e => changeOffering({ companySize: e.target.value })} placeholder="11–50 people" /></div></div>
              <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-2"><Label htmlFor="offering-industry">Our industry</Label><Input id="offering-industry" maxLength={300} value={offering.industry} onChange={e => changeOffering({ industry: e.target.value })} placeholder="B2B software services" /></div><div className="space-y-2"><Label htmlFor="offering-market">Who we serve</Label><Input id="offering-market" maxLength={1000} value={offering.targetMarket} onChange={e => changeOffering({ targetMarket: e.target.value })} placeholder="Mid-market SaaS companies in India and the US" /></div></div>
              <div className="space-y-2"><Label htmlFor="offering-pricing">Pricing or engagement model</Label><Input id="offering-pricing" maxLength={1000} value={offering.pricing} onChange={e => changeOffering({ pricing: e.target.value })} placeholder="From $500/month, or fixed-scope projects" /></div>
            </div>
            <div className="space-y-2"><Label htmlFor="outreach-offer">Campaign offer *</Label><Textarea id="outreach-offer" rows={4} maxLength={5000} value={brief.offer} onChange={e => changeBrief({ offer: e.target.value })} placeholder="The specific offer for this campaign, who it helps, and the outcomes you can support" /></div><div className="space-y-2"><Label htmlFor="outreach-audience">Audience and relevant context</Label><Textarea id="outreach-audience" rows={4} maxLength={2000} value={brief.audience} onChange={e => changeBrief({ audience: e.target.value })} placeholder="Buyer roles, use cases, proof points and information to avoid" /></div><div className="space-y-2"><Label htmlFor="outreach-goal">Call to action *</Label><Input id="outreach-goal" maxLength={1000} value={brief.goal} onChange={e => changeBrief({ goal: e.target.value })} /></div></div>
          <div className="space-y-5"><div><Label>Channel</Label><div className="mt-2 flex gap-2"><Button variant={brief.channel === 'email' ? 'default' : 'outline'} onClick={() => changeBrief({ channel: 'email' })}><Mail className="size-4" />Email</Button><Button variant={brief.channel === 'linkedin' ? 'default' : 'outline'} onClick={() => changeBrief({ channel: 'linkedin' })}><Linkedin className="size-4" />LinkedIn</Button></div></div><div className="space-y-2"><Label htmlFor="outreach-tone">Tone</Label><Input id="outreach-tone" maxLength={200} value={brief.tone} onChange={e => changeBrief({ tone: e.target.value })} /></div><div className="space-y-2"><Label htmlFor="outreach-language">Language</Label><Input id="outreach-language" maxLength={100} value={brief.language} onChange={e => changeBrief({ language: e.target.value })} /></div><div className="grid grid-cols-2 gap-3"><div className="space-y-2"><Label>Follow-ups</Label><Select value={String(brief.followups)} onValueChange={v => changeBrief({ followups: Number(v) })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{[0,1,2,3].map(n => <SelectItem key={n} value={String(n)}>{n}</SelectItem>)}</SelectContent></Select></div><div className="space-y-2"><Label htmlFor="outreach-delay">Days between follow-ups</Label><Input id="outreach-delay" type="number" min={1} max={30} value={brief.delayDays} onChange={e => changeBrief({ delayDays: Math.max(1,Math.min(30,Number(e.target.value))) })} /></div></div><div className="border-t pt-5"><Button onClick={run} disabled={!selectedLeads.length || !!data.settings?.ai_paused_reason}><Sparkles className="size-4" />Generate for {selectedLeads.length} leads</Button></div></div>
        </fieldset>
      </TabsContent>
      <TabsContent value="research"><LeadResearchWorkspace jobId={researchJobId} onJobChange={setResearchJobId} onUse={result=>{setDrafts(result.drafts);setSelected(result.drafts.map(d=>d.contactId));setBrief(result.brief);setProjectId(result.projectId??'');setName(result.name);setSavedId('');setCampaign(null);setActiveId('');setStep(0);setTab('drafts');toast.success('Approved researched copy loaded for a campaign draft');}}/></TabsContent>
      <TabsContent value="drafts" className="space-y-4">
        {busy && <div role="status" className="flex flex-wrap items-center gap-3 border-y py-3 text-sm"><Loader2 className="size-4 animate-spin text-primary" />{progress.completed} / {progress.total} leads completed<Button variant="outline" size="sm" onClick={() => { pause.current = true; toast.info('Pausing after the current group finishes'); }}><Pause className="size-4" />Pause after current group</Button></div>}
        <div className="flex flex-wrap gap-2"><Select value={draftFilter} onValueChange={setDraftFilter}><SelectTrigger className="w-44"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All drafts</SelectItem><SelectItem value="review">Needs review</SelectItem><SelectItem value="approved">Approved</SelectItem></SelectContent></Select><Button variant="outline" disabled={busy || !validDrafts.length} onClick={() => { if (confirm(`Approve all ${validDrafts.length} selected drafts?`)) setDrafts(ds => ds.map(d => validDrafts.some(v => v.contactId === d.contactId) ? { ...d, approved: true } : d)); }}><Check className="size-4" />Approve selected drafts</Button><Button variant="outline" disabled={!validDrafts.length} onClick={() => download('personalized-outreach.csv', toCsv(validDrafts.flatMap(d => d.messages.map((m,i) => ({ contact_id: d.contactId, step: i+1, subject: m.subject, message: m.body, approved: d.approved, evidence: d.evidence }))), ['contact_id','step','subject','message','approved','evidence']))}><Download className="size-4" />Export</Button><Button className="sm:ml-auto" disabled={busy || !approved.length} onClick={() => setCampaignDialog(true)}>Create campaign draft<ChevronRight className="size-4" /></Button></div>
        {campaign && <div className="flex flex-wrap items-center gap-3 border-l-2 border-success pl-4 text-sm"><Check className="size-4 text-success" />Campaign saved; no leads enrolled or messages sent.<Button asChild variant="link"><Link to={campaign.channel === 'email' ? '/sequences' : '/campaigns'}>Open campaigns<ChevronRight className="size-4" /></Link></Button></div>}
        {!active ? <div className="border-y py-16 text-center"><FileText className="mx-auto mb-3 size-9 text-muted-foreground" /><h2 className="font-medium">{busy ? 'Your first drafts are being written' : 'No drafts to review'}</h2></div> : <div className="grid min-w-0 border-y lg:grid-cols-[260px_minmax(0,1fr)]">
          <div className="min-w-0 border-b lg:border-b-0 lg:border-r"><div className="max-h-[520px] divide-y overflow-y-auto">{reviewPages.pageRows.map(d => { const c = data.contacts.find(c => c.id === d.contactId); return <Button key={d.contactId} variant="ghost" className={`h-auto w-full justify-start whitespace-normal rounded-none p-4 text-left ${active.contactId === d.contactId ? 'bg-accent' : ''}`} onClick={() => { setActiveId(d.contactId); setStep(0); }}><div className="min-w-0 flex-1"><p className="truncate font-medium">{c?.first_name} {c?.last_name}</p><p className="mt-1 truncate text-xs text-muted-foreground">{c?.companies?.name ?? c?.job_title}</p></div>{d.approved && <Check className="size-4 shrink-0 text-success" />}</Button>; })}</div><ListPagination {...reviewPages} /></div>
          <div className="min-w-0 space-y-5 p-4 sm:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">{person?.first_name} {person?.last_name}</h2><p className="text-sm text-muted-foreground">{person?.job_title} {person?.companies?.name ? `· ${person.companies.name}` : ''}</p></div><label className="flex items-center gap-2 text-sm"><Checkbox disabled={busy} checked={active.approved} onCheckedChange={v => setDrafts(ds => ds.map(d => d.contactId === active.contactId ? { ...d, approved: !!v } : d))} />Approved</label></div><div className="border-l-2 border-primary pl-4"><h3 className="text-xs font-semibold uppercase text-muted-foreground">Personalization angle</h3><p className="mt-2 text-sm">{active.angle}</p><details className="mt-3 text-xs text-muted-foreground"><summary className="cursor-pointer">Supporting details · {active.evidence.length}</summary><ul className="mt-2 list-disc space-y-1 pl-4">{active.evidence.map((e,i) => <li key={i}>{e}</li>)}</ul>{active.missingDetails.length > 0 && <p className="mt-3">Missing: {active.missingDetails.join('; ')}</p>}</details></div><div className="flex flex-wrap gap-2">{active.messages.map((_,i) => <Button key={i} size="sm" variant={step === i ? 'default' : 'outline'} onClick={() => setStep(i)}>{i === 0 ? 'Initial message' : `Follow-up ${i}`}</Button>)}</div>{message && <div className="space-y-3">{brief.channel === 'email' && <div className="space-y-2"><Label>Subject</Label><Input aria-label="Draft subject" disabled={busy} maxLength={200} value={message.subject} onChange={e => editMessage({ subject: e.target.value })} /></div>}<div className="space-y-2"><Label>Message</Label><Textarea aria-label="Draft message" disabled={busy} rows={10} maxLength={4000} value={message.body} onChange={e => editMessage({ body: e.target.value })} /></div></div>}</div>
        </div>}
      </TabsContent>
    </Tabs>
    <Dialog open={campaignDialog} onOpenChange={setCampaignDialog}><DialogContent><DialogHeader><DialogTitle>Create {brief.channel === 'email' ? 'email sequence' : 'LinkedIn campaign'} draft</DialogTitle></DialogHeader><p className="text-sm text-muted-foreground">{approved.length} approved leads · {brief.followups + 1} messages each · stops on reply</p><Input aria-label="Campaign draft name" placeholder="Campaign name" maxLength={100} value={name} onChange={e => setName(e.target.value)} /><DialogFooter><Button variant="outline" onClick={() => setCampaignDialog(false)}>Cancel</Button><Button disabled={creating || !name.trim()} onClick={async () => { setCreating(true); try { await saveDrafts(); const created = await createCampaign({ data: { name, brief, drafts: approved, ...(projectId ? { projectId } : {}) } }); setCampaign(created); setCampaignDialog(false); qc.invalidateQueries(); toast.success('Campaign draft saved; review the sender and schedule before launching'); } catch (e) { toast.error((e as Error).message); } finally { setCreating(false); } }}>{creating ? 'Saving…' : 'Save campaign draft'}</Button></DialogFooter></DialogContent></Dialog>
  </div>;
}