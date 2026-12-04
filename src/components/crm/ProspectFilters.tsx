import { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { LIFECYCLE } from '@/lib/crm-config';
import type { Row } from '@/lib/crm-data';
export type ProspectFilterState = { stage: string; tag: string; list: string; email: string; linkedin: string; enrichment: string; fit: string; intent: string; from: string; to: string };
export const emptyProspectFilters: ProspectFilterState = { stage: 'all', tag: 'all', list: 'all', email: 'all', linkedin: 'all', enrichment: 'all', fit: 'all', intent: 'all', from: '', to: '' };
export function filterProspect(row: Row, f: ProspectFilterState, lists: Row[]) {
  return (f.stage === 'all' || row.lifecycle_stage === f.stage) && (f.tag === 'all' || row.tags?.includes(f.tag)) && (f.list === 'all' || lists.find(l => l.id === f.list)?.contact_ids.includes(row.id)) && (f.email === 'all' || Boolean(row.email) === (f.email === 'yes')) && (f.linkedin === 'all' || Boolean(row.linkedin_url) === (f.linkedin === 'yes')) && (f.enrichment === 'all' || Boolean(row.linkedin_provider_id) === (f.enrichment === 'yes')) && (f.fit === 'all' || Number(row.lead_score) >= Number(f.fit)) && (f.intent === 'all' || (f.intent === 'ready' ? !row.do_not_contact && row.status === 'active' : row.do_not_contact)) && (!f.from || String(row.created_at).slice(0, 10) >= f.from) && (!f.to || String(row.created_at).slice(0, 10) <= f.to);
}
export function ProspectFilters({ value, onChange, rows, lists }: { value: ProspectFilterState; onChange: (v: ProspectFilterState) => void; rows: Row[]; lists: Row[] }) {
  const set = (key: keyof ProspectFilterState, v: string) => onChange({ ...value, [key]: v });
  const [more, setMore] = useState(false);
  const hidden = (Object.keys(emptyProspectFilters) as (keyof ProspectFilterState)[]).filter(k => k !== 'stage' && k !== 'list' && value[k] !== emptyProspectFilters[k]).length;
  const tags = [...new Set<string>(rows.flatMap(r => r.tags ?? []))];
  const selects: { key: keyof ProspectFilterState; label: string; options: { value: string; label: string }[] }[] = [
    { key: 'stage', label: 'All stages', options: LIFECYCLE }, { key: 'tag', label: 'All tags', options: tags.map(t => ({ value: t, label: t })) }, { key: 'list', label: 'All lists', options: lists.map(l => ({ value: l.id, label: l.name })) },
    ...(['email', 'linkedin', 'enrichment'] as const).map(key => ({ key, label: `${key[0]?.toUpperCase()}${key.slice(1)}: any`, options: [{ value: 'yes', label: key === 'enrichment' ? 'LinkedIn enriched' : 'Available' }, { value: 'no', label: 'Missing' }] })),
    { key: 'fit', label: 'Fit: any', options: [50, 70, 85].map(n => ({ value: String(n), label: `Score ${n}+` })) }, { key: 'intent', label: 'Eligibility: any', options: [{ value: 'ready', label: 'Active, not suppressed' }, { value: 'excluded', label: 'Do not contact' }] },
  ];
  const select = (s: (typeof selects)[number]) => <Select key={s.key} value={value[s.key]} onValueChange={v => set(s.key, v)}><SelectTrigger className="w-full min-w-0 text-xs" aria-label={s.label}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">{s.label}</SelectItem>{s.options.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent></Select>;
  const primary = selects.filter(s => s.key === 'stage' || s.key === 'list');
  const rest = selects.filter(s => s.key !== 'stage' && s.key !== 'list');
  return <div className="space-y-3 border-b pb-4">
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-[12rem_12rem_auto_auto] sm:justify-start">{primary.map(select)}<Button size="sm" variant="outline" aria-expanded={more} onClick={() => setMore(!more)}><SlidersHorizontal />More filters{hidden > 0 && ` (${hidden})`}</Button>{(hidden > 0 || value.stage !== 'all' || value.list !== 'all') && <Button size="sm" variant="ghost" onClick={() => onChange(emptyProspectFilters)}>Reset</Button>}</div>
    {more && <><div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">{rest.map(select)}</div><div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><span>Added</span><Input aria-label="Added from" type="date" className="w-36 text-xs" value={value.from} onChange={e => set('from', e.target.value)} /><span>to</span><Input aria-label="Added to" type="date" className="w-36 text-xs" value={value.to} onChange={e => set('to', e.target.value)} />{[7, 30, 90].map(days => <Button key={days} size="sm" variant="ghost" onClick={() => onChange({ ...value, from: new Date(Date.now() - days * 86400000).toISOString().slice(0, 10), to: new Date().toISOString().slice(0, 10) })}>Last {days} days</Button>)}</div></>}
  </div>;
}
