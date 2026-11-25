import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { Check, Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { leadImportRows, reviewLeadImport, commitLeadImport } from '@/lib/staged-import.functions';
import { ListPagination } from './ListPagination';
export function InlineImportReview({ id, onApproved, onBusy }: { id: string; onApproved: (ids: string[]) => void; onBusy: (busy: boolean) => void }) {
  const [page,setPage] = useState(1),[size,setSize] = useState(25),[selected,setSelected] = useState<number[]>([]),[busy,setBusy] = useState(false);
  const rowsFn = useServerFn(leadImportRows),review = useServerFn(reviewLeadImport),commit = useServerFn(commitLeadImport),qc = useQueryClient();
  const rows = useQuery({ queryKey:['inline-import-review',id,page,size],queryFn: () => rowsFn({ data:{ id,page,size,state:'all' } }) });
  const setWorking = (value: boolean) => { setBusy(value); onBusy(value); };
  const change = async (exclude: boolean) => { setWorking(true); try { await review({ data:{ id,rows:selected,exclude } });setSelected([]);await qc.invalidateQueries({ queryKey:['inline-import-review',id] }); } catch (e) { toast.error((e as Error).message); } finally { setWorking(false); } };
  async function approve() {
    setWorking(true);try { let remaining = 1; while (remaining > 0) { const r = await commit({ data:{ id } });remaining = r.remaining; }
      // Read persisted outcomes so interrupted/resumed batches still return every approved ID.
      const ids: string[] = []; for (let p = 1; p <= Math.ceil((rows.data?.total ?? 0)/100); p++) { const r = await rowsFn({ data:{ id,page:p,size:100,state:'all' } });ids.push(...r.rows.flatMap(row => row.contact_id ? [row.contact_id] : [])); }
      await qc.invalidateQueries();onApproved([...new Set(ids)]);
    } catch (e) { toast.error((e as Error).message);await qc.invalidateQueries({ queryKey:['inline-import-review',id] }); } finally { setWorking(false); }
  }
  return <div className="space-y-4"><div className="flex flex-wrap items-center gap-2"><h2 className="mr-auto text-lg font-semibold">Review supplied leads</h2><Button variant="outline" disabled={busy || !selected.length} onClick={() => change(true)}><X className="size-4" />Exclude</Button><Button variant="outline" disabled={busy || !selected.length} onClick={() => change(false)}><Check className="size-4" />Restore</Button></div>
    {rows.error && <p role="alert" className="text-destructive">{rows.error.message}</p>}
    <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="border-b"><tr><th className="p-2">Select</th><th className="p-2">Lead</th><th className="p-2">Outcome</th></tr></thead><tbody>{rows.data?.rows.map(r => { const p = r.payload as Record<string,unknown>;return <tr key={r.row_number} className="border-b"><td className="p-2"><Checkbox aria-label={`Select row ${r.row_number}`} checked={selected.includes(r.row_number)} disabled={busy || !['ready','excluded'].includes(r.state)} onCheckedChange={v => setSelected(prev => v ? [...prev,r.row_number] : prev.filter(n => n !== r.row_number))} /></td><td className="max-w-64 p-2"><p className="truncate">{String(p['first_name'] ?? '')} {String(p['last_name'] ?? '')}</p><p className="truncate text-xs text-muted-foreground">{String(p['email'] ?? p['linkedin_url'] ?? '')}</p></td><td className="max-w-56 p-2"><Badge variant={r.state === 'invalid' ? 'destructive' : 'secondary'}>{r.state}</Badge>{r.reason && <p className="mt-1 text-xs text-muted-foreground">{r.reason}</p>}</td></tr>; })}</tbody></table></div>
    <ListPagination page={page} pageSize={size} pageCount={Math.max(1,Math.ceil((rows.data?.total ?? 0)/size))} total={rows.data?.total ?? 0} setPage={setPage} setPageSize={v => { setSize(v);setPage(1); }} />
    <Button disabled={busy || rows.isPending} onClick={approve}>{busy && <Loader2 className="size-4 animate-spin" />}Approve and use these leads</Button>
  </div>;
}