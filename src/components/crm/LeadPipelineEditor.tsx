import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { Save, MessageSquare } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { pipelineHistory, savePipeline, pipelineSetup } from '@/lib/lead-pipeline.functions';
import type { PipelineLead } from '@/lib/lead-pipeline';
import { ListPagination } from './ListPagination';
export function LeadPipelineEditor({ lead }: { lead: PipelineLead }) {
  const qc = useQueryClient(), save = useServerFn(savePipeline), historyFn = useServerFn(pipelineHistory);
  const setup = useQuery({ queryKey: ['pipeline-setup'], queryFn: () => pipelineSetup() });
  const [stage, setStage] = useState(lead.stage), [assignee, setAssignee] = useState(lead.assignee_id ?? 'none'), [next, setNext] = useState(lead.next_step), [note,setNote] = useState(''), [follow,setFollow] = useState(lead.follow_up_at ? localDate(lead.follow_up_at) : ''), [busy,setBusy] = useState(false), [page,setPage] = useState(1), [revision,setRevision] = useState(lead.revision);
  const history = useQuery({ queryKey: ['pipeline-history',lead.contact_id,page], queryFn: () => historyFn({ data: { contactId: lead.contact_id,page } }) });
  const canEdit = ['owner','admin','member'].includes(setup.data?.role ?? '');
  async function persist() {
    setBusy(true); try { const rev = await save({ data: { contactId: lead.contact_id, revision, stage, assigneeId: assignee === 'none' ? null : assignee, nextStep: next, followUp: follow ? new Date(follow).toISOString() : null, note } }); setRevision(rev); setNote(''); await qc.invalidateQueries({ queryKey: ['pipeline-history'] }); await qc.invalidateQueries({ queryKey: ['pipeline-list'] }); toast.success('Lead follow-up saved'); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  return <div className="space-y-5">
    <fieldset disabled={!canEdit || busy} className="grid gap-3 sm:grid-cols-2"><label className="space-y-1 text-xs text-muted-foreground">Stage<Select value={stage} onValueChange={setStage}><SelectTrigger aria-label="Pipeline stage"><SelectValue /></SelectTrigger><SelectContent>{setup.data?.stages.map(s => <SelectItem key={s.key} value={s.key}>{s.label}</SelectItem>)}</SelectContent></Select></label>
    <label className="space-y-1 text-xs text-muted-foreground">Assigned to<Select value={assignee} onValueChange={setAssignee}><SelectTrigger aria-label="Lead assignee"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Unassigned</SelectItem>{setup.data?.members.map(m => <SelectItem key={m.id} value={m.id}>{m.label}</SelectItem>)}</SelectContent></Select></label>
    <label className="space-y-1 text-xs text-muted-foreground sm:col-span-2">Next step<Input aria-label="Next step" maxLength={2000} value={next} onChange={e => setNext(e.target.value)} /></label>
    <label className="space-y-1 text-xs text-muted-foreground sm:col-span-2">Follow-up date<Input aria-label="Follow-up date" type="datetime-local" value={follow} onChange={e => setFollow(e.target.value)} /></label>
    <label className="space-y-1 text-xs text-muted-foreground sm:col-span-2">Shared note<Textarea aria-label="Shared note" maxLength={4000} rows={3} value={note} onChange={e => setNote(e.target.value)} /></label>
    <Button onClick={persist} disabled={!canEdit || busy}><Save className="size-4" />Save follow-up</Button></fieldset>
    <section className="border-t pt-4"><h3 className="mb-4 flex items-center gap-2 text-sm font-semibold"><MessageSquare className="size-4" />Shared history</h3>{history.error && <p role="alert" className="text-sm text-destructive">{history.error.message}</p>}<ol className="space-y-4 border-l pl-4">{history.data?.rows.map(h => <li key={h.id} className="text-sm"><p className="font-medium">{h.kind === 'note' ? 'Note' : h.kind === 'inbox_review' ? 'Reviewed inbox update' : 'Follow-up updated'} · {setup.data?.stages.find(s => s.key === h.stage)?.label ?? h.stage}</p>{h.body && <p className="mt-1 whitespace-pre-wrap break-words">{h.body}</p>}<p className="mt-1 text-xs text-muted-foreground">{setup.data?.members.find(m => m.id === h.actor_id)?.label ?? 'Former teammate'} · {new Date(h.created_at).toLocaleString()}</p></li>)}</ol>{history.data?.total === 0 && <p className="text-sm text-muted-foreground">No reviewed follow-up history yet.</p>}<ListPagination page={page} pageSize={25} pageCount={Math.max(1,Math.ceil((history.data?.total ?? 0)/25))} total={history.data?.total ?? 0} setPage={setPage} setPageSize={() => {}} /></section>
  </div>;
}
function localDate(value: string) { const date = new Date(value); return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16); }