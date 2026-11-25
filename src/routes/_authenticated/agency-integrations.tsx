import { createFileRoute } from '@tanstack/react-router';
import { queryOptions, useSuspenseQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useState } from 'react';
import { Save, Plug, LockKeyhole } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { integrationPreparation, saveIntegrationPreparation } from '@/lib/agency-integration-setup.functions';
import { integrationPreparationSchema, setupCatalog, mappedHubspotContact, webhookEnvelope } from '@/lib/agency-integration-setup';
import { pageHead } from '@/lib/page-head';
const options = queryOptions({ queryKey: ['agency-integration-preparation'], queryFn: () => integrationPreparation() });
export const Route = createFileRoute('/_authenticated/agency-integrations')({ head: () => pageHead('Integration preparation','Prepare workspace mappings, events and access scopes without activating external services.'), loader: ({ context }) => context.queryClient.ensureQueryData(options), component: Preparation });
function Preparation() {
  const { data } = useSuspenseQuery(options), [provider,setProvider] = useState<(typeof setupCatalog)[number]['key']>('hubspot');
  return <div className="space-y-6"><header className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-3xl font-semibold">Integration preparation</h1><p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground"><LockKeyhole className="size-4" />All services inactive · no credentials issued</p></div><Badge variant="secondary">Setup only</Badge></header>
    <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]"><nav aria-label="Agency integrations" className="flex flex-wrap gap-2 lg:flex-col">{setupCatalog.map(s => <Button key={s.key} variant={provider === s.key ? 'secondary' : 'ghost'} className="justify-start" onClick={() => setProvider(s.key)}><Plug className="size-4" />{s.label}{data.settings.some(c => c.provider === s.key) && <span className="ml-auto text-xs text-muted-foreground">Saved</span>}</Button>)}</nav><SetupForm key={`${provider}:${data.settings.find(c => c.provider === provider)?.revision ?? 0}`} provider={provider} data={data} /></div>
  </div>;
}
function SetupForm({ provider,data }: { provider: (typeof setupCatalog)[number]['key']; data: Awaited<ReturnType<typeof integrationPreparation>> }) {
  const spec = setupCatalog.find(s => s.key === provider); const saved = data.settings.find(s => s.provider === provider);
  const parsed = saved ? integrationPreparationSchema.safeParse({ provider,revision:saved.revision,settings:saved.settings }) : null;
  const initial = parsed?.success ? parsed.data.settings : { destination:'',events: spec ? [...spec.events] : [],mappings:provider === 'hubspot' ? { email:'email',firstname:'first_name',lastname:'last_name',jobtitle:'job_title' } : {},hourlyQuota:100,timezone:'UTC' };
  const [destination,setDestination] = useState(initial.destination), [events,setEvents] = useState<string[]>(initial.events), [mappings,setMappings] = useState<Record<string,string>>(initial.mappings), [quota,setQuota] = useState(initial.hourlyQuota), [timezone,setTimezone] = useState(initial.timezone), [busy,setBusy] = useState(false);
  const save = useServerFn(saveIntegrationPreparation), qc = useQueryClient();
  if (!spec) return null;
  const canEdit = ['owner','admin'].includes(data.role ?? '');
  const sample = { first_name:'Maya',last_name:'Patel',email:'maya@example.invalid',job_title:'Finance director',stage:'hot',next_step:'Review meeting request' };
  const preview = provider === 'hubspot' ? mappedHubspotContact(sample,mappings) : provider === 'webhook' ? webhookEnvelope(data.workspace,events[0] ?? 'hot_lead',{ contact:sample },'sample-event','2026-11-25T00:00:00Z') : { destination,events,scopes:spec.scopes,hourly_quota:quota,timezone };
  return <section className="min-w-0 space-y-6"><div className="flex flex-wrap items-center gap-3 border-b pb-4"><h2 className="text-xl font-semibold">{spec.label}</h2><Badge variant="outline">{saved ? 'Saved setup · inactive' : 'Not configured'}</Badge></div>
    <fieldset disabled={!canEdit || busy} className="space-y-5"><label className="block space-y-2 text-sm">{spec.destination}<Input aria-label={spec.destination} maxLength={500} value={destination} onChange={e => setDestination(e.target.value)} /></label>
      {spec.events.length > 0 && <div className="space-y-3"><h3 className="text-sm font-medium">Events</h3><div className="flex flex-wrap gap-4">{spec.events.map(event => <label key={event} className="flex items-center gap-2 text-sm"><Checkbox checked={events.includes(event)} onCheckedChange={v => setEvents(prev => v ? [...prev,event] : prev.filter(e => e !== event))} />{event.replaceAll('_',' ')}</label>)}</div></div>}
      {spec.fields.length > 0 && <div className="space-y-3"><h3 className="text-sm font-medium">Contact field mapping</h3>{spec.fields.map(field => <div key={field} className="grid items-center gap-3 sm:grid-cols-2"><label className="text-sm">{field}</label><Select value={mappings[field] ?? 'email'} onValueChange={v => setMappings(prev => ({ ...prev,[field]:v }))}><SelectTrigger aria-label={`Map ${field}`}><SelectValue /></SelectTrigger><SelectContent>{['first_name','last_name','email','job_title','stage','next_step'].map(k => <SelectItem key={k} value={k}>{k.replaceAll('_',' ')}</SelectItem>)}</SelectContent></Select></div>)}</div>}
      <div className="grid gap-4 sm:grid-cols-2"><label className="space-y-2 text-sm">Future hourly quota<Input aria-label="Hourly quota" type="number" min={1} max={1000} value={quota} onChange={e => setQuota(Number(e.target.value))} /></label><label className="space-y-2 text-sm">Time zone<Input aria-label="Integration time zone" value={timezone} onChange={e => setTimezone(e.target.value)} /></label></div>
      <div className="space-y-2"><h3 className="text-sm font-medium">Required scopes</h3><div className="flex flex-wrap gap-2">{spec.scopes.map(s => <Badge key={s} variant="secondary" className="max-w-full break-all font-mono text-xs">{s}</Badge>)}{!spec.scopes.length && <span className="text-xs text-muted-foreground">HMAC-signed delivery contract</span>}</div></div>
      <Button disabled={!canEdit || busy} onClick={async () => { setBusy(true); try { const input = integrationPreparationSchema.parse({ provider,revision:saved?.revision ?? 0,settings:{ destination,events,mappings,hourlyQuota:quota,timezone } }); await save({ data:input }); await qc.invalidateQueries({ queryKey:options.queryKey }); toast.success('Setup saved. Nothing connected or activated.'); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } }}><Save className="size-4" />Save inactive setup</Button>
    </fieldset>
    <section className="border-t pt-5"><h3 className="mb-3 text-sm font-medium">Sample mapping preview</h3><pre className="max-h-80 overflow-auto rounded-md bg-muted p-4 text-xs">{JSON.stringify(preview,null,2)}</pre></section>
    {data.history.some(h => h.provider === provider) && <section className="border-t pt-4"><h3 className="mb-3 text-sm font-medium">Setup history</h3>{data.history.filter(h => h.provider === provider).slice(0,10).map(h => <p key={h.id} className="py-1 text-xs text-muted-foreground">Revision {h.revision} · {new Date(h.created_at).toLocaleString()}</p>)}</section>}
  </section>;
}