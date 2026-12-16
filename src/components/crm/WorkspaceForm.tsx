import { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ArrowLeft, ArrowRight, Building2, Check, Target, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { saveWorkspace } from '@/lib/workspace.functions';
import { SettingsRow } from './SettingsLayout';
import { TIMEZONES, WORKSPACE_GOALS, useWorkspace } from '@/lib/workspace';

export function WorkspaceForm({ wizard = false }: { wizard?: boolean }) {
  const { data, isPending, error } = useWorkspace();
  if (isPending) return <p className="text-sm text-muted-foreground">Loading workspace…</p>;
  if (error) return <p role="alert" className="text-destructive">{error.message}</p>;
  return <WorkspaceFields key={data?.updated_at ?? 'new'} initial={data} wizard={wizard} />;
}

function WorkspaceFields({ initial, wizard }: { initial: ReturnType<typeof useWorkspace>['data']; wizard: boolean }) {
  const [step, setStep] = useState(0);
  const [company, setCompany] = useState(initial?.company_name ?? '');
  const [website, setWebsite] = useState(initial?.website ?? '');
  const [offer, setOffer] = useState(initial?.offer ?? '');
  const [zone, setZone] = useState(initial?.timezone ?? 'Asia/Kolkata');
  const [goal, setGoal] = useState(initial?.goal ?? WORKSPACE_GOALS[0] ?? 'Book sales meetings');
  const [icp, setIcp] = useState(initial?.ideal_customer ?? '');
  const [busy, setBusy] = useState(false);
  const [joinDomain, setJoinDomain] = useState<string | null>(null);
  const offerError = offer.length > 5000 ? 'Keep your company description to 5,000 characters or fewer.' : '';
  const icpError = icp.length > 5000 ? 'Keep your ideal customer description to 5,000 characters or fewer.' : '';
  const validateDescriptions = () => {
    if (offerError) { setStep(0); return false; }
    if (icpError) { setStep(2); return false; }
    return true;
  };
  const save = useServerFn(saveWorkspace); const qc = useQueryClient(); const navigate = useNavigate();
  const submit = async () => {
    if (!validateDescriptions()) return;
    if (!website.trim()) { setStep(0); toast.error("Enter your company website"); return; }
    setBusy(true);
    try {
      const result = await save({ data: { company_name: company, website, offer, timezone: zone, goal, ideal_customer: icp, onboarding_completed: true } });
      if (result.join_required) { setJoinDomain(result.domain ?? website); return; }
      await qc.cancelQueries(); qc.clear();
      toast.success('Workspace saved'); if (wizard) await navigate({ to: '/home' });
    }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  if (joinDomain) return <div className="space-y-5" role="status"><h2 className="text-xl font-semibold">Your company already has a team</h2><p className="text-sm text-muted-foreground">A workspace already uses <strong className="text-foreground">{joinDomain}</strong>. Ask your team owner to invite your sign-in email, then open their invitation link to join.</p><p className="text-sm text-muted-foreground">No new workspace was created, and you have not been added to the existing team.</p><Button variant="outline" onClick={() => { setStep(0); setJoinDomain(null); }}><ArrowLeft />Back to company details</Button></div>;
  // In Settings the same fields read as a settings list (label left, control right); onboarding keeps the wizard.
  if (!wizard) return <form onSubmit={e => { e.preventDefault(); void submit(); }}>
    <SettingsRow label="Company name" htmlFor="ws-company"><Input id="ws-company" required value={company} onChange={e => setCompany(e.target.value)} /></SettingsRow>
    <SettingsRow label="Website" htmlFor="ws-website"><Input id="ws-website" type="url" required value={website} onChange={e => setWebsite(e.target.value)} placeholder="https://" /></SettingsRow>
    <SettingsRow label="What you sell" hint="A few sentences on your offer." htmlFor="ws-offer"><Textarea id="ws-offer" rows={3} aria-invalid={Boolean(offerError)} value={offer} onChange={e => setOffer(e.target.value)} />{offerError && <p className="mt-1 text-xs text-destructive">{offerError}</p>}</SettingsRow>
    <SettingsRow label="Ideal customer" hint="Who you want to reach." htmlFor="ws-icp"><Textarea id="ws-icp" rows={3} aria-invalid={Boolean(icpError)} placeholder="Founders and heads of sales at B2B SaaS companies with 10–200 employees" value={icp} onChange={e => setIcp(e.target.value)} />{icpError && <p className="mt-1 text-xs text-destructive">{icpError}</p>}</SettingsRow>
    <SettingsRow label="Main goal"><Select value={goal} onValueChange={setGoal}><SelectTrigger aria-label="Main goal"><SelectValue /></SelectTrigger><SelectContent>{[...new Set([...WORKSPACE_GOALS, goal])].map(g => <SelectItem key={g} value={g}>{g}</SelectItem>)}</SelectContent></Select></SettingsRow>
    <SettingsRow label="Timezone" hint="Campaign hours and reports use it."><Select value={zone} onValueChange={setZone}><SelectTrigger aria-label="Timezone"><SelectValue /></SelectTrigger><SelectContent>{[...new Set([...TIMEZONES, zone])].map(z => <SelectItem key={z} value={z}>{z.replaceAll('_', ' ')}</SelectItem>)}</SelectContent></Select></SettingsRow>
    <div className="flex justify-end py-4"><Button disabled={busy || !company.trim()}>{busy ? 'Saving…' : 'Save'}</Button></div>
  </form>;
  return <form className="space-y-6" onSubmit={e => { e.preventDefault(); if (!validateDescriptions()) return; if (wizard && step < 2) setStep(step + 1); else void submit(); }}>
    {wizard && <ol className="grid grid-cols-3 gap-3 border-b pb-6">{[{ title: 'Your company', icon: Building2 }, { title: 'Your goal', icon: Target }, { title: 'Your ideal customer', icon: Users }].map((item, i) => <li key={item.title} className={`flex min-w-0 items-center gap-2 text-xs ${i === step ? 'text-primary' : 'text-muted-foreground'}`}><span className={`grid size-8 shrink-0 place-items-center rounded-full border ${i < step ? 'bg-primary text-primary-foreground' : ''}`}>{i < step ? <Check className="size-4" /> : <item.icon className="size-4" />}</span><span>{item.title}</span></li>)}</ol>}
    {(!wizard || step === 0) && <div className="space-y-5"><h2 className="text-base font-semibold">Tell us about your company</h2><label className="block text-sm">Company name <span className="text-destructive">*</span><Input className="mt-2" required value={company} onChange={e => setCompany(e.target.value)} /></label><label className="block text-sm">Company website <span className="text-destructive">*</span><Input className="mt-2" type="url" required value={website} onChange={e => setWebsite(e.target.value)} placeholder="https://yourcompany.com" /></label><div><label htmlFor="workspace-offer" className="block text-sm">What do you sell?</label><Textarea id="workspace-offer" className="mt-2" rows={3} value={offer} aria-invalid={Boolean(offerError)} aria-describedby="workspace-offer-feedback" onChange={e => setOffer(e.target.value)} /><div id="workspace-offer-feedback" className="mt-2 space-y-1 text-xs"><p className={offerError ? 'text-destructive' : 'text-muted-foreground'}>{offer.length.toLocaleString('en-US')} / 5,000 characters</p>{offerError && <p role="alert" className="text-destructive">{offerError}</p>}</div></div><label className="block text-sm">Timezone<Select value={zone} onValueChange={setZone}><SelectTrigger className="mt-2"><SelectValue /></SelectTrigger><SelectContent>{[...new Set([...TIMEZONES, zone])].map(z => <SelectItem key={z} value={z}>{z.replaceAll('_', ' ')}</SelectItem>)}</SelectContent></Select></label></div>}
    {(!wizard || step === 1) && <div className="space-y-4"><h2 className="text-base font-semibold">What do you want to achieve?</h2><div role="radiogroup" aria-label="Outreach goal" className="space-y-2">{WORKSPACE_GOALS.map(g => <label key={g} className={`flex cursor-pointer items-center justify-between rounded-md border p-3 text-sm ${g === goal ? 'border-primary bg-accent text-primary' : 'bg-card'}`}><span>{g}</span><input className="sr-only" type="radio" name="goal" checked={g === goal} onChange={() => setGoal(g)} />{g === goal && <Check className="size-4" />}</label>)}</div></div>}
    {(!wizard || step === 2) && <div className="space-y-4"><h2 className="text-base font-semibold">Describe your ideal customer</h2><Textarea aria-label="Ideal customer" aria-invalid={Boolean(icpError)} aria-describedby="workspace-icp-feedback" rows={5} placeholder="Founders and heads of sales at B2B SaaS companies with 10–200 employees in Europe" value={icp} onChange={e => setIcp(e.target.value)} /><div id="workspace-icp-feedback" className="space-y-1 text-xs"><p className={icpError ? 'text-destructive' : 'text-muted-foreground'}>{icp.length.toLocaleString('en-US')} / 5,000 characters</p>{icpError && <p role="alert" className="text-destructive">{icpError}</p>}</div></div>}
    <div className="flex flex-wrap items-center justify-between gap-3 pt-2">{wizard && step > 0 ? <Button type="button" variant="outline" onClick={() => setStep(step - 1)}><ArrowLeft />Back</Button> : <span />}
      <div className="flex gap-2">{wizard && <Button type="button" variant="ghost" disabled={!company.trim() || busy} onClick={() => step === 0 || step === 2 ? void submit() : setStep(2)}>{step === 0 ? 'Skip the rest' : 'Skip for now'}</Button>}<Button disabled={busy || !company.trim()}>{busy ? 'Saving…' : wizard ? step === 2 ? 'Create my workspace' : 'Continue' : 'Save workspace'}{wizard && step < 2 && <ArrowRight />}</Button></div>
    </div>
  </form>;
}