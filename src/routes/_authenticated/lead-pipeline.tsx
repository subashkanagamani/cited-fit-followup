import { createFileRoute } from '@tanstack/react-router';
import { queryOptions, useQuery, useSuspenseQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useState } from 'react';
import { Search, Plus, ArrowUpRight } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ListPagination } from '@/components/crm/ListPagination';
import { LeadPipelineEditor } from '@/components/crm/LeadPipelineEditor';
import { pipelineSetup, listPipeline, addPipelineStage } from '@/lib/lead-pipeline.functions';
import type { PipelineLead } from '@/lib/lead-pipeline';
const setupOptions = queryOptions({ queryKey: ['pipeline-setup'], queryFn: () => pipelineSetup() });
export const Route = createFileRoute('/_authenticated/lead-pipeline')({
  head: () => ({ meta: [{ title: 'Lead pipeline — RevoLogic' }, { name: 'description', content: 'Track lead stages, teammate assignments and shared follow-up history.' }, { property: 'og:title', content: 'Lead pipeline — RevoLogic' }, { property: 'og:description', content: 'Track lead stages, teammate assignments and shared follow-up history.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' }] }),
  loader: ({ context }) => context.queryClient.ensureQueryData(setupOptions), component: Pipeline,
});
function Pipeline() {
  const { data: setup } = useSuspenseQuery(setupOptions), list = useServerFn(listPipeline), add = useServerFn(addPipelineStage), qc = useQueryClient();
  const [search,setSearch] = useState(''), [stage,setStage] = useState('all'), [page,setPage] = useState(1), [size,setSize] = useState(25), [selected,setSelected] = useState<PipelineLead | null>(null), [stageOpen,setStageOpen] = useState(false), [label,setLabel] = useState(''), [busy,setBusy] = useState(false);
  const result = useQuery({ queryKey: ['pipeline-list', search,stage,page,size], queryFn: () => list({ data: { search,stage,page,size } }) });
  return <div className="space-y-6"><header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-3xl font-semibold">Lead pipeline</h1><p className="mt-1 text-sm text-muted-foreground">{result.data?.total.toLocaleString() ?? '—'} leads</p></div>{['owner','admin'].includes(setup.role ?? '') && <Button variant="outline" onClick={() => setStageOpen(true)}><Plus className="size-4" />Add stage</Button>}</header>
    <div className="flex flex-wrap gap-3"><div className="relative min-w-0 flex-1"><Search className="absolute left-3 top-3 size-4 text-muted-foreground" /><Input aria-label="Search pipeline" className="pl-9" maxLength={200} value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} placeholder="Search leads" /></div><Select value={stage} onValueChange={v => { setStage(v); setPage(1); }}><SelectTrigger aria-label="Filter stage" className="w-44"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All stages</SelectItem>{setup.stages.map(s => <SelectItem key={s.key} value={s.key}>{s.label}</SelectItem>)}</SelectContent></Select></div>
    {result.error && <p role="alert" className="text-destructive">{result.error.message}</p>}
    <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="border-b text-xs text-muted-foreground"><tr><th className="py-3">Lead</th><th className="p-3">Stage</th><th className="p-3">Owner</th><th className="p-3">Next step</th><th className="p-3">Follow-up</th><th className="p-3" /></tr></thead><tbody>{result.data?.rows.map(r => <tr key={r.contact_id} className="border-b"><td className="max-w-56 py-4"><p className="truncate font-medium">{r.first_name} {r.last_name}</p><p className="truncate text-xs text-muted-foreground">{r.email}</p></td><td className="p-3"><Badge variant={r.stage === 'hot' ? 'default' : 'secondary'}>{setup.stages.find(s => s.key === r.stage)?.label ?? r.stage}</Badge></td><td className="p-3 text-xs">{setup.members.find(m => m.id === r.assignee_id)?.label ?? 'Unassigned'}</td><td className="max-w-56 p-3 text-xs"><p className="truncate">{r.next_step || '—'}</p></td><td className="p-3 text-xs">{r.follow_up_at ? new Date(r.follow_up_at).toLocaleDateString() : '—'}</td><td className="p-3"><Button variant="ghost" size="icon" aria-label={`Review ${r.first_name}`} title="Review lead" onClick={() => setSelected(r)}><ArrowUpRight className="size-4" /></Button></td></tr>)}</tbody></table></div>
    {!result.isPending && !result.data?.total && <p className="py-12 text-center text-sm text-muted-foreground">No leads match these filters.</p>}
    <ListPagination page={page} pageSize={size} pageCount={Math.max(1,Math.ceil((result.data?.total ?? 0)/size))} total={result.data?.total ?? 0} setPage={setPage} setPageSize={v => { setSize(v); setPage(1); }} />
    <Dialog open={!!selected} onOpenChange={v => { if (!v) setSelected(null); }}><DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>{selected?.first_name} {selected?.last_name}</DialogTitle></DialogHeader>{selected && <LeadPipelineEditor key={selected.contact_id} lead={selected} />}</DialogContent></Dialog>
    <Dialog open={stageOpen} onOpenChange={setStageOpen}><DialogContent><DialogHeader><DialogTitle>Add pipeline stage</DialogTitle></DialogHeader><Input aria-label="Stage name" maxLength={60} value={label} onChange={e => setLabel(e.target.value)} /><Button disabled={busy || !/^[a-z]/i.test(label.trim())} onClick={async () => { setBusy(true); try { await add({ data: { label: label.trim(), key: label.trim().toLowerCase().replace(/[^a-z0-9]+/g,'_').slice(0,40) } }); await qc.invalidateQueries({ queryKey: ['pipeline-setup'] }); setStageOpen(false); setLabel(''); toast.success('Stage added'); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } }}><Plus className="size-4" />Add stage</Button></DialogContent></Dialog>
  </div>;
}