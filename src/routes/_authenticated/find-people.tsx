import { createFileRoute, Link } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Linkedin, RefreshCw, Search, X } from 'lucide-react';
import { PageHeader } from '@/components/crm/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import { supabase } from '@/integrations/supabase/client';
import { collectPeopleIds, listConnectionAccounts, listPeopleAttributes, listPeopleSources, peopleFacets, savePeopleToProspects, searchPeopleDb, syncLinkedinConnections } from '@/lib/people-db.functions';
import type { CustomOp, PeopleFilters, Presence } from '@/lib/people-db';

export const Route = createFileRoute('/_authenticated/find-people')({ head: () => ({ meta: [{ title: 'Find people — RevoLogic' }] }), component: FindPeople });

const SENIORITY = ['Owner', 'Founder', 'C suite', 'Partner', 'VP', 'Head', 'Director', 'Manager', 'Senior', 'Entry', 'Intern'];
const DEPARTMENTS = ['Sales', 'Marketing', 'Engineering', 'Operations', 'Finance', 'Human Resources', 'Information Technology', 'Product', 'Design', 'Customer Success', 'Legal', 'Consulting'];
const SIZES: [string, number, number | null][] = [['1-10', 1, 10], ['11-20', 11, 20], ['21-50', 21, 50], ['51-100', 51, 100], ['101-200', 101, 200], ['201-500', 201, 500], ['501-1,000', 501, 1000], ['1,001-5,000', 1001, 5000], ['5,001-10,000', 5001, 10000], ['10,001+', 10001, null]];
const SORT_LABEL = { default: 'Default order', name: 'Name A–Z', company: 'Company A–Z', employees_desc: 'Largest companies first', employees_asc: 'Smallest companies first', recent: 'Recently updated' } as const;
type Sort = keyof typeof SORT_LABEL;
type FacetField = 'seniority' | 'department' | 'industry' | 'country' | 'state' | 'city' | 'email_status';
const fmt = (n: number) => n.toLocaleString('en-IN');

function Section({ title, count, children, defaultOpen = false, hint }: { title: string; count?: number; children: ReactNode; defaultOpen?: boolean; hint?: string }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium hover:bg-muted/40">
        <span>{title}{count ? <Badge variant="secondary" className="ml-2">{count}</Badge> : null}{hint && !open ? <span className="block text-xs font-normal text-muted-foreground">{hint}</span> : null}</span><ChevronDown className={`size-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="space-y-3 px-4 pb-4">{children}</div>}
    </div>
  );
}

/** Type a value and press Enter to add it; values in one filter match any of them. */
function Chips({ values, onChange, placeholder, suggestions, tone = 'include' }: { values: string[]; onChange: (v: string[]) => void; placeholder: string; suggestions?: { value: string; n?: number }[]; tone?: 'include' | 'exclude' }) {
  const [text, setText] = useState('');
  const add = (v: string) => { const t = v.trim(); if (t && !values.some(x => x.toLowerCase() === t.toLowerCase())) onChange([...values, t]); setText(''); };
  const shown = (suggestions ?? []).filter(s => !values.some(v => v.toLowerCase() === s.value.toLowerCase()) && (!text || s.value.toLowerCase().includes(text.toLowerCase()))).slice(0, 12);
  return (
    <div className="space-y-2">
      <Input value={text} placeholder={placeholder} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(text); } }} onBlur={() => text && add(text)} aria-label={placeholder} />
      {values.length > 0 && <div className="flex flex-wrap gap-1">{values.map(v => <Badge key={v} variant={tone === 'exclude' ? 'destructive' : 'secondary'} className="gap-1">{tone === 'exclude' ? 'Not ' : ''}{v}<button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(values.filter(x => x !== v))}><X className="size-3" /></button></Badge>)}</div>}
      {shown.length > 0 && <div className="flex flex-wrap gap-1">{shown.map(s => <button key={s.value} type="button" onMouseDown={e => e.preventDefault()} onClick={() => add(s.value)} className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground hover:border-primary hover:text-foreground">+ {s.value}{s.n ? <span className="ml-1 opacity-60">{fmt(s.n)}</span> : null}</button>)}</div>}
    </div>
  );
}

/** Values found in your data for a field, most common first (fetched when the filter is opened). */
function useFacets(field: FacetField | undefined, fallback: string[] = []) {
  const facets = useServerFn(peopleFacets);
  const { data } = useQuery({ queryKey: ['people-facets', field], queryFn: () => facets({ data: { field: field! } }), enabled: !!field, staleTime: 10 * 60_000 });
  return data?.length ? data : fallback.map(value => ({ value }));
}

/** Include list plus an optional "exclude" list, like Apollo's "Is any of / Is not any of". */
function IncludeExclude({ inc, exc, onInc, onExc, placeholder, facet, fallback, excludeLabel = 'Exclude' }: { inc: string[]; exc: string[]; onInc: (v: string[]) => void; onExc: (v: string[]) => void; placeholder: string; facet?: FacetField; fallback?: string[]; excludeLabel?: string }) {
  const suggestions = useFacets(facet, fallback);
  const [showExc, setShowExc] = useState(exc.length > 0);
  return (
    <div className="space-y-3">
      <div className="space-y-1"><p className="text-xs font-medium text-muted-foreground">Is any of</p><Chips values={inc} onChange={onInc} placeholder={placeholder} suggestions={suggestions} /></div>
      {showExc ? <div className="space-y-1"><p className="text-xs font-medium text-muted-foreground">{excludeLabel} — is none of</p><Chips values={exc} onChange={onExc} placeholder={`${placeholder} to leave out`} suggestions={suggestions} tone="exclude" /></div>
        : <button type="button" className="text-xs text-primary hover:underline" onClick={() => setShowExc(true)}>+ Exclude values</button>}
    </div>
  );
}

function Presence3({ label, value, onChange }: { label: string; value: Presence | undefined; onChange: (v: Presence | undefined) => void }) {
  return (
    <div className="flex items-center justify-between gap-2 text-sm"><span>{label}</span>
      <div className="inline-flex rounded-md border p-0.5">{([['Any', undefined], ['Has', 'has'], ['Missing', 'missing']] as const).map(([l, v]) => <button key={l} type="button" aria-pressed={value === v} onClick={() => onChange(v)} className={`rounded px-2 py-0.5 text-xs ${value === v ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}>{l}</button>)}</div>
    </div>
  );
}

type CustomRule = { key: string; op: CustomOp; value: string };
type Draft = {
  q: string; names: string[]; titles: string[]; titles_not: string[]; seniority: string[]; seniority_not: string[]; departments: string[]; departments_not: string[];
  locations: string[]; locations_not: string[]; companies: string[]; companies_not: string[]; industries: string[]; industries_not: string[]; keywords: string[]; keywords_not: string[];
  email_status: string[]; sizes: string[]; empMin: string; empMax: string; email?: Presence | undefined; phone?: Presence | undefined; linkedin?: Presence | undefined;
  custom: CustomRule[]; sources: string[]; updated_days: number | null; li: Record<string, 'not' | 'only'>; not_prospect: boolean;
};
const EMPTY: Draft = { q: '', names: [], titles: [], titles_not: [], seniority: [], seniority_not: [], departments: [], departments_not: [], locations: [], locations_not: [], companies: [], companies_not: [], industries: [], industries_not: [], keywords: [], keywords_not: [], email_status: [], sizes: [], empMin: '', empMax: '', custom: [], sources: [], updated_days: null, li: {}, not_prospect: false };
const OP_LABEL: Record<CustomOp, string> = { contains: 'contains', not_contains: 'does not contain', has: 'has any value', empty: 'is empty' };

/** Filter on custom attributes from the imported sheets. */
function CustomFilter({ attrs, values, onChange }: { attrs: { key: string; label: string }[]; values: CustomRule[]; onChange: (v: CustomRule[]) => void }) {
  const [key, setKey] = useState('');
  const [op, setOp] = useState<CustomOp>('contains');
  const [text, setText] = useState('');
  const label = (k: string) => attrs.find(a => a.key === k)?.label ?? k;
  if (!attrs.length) return <p className="text-xs text-muted-foreground">No custom attributes yet. Keep extra columns as custom attributes when you import.</p>;
  const needsValue = op === 'contains' || op === 'not_contains';
  const add = () => { if (!key || values.length >= 10 || (needsValue && !text.trim())) return; onChange([...values, { key, op, value: needsValue ? text.trim() : '' }]); setText(''); };
  const sel = 'h-9 w-full rounded-md border border-input bg-background px-2 text-sm';
  return (
    <div className="space-y-2">
      <select aria-label="Custom attribute" className={sel} value={key} onChange={e => setKey(e.target.value)}><option value="">Choose an attribute</option>{attrs.map(a => <option key={a.key} value={a.key}>{a.label}</option>)}</select>
      <select aria-label="Condition" className={sel} value={op} onChange={e => setOp(e.target.value as CustomOp)}>{(Object.keys(OP_LABEL) as CustomOp[]).map(o => <option key={o} value={o}>{OP_LABEL[o]}</option>)}</select>
      <div className="flex gap-2">{needsValue && <Input value={text} placeholder="Value" onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />}<Button type="button" size="sm" variant="outline" disabled={!key || values.length >= 10 || (needsValue && !text.trim())} onClick={add}>Add</Button></div>
      {values.length > 0 && <div className="flex flex-wrap gap-1">{values.map((v, i) => <Badge key={`${v.key}-${i}`} variant="secondary" className="gap-1">{label(v.key)} {OP_LABEL[v.op]}{v.value ? ` "${v.value}"` : ''}<button type="button" aria-label="Remove filter" onClick={() => onChange(values.filter((_, j) => j !== i))}><X className="size-3" /></button></Badge>)}</div>}
    </div>
  );
}

const arr = (v: string[]) => (v.length ? v : undefined);
function toFilters(d: Draft): PeopleFilters {
  const ranges = SIZES.filter(([label]) => d.sizes.includes(label));
  const min = d.empMin.trim() ? Number(d.empMin) : ranges.length ? Math.min(...ranges.map(r => r[1])) : null;
  const max = d.empMax.trim() ? Number(d.empMax) : ranges.length && ranges.every(r => r[2] !== null) ? Math.max(...ranges.map(r => r[2]!)) : null;
  const li = Object.entries(d.li);
  return {
    q: d.q || undefined, names: arr(d.names), titles: arr(d.titles), titles_not: arr(d.titles_not), seniority: arr(d.seniority), seniority_not: arr(d.seniority_not),
    departments: arr(d.departments), departments_not: arr(d.departments_not), locations: arr(d.locations), locations_not: arr(d.locations_not),
    companies: arr(d.companies), companies_not: arr(d.companies_not), industries: arr(d.industries), industries_not: arr(d.industries_not),
    keywords: arr(d.keywords), keywords_not: arr(d.keywords_not), email_status: arr(d.email_status),
    employees_min: Number.isFinite(min) ? min : null, employees_max: Number.isFinite(max) ? max : null,
    email: d.email, phone: d.phone, linkedin: d.linkedin, custom: d.custom.length ? d.custom : undefined, sources: arr(d.sources), updated_days: d.updated_days,
    not_connected_to: arr(li.filter(([, m]) => m === 'not').map(([id]) => id)), connected_to: arr(li.filter(([, m]) => m === 'only').map(([id]) => id)),
    not_prospect: d.not_prospect || undefined,
  };
}

const ago = (d: string | null) => { if (!d) return ''; const m = Math.round((Date.now() - new Date(d).getTime()) / 60000); return m < 60 ? `${Math.max(1, m)} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };

/** Exclude (or keep only) people already connected to your LinkedIn accounts, using each account's synced connection list. */
function LinkedinConnectionsFilter({ value, onChange }: { value: Draft['li']; onChange: (v: Draft['li']) => void }) {
  const list = useServerFn(listConnectionAccounts), sync = useServerFn(syncLinkedinConnections);
  const qc = useQueryClient();
  const { data: accounts, isPending } = useQuery({ queryKey: ['li-connection-accounts'], queryFn: () => list(), refetchInterval: q => (q.state.data?.some(a => a.sync && ['queued', 'syncing'].includes(a.sync.status)) ? 4000 : false) });
  const [busy, setBusy] = useState<string | null>(null);
  if (isPending) return <p className="text-xs text-muted-foreground">Loading accounts…</p>;
  if (!accounts?.length) return <p className="text-xs text-muted-foreground">Connect a LinkedIn account in Settings → Channels to use this filter.</p>;
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">Sourcing leads for one teammate? Exclude the connections of your other teammates, so nobody gets a request from someone they already know. Connections are read from each LinkedIn account and refresh daily.</p>
      {accounts.map(a => {
        const s = a.sync, running = !!s && ['queued', 'syncing'].includes(s.status), ready = !!s && (s.status === 'done' || (s.total ?? 0) > 0 || (s.status === 'error' && !!s.last_synced_at));
        const mode = value[a.id];
        const startSync = async () => { setBusy(a.id); try { await sync({ data: { accountId: a.id } }); } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); void qc.invalidateQueries({ queryKey: ['li-connection-accounts'] }); } };
        // Choosing a filter on an account that was never synced starts its sync; results update once it finishes.
        const set = (m: 'not' | 'only' | undefined) => { const n = { ...value }; if (m) n[a.id] = m; else delete n[a.id]; onChange(n); if (m && !s && a.status === 'ok') void startSync(); };
        return (
          <div key={a.id} className="space-y-2 rounded-lg border p-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0"><p className="truncate text-sm font-medium">{a.name || 'LinkedIn account'}</p>
                <p className="text-xs text-muted-foreground">{!s ? 'Connections not synced yet' : running ? `Reading connections… ${fmt(s.synced_count)} so far` : s.status === 'error' ? `Sync failed: ${s.last_error ?? 'unknown error'}` : `${fmt(s.total ?? s.synced_count)} connections · ${ago(s.last_synced_at)}`}</p></div>
              <Button type="button" size="sm" variant="outline" disabled={running || busy === a.id || a.status !== 'ok'} title={a.status !== 'ok' ? 'This account needs reconnecting' : undefined} onClick={() => void startSync()}>
                <RefreshCw className={`size-3.5 ${running || busy === a.id ? 'animate-spin' : ''}`} />{s ? 'Refresh' : 'Sync'}
              </Button>
            </div>
            <div className="inline-flex w-full rounded-md border p-0.5" role="group" aria-label={`Connection filter for ${a.name ?? 'account'}`}>
              {([['Include all', undefined], ['Exclude connections', 'not'], ['Only connections', 'only']] as const).map(([l, m]) => <button key={l} type="button" disabled={!!m && !ready && a.status !== 'ok'} aria-pressed={mode === m} onClick={() => set(m)} className={`flex-1 rounded px-2 py-1 text-xs disabled:opacity-40 ${mode === m ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}>{l}</button>)}
            </div>
            {mode && <p className="text-xs text-primary">{mode === 'not' ? `Leaving out everyone already connected with ${a.name || 'this account'}` : `Showing only people connected with ${a.name || 'this account'}`}{running || !ready ? ' (applies fully once the sync finishes)' : ''}</p>}
          </div>
        );
      })}
    </div>
  );
}

const BULK_SIZES = [100, 500, 1000, 2500, 5000];

/**
 * Saves everyone matching the current filters (up to the chosen number) to prospects and a list.
 * The matching people are collected first, then saved 200 at a time; the tab has to stay open while it runs.
 */
function SaveMatchingDialog({ open, onOpenChange, total, capped, filters, sort, defaultList, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; total: number; capped: boolean; filters: PeopleFilters; sort: Sort; defaultList: string; onDone: () => void }) {
  const collect = useServerFn(collectPeopleIds), save = useServerFn(savePeopleToProspects);
  const max = Math.min(10000, total);
  const [count, setCount] = useState('');
  const [list, setList] = useState('');
  const [phase, setPhase] = useState<null | { step: 'collect' | 'save'; done: number; of: number; created: number; existing: number }>(null);
  const stop = useRef(false);
  useEffect(() => { if (open) { setList(defaultList); setCount(String(Math.min(max, 500))); setPhase(null); stop.current = false; } }, [open, defaultList, max]);
  const n = Math.max(0, Math.min(max, Number(count) || 0));
  const running = !!phase;
  const run = async () => {
    stop.current = false;
    try {
      const ids: string[] = [];
      setPhase({ step: 'collect', done: 0, of: n, created: 0, existing: 0 });
      while (ids.length < n && !stop.current) {
        const { ids: got } = await collect({ data: { filters, sort, offset: ids.length, limit: Math.min(1000, n - ids.length) } });
        ids.push(...got);
        setPhase(p => p && { ...p, done: ids.length });
        if (got.length < Math.min(1000, n - ids.length + got.length)) break;
      }
      const unique = [...new Set(ids)];
      let created = 0, existing = 0, done = 0;
      setPhase({ step: 'save', done: 0, of: unique.length, created, existing });
      for (let i = 0; i < unique.length && !stop.current; i += 200) {
        const r = await save({ data: { ids: unique.slice(i, i + 200), ...(list.trim() ? { listName: list.trim() } : {}) } });
        created += r.created; existing += r.existing; done = Math.min(unique.length, i + 200);
        setPhase({ step: 'save', done, of: unique.length, created, existing });
      }
      toast.success(`${stop.current ? 'Stopped. ' : ''}${fmt(created)} added to prospects${existing ? `, ${fmt(existing)} already there` : ''}${list.trim() ? ` · list "${list.trim()}"` : ''}`);
      onDone(); onOpenChange(false);
    } catch (e) { toast.error((e as Error).message); } finally { setPhase(null); }
  };
  const pct = phase ? Math.round((phase.done / Math.max(1, phase.of)) * 100) : 0;
  return (
    <Dialog open={open} onOpenChange={o => { if (!running) onOpenChange(o); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Save matching people to a list</DialogTitle>
          <DialogDescription>{capped ? 'More than 10,000 people match' : `${fmt(total)} people match`} these filters. They're added to your prospects in this workspace and to the list, in the current sort order.{capped ? ' Up to 10,000 can be saved at a time — narrow the filters or save again with "Hide people already in my prospects" on.' : ''}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <p className="text-sm font-medium">How many</p>
            <div className="flex flex-wrap gap-1.5">{[...BULK_SIZES.filter(x => x < max), max].map(x => <button key={x} type="button" disabled={running} aria-pressed={n === x} onClick={() => setCount(String(x))} className={`rounded-md border px-2.5 py-1 text-sm ${n === x ? 'border-primary bg-primary text-primary-foreground' : 'hover:border-primary'}`}>{x === max ? `All ${fmt(max)}` : fmt(x)}</button>)}</div>
            <Input inputMode="numeric" aria-label="Number of people" disabled={running} value={count} onChange={e => setCount(e.target.value.replace(/\D/g, ''))} placeholder="Or type a number" />
          </div>
          <div className="space-y-1"><p className="text-sm font-medium">List</p><Input aria-label="List name" disabled={running} value={list} onChange={e => setList(e.target.value)} placeholder="e.g. Padma – Maharashtra founders" /><p className="text-xs text-muted-foreground">An existing list with this name gets the new people added; otherwise a new list is created.</p></div>
          {phase && <div className="space-y-1.5"><Progress value={pct} /><p className="text-xs text-muted-foreground">{phase.step === 'collect' ? `Finding people… ${fmt(phase.done)} of ${fmt(phase.of)}` : `Saving… ${fmt(phase.done)} of ${fmt(phase.of)} · ${fmt(phase.created)} new, ${fmt(phase.existing)} already in prospects`} · keep this tab open</p></div>}
        </div>
        <DialogFooter>
          {running ? <Button variant="outline" onClick={() => { stop.current = true; }}>Stop</Button> : <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>}
          <Button disabled={running || n < 1 || !list.trim()} onClick={() => void run()}>{running ? 'Saving…' : `Save ${fmt(n)} to "${list.trim() || 'list'}"`}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FindPeople() {
  const { data: isAdmin, isPending: checking } = useQuery({ queryKey: ['platform-admin-access'], queryFn: async () => { const { data, error } = await supabase.rpc('is_platform_admin'); if (error) throw error; return !!data; } });
  const search = useServerFn(searchPeopleDb), save = useServerFn(savePeopleToProspects), attrsFn = useServerFn(listPeopleAttributes), sourcesFn = useServerFn(listPeopleSources), accountsFn = useServerFn(listConnectionAccounts);
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [sort, setSort] = useState<Sort>('default');
  const filters = useMemo(() => toFilters(draft), [draft]);
  const { data, isFetching, error } = useQuery({ queryKey: ['people-search', filters, page, pageSize, sort], queryFn: () => search({ data: { filters, page, pageSize, sort } }), enabled: !!isAdmin, placeholderData: keepPreviousData, retry: false });
  const { data: attrs = [] } = useQuery({ queryKey: ['people-attributes'], queryFn: () => attrsFn(), enabled: !!isAdmin, staleTime: 5 * 60_000 });
  const { data: sources } = useQuery({ queryKey: ['people-sources'], queryFn: () => sourcesFn(), enabled: !!isAdmin, staleTime: 60_000 });
  const { data: accounts = [] } = useQuery({ queryKey: ['li-connection-accounts'], queryFn: () => accountsFn(), enabled: !!isAdmin });
  const accountName = (id: string) => accounts.find(a => a.id === id)?.name || 'your account';
  const attrLabel = (k: string) => attrs.find(a => a.key === k)?.label ?? k.replace(/_/g, ' ');
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [listName, setListName] = useState('');
  const [busy, setBusy] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  // Typing in the search box waits for a pause before searching.
  const [qText, setQText] = useState('');
  useEffect(() => { const t = setTimeout(() => { if (qText !== draft.q) { setDraft(d => ({ ...d, q: qText })); setPage(1); } }, 400); return () => clearTimeout(t); }, [qText, draft.q]);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => { setDraft(d => ({ ...d, [k]: v })); setPage(1); setSelected(new Set()); };
  const n = (...k: (keyof Draft)[]) => k.reduce((t, x) => { const v = draft[x]; return t + (Array.isArray(v) ? v.length : v ? 1 : 0); }, 0);
  const counts = {
    li: Object.keys(draft.li).length + (draft.not_prospect ? 1 : 0), name: n('names'), titles: n('titles', 'titles_not'), seniority: n('seniority', 'seniority_not'), departments: n('departments', 'departments_not'),
    locations: n('locations', 'locations_not'), companies: n('companies', 'companies_not'), industries: n('industries', 'industries_not'), keywords: n('keywords', 'keywords_not'),
    employees: draft.sizes.length + (draft.empMin ? 1 : 0) + (draft.empMax ? 1 : 0), contact: n('email', 'phone', 'linkedin', 'email_status'), custom: draft.custom.length, sources: draft.sources.length, updated: draft.updated_days ? 1 : 0,
  };
  const active = Object.values(counts).reduce((a, b) => a + b, 0) + (draft.q ? 1 : 0);
  const reset = () => { setDraft(EMPTY); setQText(''); setPage(1); setSelected(new Set()); };

  if (checking) return <p className="p-6">Loading…</p>;
  if (!isAdmin) return <div className="space-y-4"><PageHeader title="Find people" /><p className="text-sm text-muted-foreground">The people database is only available to platform administrators.</p></div>;

  const rows = data?.rows ?? [];
  const totalPages = Math.max(1, Math.min(1000, Math.ceil((data?.total ?? 0) / pageSize)));
  const saveSelected = async (ids: string[]) => {
    setBusy(true);
    try {
      const r = await save({ data: { ids, ...(listName.trim() ? { listName: listName.trim() } : {}) } });
      toast.success(`${r.created} added to prospects${r.existing ? `, ${r.existing} already there` : ''}${listName.trim() ? ` · list "${listName.trim()}"` : ''}`);
      setSelected(new Set()); void qc.invalidateQueries({ queryKey: ['people-search'] }); void qc.invalidateQueries({ queryKey: ['contacts'] });
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const sel = 'h-9 rounded-md border border-input bg-background px-2 text-sm';

  return (
    <div className="space-y-4">
      <PageHeader title="Find people" subtitle="Search your internal people database and save the right people as prospects." />
      <SaveMatchingDialog open={bulkOpen} onOpenChange={setBulkOpen} total={data?.total ?? 0} capped={!!data?.capped} filters={filters} sort={sort} defaultList={listName} onDone={() => { setSelected(new Set()); void qc.invalidateQueries({ queryKey: ['people-search'] }); void qc.invalidateQueries({ queryKey: ['contacts'] }); }} />
      <div className="grid gap-4 lg:grid-cols-[20rem_1fr]">
        <aside className="self-start overflow-hidden rounded-xl border bg-card">
          <div className="flex items-center justify-between border-b px-4 py-3"><span className="text-sm font-semibold">Filters{active ? ` (${active})` : ''}</span>{active > 0 && <button type="button" className="text-xs text-primary hover:underline" onClick={reset}>Clear all</button>}</div>
          <Section title="Exclude teammates' LinkedIn connections" count={counts.li} defaultOpen hint="Skip people already connected with a teammate">
            <LinkedinConnectionsFilter value={draft.li} onChange={v => set('li', v)} />
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={draft.not_prospect} onCheckedChange={v => set('not_prospect', v === true)} />Hide people already in my prospects</label>
          </Section>
          <Section title="Name" count={counts.name}><Chips values={draft.names} onChange={v => set('names', v)} placeholder="Person's name" /></Section>
          <Section title="Job titles" count={counts.titles}><IncludeExclude inc={draft.titles} exc={draft.titles_not} onInc={v => set('titles', v)} onExc={v => set('titles_not', v)} placeholder="e.g. Founder, Head of Sales" fallback={['Founder', 'Co-Founder', 'CEO', 'CTO', 'Director', 'Head of Sales', 'Marketing Manager']} /></Section>
          <Section title="Seniority" count={counts.seniority}><IncludeExclude inc={draft.seniority} exc={draft.seniority_not} onInc={v => set('seniority', v)} onExc={v => set('seniority_not', v)} placeholder="Add seniority" facet="seniority" fallback={SENIORITY} /></Section>
          <Section title="Department" count={counts.departments}><IncludeExclude inc={draft.departments} exc={draft.departments_not} onInc={v => set('departments', v)} onExc={v => set('departments_not', v)} placeholder="Add department" facet="department" fallback={DEPARTMENTS} /></Section>
          <Section title="Location" count={counts.locations}><IncludeExclude inc={draft.locations} exc={draft.locations_not} onInc={v => set('locations', v)} onExc={v => set('locations_not', v)} placeholder="City, state or country" facet="state" fallback={['India', 'Maharashtra', 'Karnataka', 'Tamil Nadu', 'Delhi']} /></Section>
          <Section title="Company" count={counts.companies}><IncludeExclude inc={draft.companies} exc={draft.companies_not} onInc={v => set('companies', v)} onExc={v => set('companies_not', v)} placeholder="Company name or website" excludeLabel="Exclude companies (e.g. customers, competitors)" /></Section>
          <Section title="Industry" count={counts.industries}><IncludeExclude inc={draft.industries} exc={draft.industries_not} onInc={v => set('industries', v)} onExc={v => set('industries_not', v)} placeholder="e.g. Software, Retail" facet="industry" /></Section>
          <Section title="# Employees" count={counts.employees}>
            <div className="grid grid-cols-2 gap-1">{SIZES.map(([label]) => <label key={label} className="flex items-center gap-2 text-sm"><Checkbox checked={draft.sizes.includes(label)} onCheckedChange={v => set('sizes', v === true ? [...draft.sizes, label] : draft.sizes.filter(s => s !== label))} />{label}</label>)}</div>
            <div className="flex items-center gap-2 text-sm"><Input inputMode="numeric" aria-label="Minimum employees" placeholder="Min" value={draft.empMin} onChange={e => set('empMin', e.target.value.replace(/\D/g, ''))} />–<Input inputMode="numeric" aria-label="Maximum employees" placeholder="Max" value={draft.empMax} onChange={e => set('empMax', e.target.value.replace(/\D/g, ''))} /></div>
            <p className="text-xs text-muted-foreground">A custom min/max overrides the ranges above.</p>
          </Section>
          <Section title="Keywords" count={counts.keywords}><IncludeExclude inc={draft.keywords} exc={draft.keywords_not} onInc={v => set('keywords', v)} onExc={v => set('keywords_not', v)} placeholder="e.g. SaaS, D2C, Shopify" /></Section>
          <Section title="Contact details" count={counts.contact}>
            <Presence3 label="Email" value={draft.email} onChange={v => set('email', v)} />
            <Presence3 label="Phone" value={draft.phone} onChange={v => set('phone', v)} />
            <Presence3 label="LinkedIn profile" value={draft.linkedin} onChange={v => set('linkedin', v)} />
            <EmailStatus values={draft.email_status} onChange={v => set('email_status', v)} />
          </Section>
          <Section title="Custom attributes" count={counts.custom}><CustomFilter attrs={attrs} values={draft.custom} onChange={v => set('custom', v)} /></Section>
          <Section title="Source" count={counts.sources}>
            {(sources?.sources ?? []).length === 0 ? <p className="text-xs text-muted-foreground">No sources yet.</p> : (sources?.sources ?? []).map(s => <label key={s.id} className="flex items-center gap-2 text-sm"><Checkbox checked={draft.sources.includes(s.id)} onCheckedChange={v => set('sources', v === true ? [...draft.sources, s.id] : draft.sources.filter(x => x !== s.id))} /><span className="truncate">{s.name}</span><span className="ml-auto text-xs text-muted-foreground">{fmt(s.imported_rows)}</span></label>)}
          </Section>
          <Section title="Updated in the database" count={counts.updated}>
            <select aria-label="Updated within" className={`${sel} w-full`} value={draft.updated_days ?? ''} onChange={e => set('updated_days', e.target.value ? Number(e.target.value) : null)}>
              <option value="">Any time</option><option value="1">Last 24 hours</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option>
            </select>
          </Section>
        </aside>

        <section className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[14rem] flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" placeholder="Search name, title, company, website or email" value={qText} onChange={e => setQText(e.target.value)} aria-label="Search people" /></div>
            <Input className="w-48" placeholder="Also add to list (optional)" value={listName} onChange={e => setListName(e.target.value)} aria-label="List name" />
            <Button variant="outline" disabled={!data?.total || busy} onClick={() => setBulkOpen(true)}>Save all matching…</Button>
            <Button disabled={!selected.size || busy} onClick={() => void saveSelected([...selected])}>{busy ? 'Saving…' : `Save ${selected.size || ''} selected`}</Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            <span>{data ? `${data.capped ? '10,000+' : fmt(data.total)} people${active ? ' match' : ''}` : 'Searching…'}{isFetching && data ? ' · updating…' : ''}{selected.size ? ` · ${selected.size} selected` : ''}{data && data.total > rows.length ? <button type="button" className="ml-2 text-primary hover:underline" onClick={() => setBulkOpen(true)}>Select all {data.capped ? '10,000+' : fmt(data.total)} matching</button> : null}</span>
            <span className="flex flex-wrap items-center gap-2">
              <select aria-label="Sort" className={sel} value={sort} onChange={e => { setSort(e.target.value as Sort); setPage(1); }}>{(Object.keys(SORT_LABEL) as Sort[]).map(k => <option key={k} value={k}>{SORT_LABEL[k]}</option>)}</select>
              <select aria-label="Rows per page" className={sel} value={pageSize} onChange={e => { setPageSize(Number(e.target.value)); setPage(1); }}>{[25, 50, 100].map(x => <option key={x} value={x}>{x} per page</option>)}</select>
              <span className="flex items-center gap-1">Page {page} of {fmt(totalPages)}{data?.capped ? '+' : ''}<Button size="icon" variant="ghost" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(p => p - 1)}><ChevronLeft className="size-4" /></Button><Button size="icon" variant="ghost" aria-label="Next page" disabled={page >= totalPages && !(data?.capped && rows.length === pageSize)} onClick={() => setPage(p => p + 1)}><ChevronRight className="size-4" /></Button></span>
            </span>
          </div>
          {error ? <p className="rounded-xl border bg-card p-6 text-sm text-destructive">{(error as Error).message}</p> : rows.length === 0 && data ? (
            <div className="rounded-xl border bg-card p-10 text-center">
              <p className="font-medium">{data.total === 0 && !active ? 'Your people database is empty' : 'No one matches these filters'}</p>
              <p className="mt-1 text-sm text-muted-foreground">{data.total === 0 && !active ? 'Connect a Google Sheet or upload an export to start searching.' : 'Try removing a filter or using a broader title.'}</p>
              <div className="mt-4 flex justify-center gap-2">{active > 0 && <Button variant="outline" onClick={reset}>Reset filters</Button>}<Button asChild><Link to="/platform-admin" search={{ tab: 'people' }}>Manage people data</Link></Button></div>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border bg-card"><table className="w-full min-w-[900px] text-left text-sm">
              <thead className="text-xs text-muted-foreground"><tr>
                <th className="w-10 p-3"><Checkbox aria-label="Select page" checked={rows.length > 0 && rows.every(r => selected.has(r.id))} onCheckedChange={v => setSelected(v === true ? new Set([...selected, ...rows.map(r => r.id)]) : new Set([...selected].filter(id => !rows.some(r => r.id === id))))} /></th>
                {['Name', 'Title', 'Company', 'Location', 'Employees', 'Email', 'Phone', ''].map(h => <th key={h} className="p-3 font-medium">{h}</th>)}
              </tr></thead>
              <tbody>{rows.map(p => { const extra = Object.entries((p.extra ?? {}) as Record<string, string>); return [
                <tr key={p.id} className="border-t align-top hover:bg-muted/30">
                  <td className="p-3"><Checkbox aria-label={`Select ${p.full_name ?? ''}`} checked={selected.has(p.id)} onCheckedChange={v => { const s = new Set(selected); if (v === true) s.add(p.id); else s.delete(p.id); setSelected(s); }} /></td>
                  <td className="p-3"><div className="flex items-center gap-1.5 font-medium">{p.full_name ?? '—'}{p.linkedin_url && <a href={p.linkedin_url} target="_blank" rel="noreferrer" aria-label="LinkedIn profile" className="text-[#0a66c2]"><Linkedin className="size-3.5" /></a>}</div>
                    {p.seniority && <p className="text-xs text-muted-foreground">{p.seniority}{p.department ? ` · ${p.department}` : ''}</p>}
                    {p.connected_by.length > 0 && <Badge variant="outline" className="mt-1 text-[11px]">1st · {p.connected_by.map(accountName).join(', ')}</Badge>}
                  </td>
                  <td className="max-w-[14rem] p-3">{p.title ?? '—'}</td>
                  <td className="p-3"><p>{p.company_name ?? '—'}</p>{(p.company_domain || p.industry) && <p className="text-xs text-muted-foreground">{[p.company_domain, p.industry].filter(Boolean).join(' · ')}</p>}</td>
                  <td className="p-3 text-muted-foreground">{[p.city, p.state, p.country].filter(Boolean).join(', ') || '—'}</td>
                  <td className="p-3 tabular-nums">{p.employees?.toLocaleString('en-IN') ?? '—'}</td>
                  <td className="p-3">{p.email ? <><p className="break-all">{p.email}</p>{p.email_status && <p className="text-xs text-muted-foreground">{p.email_status}</p>}</> : '—'}</td>
                  <td className="p-3 whitespace-nowrap">{p.phone ?? '—'}</td>
                  <td className="p-3 text-right"><div className="flex justify-end gap-1">{extra.length > 0 && <Button size="sm" variant="ghost" aria-expanded={openRow === p.id} onClick={() => setOpenRow(openRow === p.id ? null : p.id)}>{openRow === p.id ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}{extra.length} more</Button>}{p.saved ? <Badge variant="outline">Saved</Badge> : <Button size="sm" variant="outline" disabled={busy} onClick={() => void saveSelected([p.id])}>Save</Button>}</div></td>
                </tr>,
                openRow === p.id && extra.length > 0 ? <tr key={`${p.id}-more`} className="bg-muted/30"><td /><td colSpan={8} className="p-3"><dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">{extra.map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-xs text-muted-foreground">{attrLabel(k)}</dt><dd className="break-words">{/^https?:\/\//.test(v) ? <a href={v} target="_blank" rel="noreferrer" className="text-primary hover:underline">{v}</a> : v}</dd></div>)}</dl></td></tr> : null,
              ]; })}
              </tbody>
            </table></div>
          )}
        </section>
      </div>
    </div>
  );
}

function EmailStatus({ values, onChange }: { values: string[]; onChange: (v: string[]) => void }) {
  const facets = useFacets('email_status', ['Verified', 'Unverified', 'Guessed']);
  return (
    <div className="space-y-1 pt-1"><p className="text-xs font-medium text-muted-foreground">Email status</p>
      <div className="flex flex-wrap gap-1">{facets.slice(0, 8).map(f => { const on = values.includes(f.value); return <button key={f.value} type="button" aria-pressed={on} onClick={() => onChange(on ? values.filter(v => v !== f.value) : [...values, f.value])} className={`rounded-full border px-2 py-0.5 text-xs ${on ? 'border-primary bg-primary text-primary-foreground' : 'text-muted-foreground hover:border-primary'}`}>{f.value}</button>; })}</div>
    </div>
  );
}
