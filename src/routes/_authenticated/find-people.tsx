import { createFileRoute, Link } from '@tanstack/react-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Linkedin, Search, X } from 'lucide-react';
import { PageHeader } from '@/components/crm/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { supabase } from '@/integrations/supabase/client';
import { listPeopleAttributes, savePeopleToProspects, searchPeopleDb } from '@/lib/people-db.functions';
import type { PeopleFilters } from '@/lib/people-db';

export const Route = createFileRoute('/_authenticated/find-people')({ head: () => ({ meta: [{ title: 'Find people — RevoLogic' }] }), component: FindPeople });

const SENIORITY = ['Owner', 'Founder', 'C suite', 'Partner', 'VP', 'Head', 'Director', 'Manager', 'Senior', 'Entry', 'Intern'];
const DEPARTMENTS = ['Sales', 'Marketing', 'Engineering', 'Operations', 'Finance', 'Human Resources', 'Information Technology', 'Product', 'Design', 'Customer Success', 'Legal', 'Consulting'];
const SIZES: [string, number, number | null][] = [['1-10', 1, 10], ['11-50', 11, 50], ['51-200', 51, 200], ['201-500', 201, 500], ['501-1,000', 501, 1000], ['1,001-5,000', 1001, 5000], ['5,001-10,000', 5001, 10000], ['10,001+', 10001, null]];

function Section({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-b">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium hover:bg-muted/40">
        <span>{title}{count ? <Badge variant="secondary" className="ml-2">{count}</Badge> : null}</span><ChevronDown className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="space-y-2 px-4 pb-4">{children}</div>}
    </div>
  );
}

/** Type a value and press Enter to add it; values in one filter match any of them. */
function Chips({ values, onChange, placeholder, suggestions }: { values: string[]; onChange: (v: string[]) => void; placeholder: string; suggestions?: string[] }) {
  const [text, setText] = useState('');
  const add = (v: string) => { const t = v.trim(); if (t && !values.some(x => x.toLowerCase() === t.toLowerCase())) onChange([...values, t]); setText(''); };
  return (
    <div className="space-y-2">
      <Input value={text} placeholder={placeholder} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(text); } }} onBlur={() => text && add(text)} />
      {values.length > 0 && <div className="flex flex-wrap gap-1">{values.map(v => <Badge key={v} variant="secondary" className="gap-1">{v}<button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(values.filter(x => x !== v))}><X className="size-3" /></button></Badge>)}</div>}
      {suggestions && <div className="flex flex-wrap gap-1">{suggestions.filter(s => !values.includes(s)).map(s => <button key={s} type="button" onClick={() => add(s)} className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground hover:border-primary hover:text-foreground">+ {s}</button>)}</div>}
    </div>
  );
}

type Draft = { q: string; titles: string[]; seniority: string[]; departments: string[]; locations: string[]; companies: string[]; industries: string[]; keywords: string[]; sizes: string[]; hasEmail: boolean; hasPhone: boolean; custom: { key: string; value: string }[] };
const EMPTY: Draft = { q: '', titles: [], seniority: [], departments: [], locations: [], companies: [], industries: [], keywords: [], sizes: [], hasEmail: false, hasPhone: false, custom: [] };

/** Filter on custom attributes from the imported sheets: "contains" a value, or just "has a value". */
function CustomFilter({ attrs, values, onChange }: { attrs: { key: string; label: string }[]; values: Draft['custom']; onChange: (v: Draft['custom']) => void }) {
  const [key, setKey] = useState('');
  const [text, setText] = useState('');
  const label = (k: string) => attrs.find(a => a.key === k)?.label ?? k;
  if (!attrs.length) return <p className="text-xs text-muted-foreground">No custom attributes yet. Keep extra columns as custom attributes when you import.</p>;
  const add = () => { if (!key || values.length >= 10) return; onChange([...values, { key, value: text.trim() }]); setText(''); };
  return (
    <div className="space-y-2">
      <select aria-label="Custom attribute" className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" value={key} onChange={e => setKey(e.target.value)}>
        <option value="">Choose an attribute</option>{attrs.map(a => <option key={a.key} value={a.key}>{a.label}</option>)}
      </select>
      <div className="flex gap-2"><Input value={text} placeholder="Contains (empty = has any value)" onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} /><Button type="button" size="sm" variant="outline" disabled={!key || values.length >= 10} onClick={add}>Add</Button></div>
      {values.length > 0 && <div className="flex flex-wrap gap-1">{values.map((v, i) => <Badge key={`${v.key}-${i}`} variant="secondary" className="gap-1">{label(v.key)}: {v.value || 'has value'}<button type="button" aria-label="Remove filter" onClick={() => onChange(values.filter((_, j) => j !== i))}><X className="size-3" /></button></Badge>)}</div>}
    </div>
  );
}

function toFilters(d: Draft): PeopleFilters {
  const ranges = SIZES.filter(([label]) => d.sizes.includes(label));
  return {
    q: d.q || undefined, titles: d.titles, seniority: d.seniority, departments: d.departments, locations: d.locations, companies: d.companies, industries: d.industries, keywords: d.keywords,
    employeesMin: ranges.length ? Math.min(...ranges.map(r => r[1])) : null, employeesMax: ranges.length && ranges.every(r => r[2] !== null) ? Math.max(...ranges.map(r => r[2]!)) : null,
    hasEmail: d.hasEmail || undefined, hasPhone: d.hasPhone || undefined, custom: d.custom.length ? d.custom : undefined,
  };
}

function FindPeople() {
  const { data: isAdmin, isPending: checking } = useQuery({ queryKey: ['platform-admin-access'], queryFn: async () => { const { data, error } = await supabase.rpc('is_platform_admin'); if (error) throw error; return !!data; } });
  const search = useServerFn(searchPeopleDb), save = useServerFn(savePeopleToProspects), attrsFn = useServerFn(listPeopleAttributes);
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const filters = useMemo(() => toFilters(draft), [draft]);
  const { data, isFetching, error } = useQuery({ queryKey: ['people-search', filters, page], queryFn: () => search({ data: { filters, page, pageSize } }), enabled: !!isAdmin, placeholderData: keepPreviousData, retry: false });
  const { data: attrs = [] } = useQuery({ queryKey: ['people-attributes'], queryFn: () => attrsFn(), enabled: !!isAdmin, staleTime: 5 * 60_000 });
  const attrLabel = (k: string) => attrs.find(a => a.key === k)?.label ?? k.replace(/_/g, ' ');
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [listName, setListName] = useState('');
  const [busy, setBusy] = useState(false);
  // Typing in the search box waits for a pause before searching.
  const [qText, setQText] = useState('');
  useEffect(() => { const t = setTimeout(() => { if (qText !== draft.q) { setDraft(d => ({ ...d, q: qText })); setPage(1); } }, 400); return () => clearTimeout(t); }, [qText, draft.q]);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => { setDraft(d => ({ ...d, [k]: v })); setPage(1); setSelected(new Set()); };
  const active = Object.entries(draft).filter(([k, v]) => k !== 'q' && (Array.isArray(v) ? v.length : v)).length + (draft.q ? 1 : 0);

  if (checking) return <p className="p-6">Loading…</p>;
  if (!isAdmin) return <div className="space-y-4"><PageHeader title="Find people" /><p className="text-sm text-muted-foreground">The people database is only available to platform administrators.</p></div>;

  const rows = data?.rows ?? [];
  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / pageSize));
  const saveSelected = async (ids: string[]) => {
    setBusy(true);
    try {
      const r = await save({ data: { ids, ...(listName.trim() ? { listName: listName.trim() } : {}) } });
      toast.success(`${r.created} added to prospects${r.existing ? `, ${r.existing} already there` : ''}${listName.trim() ? ` · list "${listName.trim()}"` : ''}`);
      setSelected(new Set()); void qc.invalidateQueries({ queryKey: ['people-search'] }); void qc.invalidateQueries({ queryKey: ['contacts'] });
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Find people" subtitle="Search your internal people database and save the right people as prospects." />
      <div className="grid gap-4 lg:grid-cols-[18rem_1fr]">
        <aside className="self-start overflow-hidden rounded-xl border bg-card">
          <div className="flex items-center justify-between border-b px-4 py-3"><span className="text-sm font-semibold">Filters{active ? ` (${active})` : ''}</span>{active > 0 && <button type="button" className="text-xs text-primary hover:underline" onClick={() => { setDraft(EMPTY); setQText(''); setPage(1); }}>Clear all</button>}</div>
          <Section title="Job titles" count={draft.titles.length}><Chips values={draft.titles} onChange={v => set('titles', v)} placeholder="e.g. Founder, Head of Sales" /></Section>
          <Section title="Seniority" count={draft.seniority.length}><Chips values={draft.seniority} onChange={v => set('seniority', v)} placeholder="Add seniority" suggestions={SENIORITY} /></Section>
          <Section title="Department" count={draft.departments.length}><Chips values={draft.departments} onChange={v => set('departments', v)} placeholder="Add department" suggestions={DEPARTMENTS} /></Section>
          <Section title="Location" count={draft.locations.length}><Chips values={draft.locations} onChange={v => set('locations', v)} placeholder="City, state or country" suggestions={['India', 'Bengaluru', 'Chennai', 'Mumbai', 'Delhi']} /></Section>
          <Section title="Company" count={draft.companies.length}><Chips values={draft.companies} onChange={v => set('companies', v)} placeholder="Company name or website" /></Section>
          <Section title="Industry" count={draft.industries.length}><Chips values={draft.industries} onChange={v => set('industries', v)} placeholder="e.g. Software, Retail" /></Section>
          <Section title="# Employees" count={draft.sizes.length}>
            {SIZES.map(([label]) => <label key={label} className="flex items-center gap-2 text-sm"><Checkbox checked={draft.sizes.includes(label)} onCheckedChange={v => set('sizes', v === true ? [...draft.sizes, label] : draft.sizes.filter(s => s !== label))} />{label}</label>)}
          </Section>
          <Section title="Keywords" count={draft.keywords.length}><Chips values={draft.keywords} onChange={v => set('keywords', v)} placeholder="e.g. SaaS, D2C, Shopify" /></Section>
          <Section title="Custom attributes" count={draft.custom.length}><CustomFilter attrs={attrs} values={draft.custom} onChange={v => set('custom', v)} /></Section>
          <Section title="Contact details" count={(draft.hasEmail ? 1 : 0) + (draft.hasPhone ? 1 : 0)}>
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={draft.hasEmail} onCheckedChange={v => set('hasEmail', v === true)} />Has email</label>
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={draft.hasPhone} onCheckedChange={v => set('hasPhone', v === true)} />Has phone</label>
          </Section>
        </aside>

        <section className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[14rem] flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" placeholder="Search name, title, company or email" value={qText} onChange={e => setQText(e.target.value)} aria-label="Search people" /></div>
            <Input className="w-48" placeholder="Also add to list (optional)" value={listName} onChange={e => setListName(e.target.value)} aria-label="List name" />
            <Button disabled={!selected.size || busy} onClick={() => void saveSelected([...selected])}>{busy ? 'Saving…' : `Save ${selected.size || ''} to prospects`}</Button>
          </div>
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span>{data ? `${data.total.toLocaleString('en-IN')} people${active ? ' match' : ''}` : 'Searching…'}{isFetching && data ? ' · updating…' : ''}</span>
            <span className="flex items-center gap-1">Page {page} of {totalPages.toLocaleString('en-IN')}<Button size="icon" variant="ghost" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(p => p - 1)}><ChevronLeft className="size-4" /></Button><Button size="icon" variant="ghost" aria-label="Next page" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}><ChevronRight className="size-4" /></Button></span>
          </div>
          {error ? <p className="rounded-xl border bg-card p-6 text-sm text-destructive">{(error as Error).message}</p> : rows.length === 0 && data ? (
            <div className="rounded-xl border bg-card p-10 text-center">
              <p className="font-medium">{data.total === 0 && !active ? 'Your people database is empty' : 'No one matches these filters'}</p>
              <p className="mt-1 text-sm text-muted-foreground">{data.total === 0 && !active ? 'Connect a Google Sheet or upload an export to start searching.' : 'Try removing a filter or using a broader title.'}</p>
              <div className="mt-4 flex justify-center gap-2">{active > 0 && <Button variant="outline" onClick={() => { setDraft(EMPTY); setQText(''); }}>Reset filters</Button>}<Button asChild><Link to="/platform-admin" search={{ tab: 'people' }}>Manage people data</Link></Button></div>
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
                  <td className="p-3"><div className="flex items-center gap-1.5 font-medium">{p.full_name ?? '—'}{p.linkedin_url && <a href={p.linkedin_url} target="_blank" rel="noreferrer" aria-label="LinkedIn profile" className="text-[#0a66c2]"><Linkedin className="size-3.5" /></a>}</div>{p.seniority && <p className="text-xs text-muted-foreground">{p.seniority}{p.department ? ` · ${p.department}` : ''}</p>}</td>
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
