import {useState} from 'react';
import {useQueryClient} from '@tanstack/react-query';
import {toast} from 'sonner';
import {supabase} from '@/integrations/supabase/client';
import {useRows,type Row} from '@/lib/crm-data';
import {Button} from '@/components/ui/button';
import {Dialog,DialogContent,DialogTitle} from '@/components/ui/dialog';
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from '@/components/ui/select';
export function AutomationConditions({row}:{row:Row}){const {data:segments=[]}=useRows('segments');const [open,setOpen]=useState(false);const [segment,setSegment]=useState('all');const qc=useQueryClient();return <><Button variant="outline" size="sm" onClick={()=>{setSegment(row.conditions?.[0]?.segment_id??'all');setOpen(true);}}>Conditions</Button><Dialog open={open} onOpenChange={setOpen}><DialogContent><DialogTitle>Automation audience</DialogTitle><Select value={segment} onValueChange={setSegment}><SelectTrigger aria-label="Automation segment"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">All matching records</SelectItem>{segments.map(s=><SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent></Select><Button onClick={async()=>{const {error}=await supabase.from('automations').update({conditions:segment==='all'?[]:[{segment_id:segment}]}).eq('id',row.id);if(error){toast.error(error.message);return;}qc.invalidateQueries({queryKey:['rows','automations']});toast.success('Conditions saved');setOpen(false);}}>Save conditions</Button></DialogContent></Dialog></>}
