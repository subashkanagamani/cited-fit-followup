import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { ChevronDown, Filter, Linkedin, MoreHorizontal, Pencil, Plus, Search, Sparkles, Trash2, Upload, UserPlus, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { ENTITIES } from '@/lib/crm-config';
import { fullName, useBulkRemove, useRemove, useRows, useSave, type Row } from '@/lib/crm-data';
import { download, toCsv } from '@/lib/csv';
import { useOutreachBoard } from '@/lib/outreach-board';
import { BOARD_STAGES, STAGE_LABEL, type Stage } from '@/lib/prospect-stage';
import { sameContact } from '@/lib/contact-identity';
import { initials, shortWhen } from '@/lib/dates';
import { usePagination } from '@/hooks/usePagination';
import { PageHeader } from './PageHeader';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useProspectCounts } from '@/lib/prospect-counts';
import { StageBadge } from './StageBadge';
import { ListPagination } from './ListPagination';
import { EntityForm } from './EntityForm';
import { ProspectFilters, emptyProspectFilters, filterProspect } from './ProspectFilters';
import { SavedConfigurations } from './SavedConfigurations';
import { LinkedinImportDialog } from './LinkedinImportDialog';
import { ContactImportDialog } from './ContactImportDialog';
import { OutreachLeads } from './OutreachOperations';
import { useCustomFieldDefs } from './useCustomFieldDefs';

const AVATAR = ['bg-accent text-primary', 'bg-success-soft text-success', 'bg-warning-soft text-highlight-foreground', 'bg-coral-soft text-destructive'];
const LINKEDIN: Record<string, [string, string]> = { connected: ['Connected', 'bg-success'], replied: ['Connected', 'bg-success'], messaged: ['Connected', 'bg-success'], invited: ['Invited', 'bg-warning'], withdrawn: ['Withdrawn', 'bg-muted-foreground'], none: ['Not sent', 'bg-border'] };

/** People: one Add menu, three filters, and columns that say where each prospect stands. */
export function ProspectsTable() {
  // The internal people database (Find people) is for platform admins only.
  const { data: platformAdmin } = useQuery({ queryKey: ['platform-admin-access'], queryFn: async () => { const { data, error } = await supabase.rpc('is_platform_admin'); if (error) throw error; return !!data; } });
  const navigate = useNavigate();
  const cfg = ENTITIES.contacts;
  const extra = useCustomFieldDefs();
  const { data: contacts = [], isLoading } = useRows('contacts');
  const { data: companies = [] } = useRows('companies');
  const { data: lists = [] } = useRows('contact_lists');
  const { data: board } = useOutreachBoard();
  const save = useSave('contacts', cfg.logAs, 'first_name');
  const remove = useRemove('contacts');
  const bulkRemove = useBulkRemove('contacts');
  const [q, setQ] = useState('');
  const [stage, setStage] = useState('all');
  const [campaign, setCampaign] = useState('all');
  const [linkedin, setLinkedin] = useState('all');
  const [more, setMore] = useState(emptyProspectFilters);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Row | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [toDelete, setToDelete] = useState<Row | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [dupesOpen, setDupesOpen] = useState(false);
  const importers = useRef<HTMLDivElement>(null);
  const companyName = useMemo(() => new Map(companies.map(c => [c.id, String(c.name ?? '')])), [companies]);
  const duplicates = useMemo(() => { let n = 0; for (let i = 0; i < contacts.length; i++) for (let j = i + 1; j < contacts.length; j++) if (sameContact(contacts[i], contacts[j])) n++; return n; }, [contacts]);
  const stageOfRow = (r: Row): Stage => board?.byContact.get(r.id)?.stage ?? 'not_contacted';
  const linkedinOf = (r: Row) => LINKEDIN[String(r.linkedin_status)]?.[0] ?? 'Not sent';
  const moreActive = JSON.stringify(more) !== JSON.stringify(emptyProspectFilters);
  const filtered = stage !== 'all' || campaign !== 'all' || linkedin !== 'all' || moreActive || !!q;
  const rows = contacts.filter(r => {
    const p = board?.byContact.get(r.id);
    return (!q || `${fullName(r)} ${r.email ?? ''} ${companyName.get(r.company_id) ?? ''}`.toLowerCase().includes(q.toLowerCase()))
      && (stage === 'all' || stageOfRow(r) === stage) && (campaign === 'all' || p?.campaignId === campaign) && (linkedin === 'all' || linkedinOf(r) === linkedin) && filterProspect(r, more, lists);
  });
  const pagination = usePagination(rows, JSON.stringify([q, stage, campaign, linkedin, more]));
  const pageIds = pagination.pageRows.map(r => r.id as string);
  const selIds = rows.map(r => r.id as string).filter(id => selected.has(id));
  const allSel = pageIds.length > 0 && pageIds.every(id => selected.has(id));
  const toggle = (id: string) => setSelected(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const clickImporter = (index: number) => importers.current?.querySelectorAll<HTMLButtonElement>(':scope > button')[index]?.click();
  const { data: tabCounts } = useProspectCounts();
  const clear = () => { setQ(''); setStage('all'); setCampaign('all'); setLinkedin('all'); setMore(emptyProspectFilters); };

  return (
    <div className="space-y-5">
      <PageHeader title="Prospects" subtitle={`${contacts.length} people · ${companies.length} companies · ${lists.length} ${lists.length === 1 ? 'list' : 'lists'}`} counts={{ ...tabCounts, '/prospects': contacts.length, '/companies': companies.length, '/lists': lists.length }}>
        {platformAdmin && <Button variant="outline" className="h-10" asChild><Link to="/find-people"><Search className="size-4" />Find people</Link></Button>}
        <Button variant="outline" className="h-10" onClick={() => download('prospects.csv', toCsv(rows, cfg.fields.map(f => f.key)))}>Export</Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button className="h-10"><Plus />Add prospects<ChevronDown className="ml-1 border-l border-primary-foreground/30 pl-2" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem asChild><Link to="/lead-finder"><Sparkles />Find leads</Link></DropdownMenuItem>
            <DropdownMenuItem onSelect={() => clickImporter(1)}><Upload />Import file</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => clickImporter(0)}><Linkedin />Add from LinkedIn</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => { setEditing(null); setFormOpen(true); }}><UserPlus />Add one</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </PageHeader>
      <div ref={importers} hidden><LinkedinImportDialog /><ContactImportDialog /></div>

      {duplicates > 0 && <p className="flex flex-wrap items-center gap-2 rounded-lg bg-warning-soft px-4 py-3 text-sm">{duplicates} possible {duplicates === 1 ? 'duplicate' : 'duplicates'} — the same email or LinkedIn profile appears more than once.<button type="button" className="font-semibold text-primary hover:underline" onClick={() => setDupesOpen(true)}>Review</button></p>}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-80"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="h-10 bg-card pl-9" placeholder="Search name, email or company" aria-label="Search prospects" value={q} onChange={e => setQ(e.target.value)} /></div>
        <Select value={stage} onValueChange={setStage}><SelectTrigger className="h-10 w-auto gap-2 bg-card" aria-label="Stage"><span>Stage: <SelectValue /></span></SelectTrigger><SelectContent><SelectItem value="all">All</SelectItem><SelectItem value="not_contacted">Not contacted</SelectItem>{BOARD_STAGES.map(s => <SelectItem key={s} value={s}>{STAGE_LABEL[s]}</SelectItem>)}<SelectItem value="lost">Not interested</SelectItem></SelectContent></Select>
        <Select value={campaign} onValueChange={setCampaign}><SelectTrigger className="h-10 w-auto max-w-64 gap-2 bg-card" aria-label="Campaign"><span className="truncate">Campaign: <SelectValue /></span></SelectTrigger><SelectContent><SelectItem value="all">All</SelectItem>{(board?.campaigns ?? []).map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select>
        <Select value={linkedin} onValueChange={setLinkedin}><SelectTrigger className="h-10 w-auto gap-2 bg-card" aria-label="LinkedIn"><span>LinkedIn: <SelectValue /></span></SelectTrigger><SelectContent><SelectItem value="all">Any</SelectItem>{['Connected', 'Invited', 'Not sent', 'Withdrawn'].map(v => <SelectItem key={v} value={v}>{v}</SelectItem>)}</SelectContent></Select>
        <Popover><PopoverTrigger asChild><Button variant="ghost" className="h-10 font-semibold text-primary"><Filter />More filters{moreActive && <span className="size-1.5 rounded-full bg-primary" />}</Button></PopoverTrigger><PopoverContent align="start" className="w-[min(92vw,640px)]"><ProspectFilters value={more} onChange={setMore} rows={contacts} lists={lists} /></PopoverContent></Popover>
        {filtered && <Button variant="ghost" size="sm" onClick={clear}>Clear</Button>}
        <span className="ml-auto text-sm text-muted-foreground">Showing {rows.length} {rows.length === 1 ? 'person' : 'people'}</span>
      </div>
      {filtered && <SavedConfigurations kind="view" entity="contacts" config={{ q, view: 'table', filters: more }} onApply={value => { if (!value || typeof value !== 'object' || Array.isArray(value)) return; setQ(typeof value['q'] === 'string' ? value['q'] : ''); const f = value['filters']; if (f && typeof f === 'object' && !Array.isArray(f)) setMore(Object.fromEntries(Object.entries(emptyProspectFilters).map(([key, fallback]) => [key, typeof f[key] === 'string' ? f[key] : fallback])) as typeof emptyProspectFilters); setSelected(new Set()); }} />}

      {selIds.length > 0 && <div className="flex flex-wrap items-center gap-3 rounded-lg bg-accent px-4 py-2.5"><span className="text-sm font-medium">{selIds.length} selected</span><Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear</Button><Button size="sm" variant="outline" className="ml-auto text-destructive" disabled={bulkRemove.isPending} onClick={() => setBulkOpen(true)}><Trash2 />Delete selected</Button></div>}

      <div className="surface overflow-x-auto">
        <table className="w-full min-w-[980px] text-left">
          <thead><tr><th className="w-12 pl-5"><Checkbox checked={allSel ? true : pageIds.some(id => selected.has(id)) ? 'indeterminate' : false} onCheckedChange={() => setSelected(s => { const n = new Set(s); pageIds.forEach(id => allSel ? n.delete(id) : n.add(id)); return n; })} aria-label="Select this page" /></th><th className="px-3">Name</th><th className="px-3">Company</th><th className="px-3">Stage</th><th className="px-3">Campaign</th><th className="px-3">LinkedIn</th><th className="px-3">Last activity</th><th className="w-12" /></tr></thead>
          <tbody>
            {isLoading && <tr><td colSpan={8} className="py-10 text-center text-muted-foreground">Loading…</td></tr>}
            {pagination.pageRows.map((r, i) => { const p = board?.byContact.get(r.id); const name = fullName(r) || 'Unnamed'; const li = LINKEDIN[String(r.linkedin_status)] ?? LINKEDIN['none']; return (
              <tr key={r.id} className="cursor-pointer border-t" onClick={() => navigate({ to: '/prospects/$id', params: { id: r.id } })}>
                <td className="pl-5" onClick={e => e.stopPropagation()}><Checkbox checked={selected.has(r.id)} onCheckedChange={() => toggle(r.id)} aria-label={`Select ${name}`} /></td>
                <td className="px-3"><div className="flex min-w-0 items-center gap-3">{r.profile_picture ? <img src={r.profile_picture} alt="" referrerPolicy="no-referrer" className="size-9 shrink-0 rounded-full object-cover" /> : <span className={`grid size-9 shrink-0 place-items-center rounded-full text-xs font-bold ${AVATAR[i % AVATAR.length]}`}>{initials(name)}</span>}<div className="min-w-0"><p className="truncate text-[15px] font-semibold">{name}</p><p className="truncate text-[13px] text-muted-foreground">{[r.job_title, r.city].filter(Boolean).join(' · ') || r.email || '—'}</p></div></div></td>
                <td className="max-w-52 truncate px-3 text-[15px]">{companyName.get(r.company_id) || <span className="text-muted-foreground">—</span>}</td>
                <td className="px-3"><StageBadge stage={stageOfRow(r)} /></td>
                <td className="max-w-56 truncate px-3 text-[15px]">{p ? board?.campaignName.get(p.campaignId) : <span className="text-muted-foreground">—</span>}</td>
                <td className="px-3 text-sm"><span className="inline-flex items-center gap-2"><span className={`size-2 rounded-full ${li?.[1]}`} />{li?.[0]}</span></td>
                <td className="px-3 text-sm text-muted-foreground">{p?.at ? shortWhen(p.at) : '—'}</td>
                <td className="pr-3 text-right" onClick={e => e.stopPropagation()}><DropdownMenu><DropdownMenuTrigger asChild><Button size="icon" variant="ghost" aria-label={`Actions for ${name}`}><MoreHorizontal /></Button></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuItem asChild><Link to="/prospects/$id" params={{ id: r.id }}><Users />Open</Link></DropdownMenuItem><DropdownMenuItem onSelect={() => { setEditing(r); setFormOpen(true); }}><Pencil />Edit</DropdownMenuItem><DropdownMenuSeparator /><DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setToDelete(r)}><Trash2 />Delete</DropdownMenuItem></DropdownMenuContent></DropdownMenu></td>
              </tr>
            ); })}
            {!isLoading && !rows.length && <tr><td colSpan={8} className="py-16 text-center"><Users className="mx-auto mb-3 size-8 text-muted-foreground/50" /><p className="font-semibold">{contacts.length ? 'No prospects match these filters' : 'No prospects yet'}</p><p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{contacts.length ? 'Clear a filter to see more people.' : 'Everyone you plan to contact lives here, with their stage and campaign. Start by finding leads or importing a file.'}</p>{contacts.length ? <Button variant="outline" className="mt-4" onClick={clear}>Clear filters</Button> : <Button className="mt-4" asChild><Link to="/lead-finder"><Sparkles />Find leads</Link></Button>}</td></tr>}
          </tbody>
        </table>
      </div>
      <ListPagination {...pagination} />

      <EntityForm open={formOpen} onOpenChange={setFormOpen} fields={cfg.fields} initial={editing} extraFields={extra} listPicker title={editing ? 'Edit prospect' : 'Add a prospect'} saving={save.isPending} onSubmit={v => save.mutate(v, { onSuccess: () => setFormOpen(false) })} />
      <Dialog open={dupesOpen} onOpenChange={setDupesOpen}><DialogContent className="max-h-[85dvh] max-w-3xl overflow-y-auto"><DialogHeader><DialogTitle>Duplicates & clean-up</DialogTitle><DialogDescription>Merge people who appear twice. The first record is kept.</DialogDescription></DialogHeader><OutreachLeads defaultTab="duplicates" /></DialogContent></Dialog>
      <AlertDialog open={bulkOpen} onOpenChange={setBulkOpen}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete {selIds.length} {selIds.length === 1 ? 'prospect' : 'prospects'}?</AlertDialogTitle><AlertDialogDescription>This can't be undone.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => bulkRemove.mutate(selIds, { onSuccess: () => setSelected(new Set()) })}>Delete</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
      <AlertDialog open={!!toDelete} onOpenChange={o => !o && setToDelete(null)}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete {toDelete ? fullName(toDelete) : 'this prospect'}?</AlertDialogTitle><AlertDialogDescription>This can't be undone.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => toDelete && remove.mutate(toDelete.id)}>Delete</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    </div>
  );
}
