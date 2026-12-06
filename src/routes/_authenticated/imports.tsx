import { createFileRoute } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { queryOptions, useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { z } from 'zod';
import { Download, Check, X, FileUp, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ListPagination } from '@/components/crm/ListPagination';
import { ContactImportDialog } from '@/components/crm/ContactImportDialog';
import { PageHeader } from '@/components/crm/PageHeader';
import { useProspectCounts } from '@/lib/prospect-counts';
import { listLeadImports, leadImportRows, commitLeadImport, reviewLeadImport, exportLeadImport } from '@/lib/staged-import.functions';
import { download, toCsv } from '@/lib/csv';
const options = queryOptions({ queryKey: ['lead-imports'], queryFn: () => listLeadImports() });
export const Route = createFileRoute('/_authenticated/imports')({
  validateSearch: z.object({ job: z.string().uuid().optional() }),
  head: () => ({ meta: [{ title: 'Upload review — RevoLogic' }, { name: 'description', content: 'Review and resume uploaded leads with per-row outcomes.' }, { property: 'og:title', content: 'Upload review — RevoLogic' }, { property: 'og:description', content: 'Review and resume uploaded leads with per-row outcomes.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' }] }),
  loader: ({ context }) => context.queryClient.ensureQueryData(options), component: Imports,
});
function Imports() {
  const { data: jobs } = useSuspenseQuery(options);
  const { job: requested } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [chosen, setChosen] = useState<string | null>(null);
  const { data: tabCounts } = useProspectCounts();
  // Open the upload that is waiting for review first (the one Home points to), else the newest.
  const id = chosen ?? requested ?? (jobs.find(j => j.state === 'reviewing') ?? jobs[0])?.id;
  const job = jobs.find(j => j.id === id);
  const [page, setPage] = useState(1), [size, setSize] = useState(25);
  const [state, setState] = useState<'all'|'ready'|'invalid'|'excluded'|'imported'|'duplicate'|'suppressed'>('all');
  const [selected, setSelected] = useState<number[]>([]), [busy, setBusy] = useState(false), [remaining, setRemaining] = useState<number | null>(null);
  const qc = useQueryClient();
  const rowsFn = useServerFn(leadImportRows), commit = useServerFn(commitLeadImport), review = useServerFn(reviewLeadImport), exportRows = useServerFn(exportLeadImport);
  const rows = useQuery({ queryKey: ['lead-import-rows', id, page, size, state], enabled: !!id, queryFn: () => id ? rowsFn({ data: { id, page, size, state } }) : Promise.resolve({ rows: [], total: 0 }) });
  async function approve() {
    if (!id) return; setBusy(true);
    try { let left = 1; while (left > 0) { const r = await commit({ data: { id } }); left = r.remaining; setRemaining(left); }
      toast.success('Approved contacts saved. No campaign started.'); await qc.invalidateQueries();
    } catch (e) { toast.error((e as Error).message); await qc.invalidateQueries(); } finally { setBusy(false); setRemaining(null); }
  }
  async function change(exclude: boolean) {
    if (!id) return; setBusy(true);
    try { await review({ data: { id, rows: selected, exclude } }); setSelected([]); await qc.invalidateQueries({ queryKey: ['lead-import-rows'] }); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  async function exportAll() {
    if (!id) return; setBusy(true);
    try { const result: Record<string, unknown>[] = []; for (let offset = 0; offset < (job?.total_rows ?? 0); offset += 1000) {
      const batch = await exportRows({ data: { id, offset } });
      for (const r of batch) { const p = r.payload as Record<string, unknown>; result.push({ row: r.row_number, first_name: p['first_name'], email: p['email'], status: r.state, reason: r.reason, contact_id: r.contact_id }); }
    }
      // Neutralize spreadsheet formulas in all caller-supplied cells.
      download('lead-import-outcomes.csv', toCsv(result.map(r => Object.fromEntries(Object.entries(r).map(([k,v]) => [k, typeof v === 'string' && /^[\s]*[=+@-]/.test(v) ? `'${v}` : v]))), ['row','first_name','email','status','reason','contact_id']));
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  return <div className="space-y-6">
    <PageHeader title="Prospects" subtitle={`Uploaded files and what happened to each row · ${jobs.length} recent ${jobs.length === 1 ? 'upload' : 'uploads'}`} counts={tabCounts}><ContactImportDialog label="Upload leads" /></PageHeader>
    {!jobs.length ? <div className="border-y py-16 text-center"><FileUp className="mx-auto mb-3 size-8 text-muted-foreground" /><p>No uploads awaiting review.</p></div> : <>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px]"><Select value={id ?? ''} disabled={busy} onValueChange={v => { setChosen(v); setPage(1); setSelected([]); navigate({ search: { job: v } }); }}><SelectTrigger aria-label="Upload"><SelectValue /></SelectTrigger><SelectContent>{jobs.map(j => <SelectItem key={j.id} value={j.id}>{j.source} · {j.total_rows.toLocaleString()} · {j.state}</SelectItem>)}</SelectContent></Select>
      <Select value={state} disabled={busy} onValueChange={v => { setState(v as typeof state); setPage(1); setSelected([]); }}><SelectTrigger aria-label="Row outcome"><SelectValue /></SelectTrigger><SelectContent>{['all','ready','invalid','excluded','imported','duplicate','suppressed'].map(s => <SelectItem key={s} value={s}>{s === 'all' ? 'All outcomes' : s}</SelectItem>)}</SelectContent></Select></div>
      <div className="flex flex-wrap items-center gap-2 border-y py-3"><Badge variant="secondary">{job?.state}</Badge><span className="mr-auto text-sm text-muted-foreground">{job?.total_rows.toLocaleString()} supplied rows</span><Button variant="outline" disabled={busy} onClick={exportAll}><Download className="size-4" />Outcomes</Button>
      <Button variant="outline" disabled={busy || !selected.length || job?.state !== 'reviewing'} onClick={() => change(true)}><X className="size-4" />Exclude</Button><Button variant="outline" disabled={busy || !selected.length || job?.state !== 'reviewing'} onClick={() => change(false)}><Check className="size-4" />Restore</Button><Button disabled={busy || job?.state !== 'reviewing'} onClick={approve}>{busy && <Loader2 className="size-4 animate-spin" />}{remaining === null ? 'Approve ready rows' : `${remaining} remaining`}</Button></div>
      {rows.isError && <p role="alert" className="text-destructive">{rows.error.message}</p>}
      {job?.state === 'uploading' && <div className="flex flex-wrap items-center gap-3"><p className="text-sm text-muted-foreground">Incomplete upload · choose the original file and mapping to resume.</p><ContactImportDialog label="Resume upload" resumeJob={{ id: job.id,total: job.total_rows }} /></div>}
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="border-b text-xs text-muted-foreground"><tr><th className="p-3">{(() => { const sel = (rows.data?.rows ?? []).filter(r => ['ready','excluded'].includes(r.state)).map(r => r.row_number); const all = sel.length > 0 && sel.every(n => selected.includes(n)); return <Checkbox aria-label="Select all rows on this page" disabled={busy || !sel.length} checked={all ? true : sel.some(n => selected.includes(n)) ? 'indeterminate' : false} onCheckedChange={v => setSelected(v ? [...new Set([...selected, ...sel])] : selected.filter(n => !sel.includes(n)))} />; })()}</th><th className="p-3">Row</th><th className="p-3">Lead</th><th className="p-3">Outcome</th><th className="p-3">Details</th></tr></thead><tbody>{rows.data?.rows.map(r => { const p = r.payload as Record<string, unknown>; return <tr key={r.row_number} className="border-b"><td className="p-3"><Checkbox aria-label={`Select row ${r.row_number}`} disabled={busy || !['ready','excluded'].includes(r.state)} checked={selected.includes(r.row_number)} onCheckedChange={v => setSelected(prev => v ? [...prev,r.row_number] : prev.filter(n => n !== r.row_number))} /></td><td className="p-3 tabular-nums">{r.row_number}</td><td className="max-w-64 p-3"><p className="truncate font-medium">{String(p['first_name'] ?? '')} {String(p['last_name'] ?? '')}</p><p className="truncate text-xs text-muted-foreground">{String(p['email'] ?? p['linkedin_url'] ?? '')}</p></td><td className="p-3"><Badge variant={r.state === 'invalid' ? 'destructive' : 'secondary'}>{r.state}</Badge></td><td className="max-w-64 p-3 text-xs text-muted-foreground">{r.reason || '—'}</td></tr>; })}</tbody></table></div>
      <ListPagination page={page} pageSize={size} total={rows.data?.total ?? 0} pageCount={Math.max(1,Math.ceil((rows.data?.total ?? 0)/size))} setPage={v => { setPage(v); setSelected([]); }} setPageSize={v => { setSize(v); setPage(1); setSelected([]); }} />
    </>}
  </div>;
}