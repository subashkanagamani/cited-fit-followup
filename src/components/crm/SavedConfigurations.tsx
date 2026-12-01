import {useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {Save,Trash2} from 'lucide-react';
import {toast} from 'sonner';
import {supabase} from '@/integrations/supabase/client';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from '@/components/ui/select';
import type {Json} from '@/integrations/supabase/types';
export function SavedConfigurations({kind,entity,config,onApply}:{kind:'view'|'report';entity:string;config:Json;onApply:(value:Json)=>void}){
 const qc=useQueryClient();const [name,setName]=useState('');const [selected,setSelected]=useState('');const [busy,setBusy]=useState(false);const key=['saved-configurations',kind,entity];
 const {data:items=[],error}=useQuery({queryKey:key,queryFn:async()=>{const {data,error}=await supabase.from('saved_configurations').select('*').eq('kind',kind).eq('entity',entity).order('created_at',{ascending:false});if(error)throw error;return data??[];}});
 return <div className="flex flex-wrap items-center gap-2"><Select value={selected} onValueChange={id=>{setSelected(id);const item=items.find(i=>i.id===id);if(item)onApply(item.config);}}><SelectTrigger className="w-52" aria-label={`Saved ${kind}s`}><SelectValue placeholder={`Saved ${kind}s`}/></SelectTrigger><SelectContent>{items.map(i=><SelectItem value={i.id} key={i.id}>{i.name}</SelectItem>)}{!items.length&&<SelectItem value="empty" disabled>No saved {kind}s</SelectItem>}</SelectContent></Select><Input className="w-48" aria-label={`${kind} name`} placeholder={`Name this ${kind}`} maxLength={100} value={name} onChange={e=>setName(e.target.value)}/><Button variant="outline" size="icon" aria-label={`Save ${kind}`} title={`Save ${kind}`} disabled={busy||!name.trim()} onClick={async()=>{setBusy(true);const {error}=await supabase.from('saved_configurations').insert({kind,entity,name:name.trim(),config:config??{}});setBusy(false);if(error){toast.error(error.message);return;}setName('');qc.invalidateQueries({queryKey:key});toast.success(`${kind==='view'?'View':'Report'} saved`);}}><Save/></Button>{selected&&selected!=='empty'&&<Button variant="ghost" size="icon" title={`Delete saved ${kind}`} aria-label={`Delete saved ${kind}`} onClick={async()=>{if(!confirm(`Delete this saved ${kind}?`))return;const {error}=await supabase.from('saved_configurations').delete().eq('id',selected);if(error)toast.error(error.message);else{setSelected('');qc.invalidateQueries({queryKey:key});}}}><Trash2/></Button>}{error&&<p role="alert" className="text-sm text-destructive">{error.message}</p>}</div>;
}
