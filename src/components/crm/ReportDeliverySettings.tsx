import {queryOptions,useSuspenseQuery,useQueryClient} from '@tanstack/react-query';
import {useServerFn} from '@tanstack/react-start';
import {useState} from 'react';
import {CalendarClock,Save,RefreshCw} from 'lucide-react';
import {toast} from 'sonner';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Textarea} from '@/components/ui/textarea';
import {Label} from '@/components/ui/label';
import {Switch} from '@/components/ui/switch';
import {Badge} from '@/components/ui/badge';
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from '@/components/ui/select';
import {ListPagination} from '@/components/crm/ListPagination';
import {usePagination} from '@/hooks/usePagination';
import {reportDeliveryData,saveReportDelivery,retryReportDelivery} from '@/lib/report-delivery.functions';
import {deliverySettingsSchema} from '@/lib/report-delivery';
export const reportDeliveryOptions=queryOptions({queryKey:['report-delivery-settings'],queryFn:()=>reportDeliveryData()});
export function ReportDeliverySettings(){
  const {data}=useSuspenseQuery(reportDeliveryOptions);
  if(!data.owner)return null;
  return <Settings key={data.settings?.updated_at??'new'} data={data}/>;
}
function Settings({data}:{data:Awaited<ReturnType<typeof reportDeliveryData>>}){
  const s=data.settings;
  const [f,setF]=useState({enabled:s?.enabled??false,recipients:(s?.recipients??[]).join('\n'),frequency:s?.frequency??'weekly',hour:s?.local_hour??9,weekday:s?.weekday??1,timezone:s?.timezone??'UTC',digest:s?.include_digest??true});
  const [busy,setBusy]=useState(false),save=useServerFn(saveReportDelivery),retry=useServerFn(retryReportDelivery),qc=useQueryClient();
  const pages=usePagination(data.deliveries);
  return <section className="space-y-5 border-t pt-6"><h2 className="flex items-center gap-2 font-semibold"><CalendarClock className="size-4 text-primary"/>Report delivery · this workspace</h2><form className="space-y-4" onSubmit={async e=>{e.preventDefault();const parsed=deliverySettingsSchema.safeParse({...f,recipients:f.recipients.split(/[\n,;]/).map(v=>v.trim()).filter(Boolean)});if(!parsed.success){toast.error(parsed.error.issues[0]?.message??'Check delivery settings');return;}if(f.enabled&&!confirm('Enable scheduled reports to these recipients? They will receive this workspace’s results only. A verified Email sender is required.'))return;setBusy(true);try{await save({data:parsed.data});await qc.invalidateQueries({queryKey:reportDeliveryOptions.queryKey});toast.success('Report delivery preferences saved');}catch(e){toast.error((e as Error).message);}finally{setBusy(false);}}}>
    <div className="flex items-center justify-between gap-3"><Label htmlFor="report-enabled">Scheduled email delivery</Label><Switch id="report-enabled" checked={f.enabled} onCheckedChange={enabled=>setF({...f,enabled})}/></div>
    <div className="space-y-2"><Label htmlFor="report-recipients">Recipients · one email per line (up to 10)</Label><Textarea id="report-recipients" rows={3} value={f.recipients} onChange={e=>setF({...f,recipients:e.target.value})}/></div>
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"><div className="space-y-2"><Label>Frequency</Label><Select value={f.frequency} onValueChange={frequency=>setF({...f,frequency})}><SelectTrigger aria-label="Report frequency"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="daily">Daily</SelectItem><SelectItem value="weekly">Weekly</SelectItem></SelectContent></Select></div><div className="space-y-2"><Label htmlFor="report-hour">Local hour</Label><Input id="report-hour" type="number" min={0} max={23} value={f.hour} onChange={e=>setF({...f,hour:Number(e.target.value)})}/></div>{f.frequency==='weekly'&&<div className="space-y-2"><Label>Weekday</Label><Select value={String(f.weekday)} onValueChange={v=>setF({...f,weekday:Number(v)})}><SelectTrigger aria-label="Report weekday"><SelectValue/></SelectTrigger><SelectContent>{['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'].map((d,i)=><SelectItem key={d} value={String(i)}>{d}</SelectItem>)}</SelectContent></Select></div>}<div className="space-y-2"><Label htmlFor="report-timezone">Timezone</Label><Input id="report-timezone" value={f.timezone} onChange={e=>setF({...f,timezone:e.target.value})}/></div></div>
    <div className="flex items-center justify-between gap-3"><Label htmlFor="report-digest">Include hot-lead and blocked-outreach digest</Label><Switch id="report-digest" checked={f.digest} onCheckedChange={digest=>setF({...f,digest})}/></div>
    <Button disabled={busy} type="submit"><Save/>{busy?'Saving…':'Save delivery preferences'}</Button></form>
    <div className="space-y-3"><h3 className="text-sm font-semibold">Delivery history</h3><div className="divide-y border-y">{pages.pageRows.map(d=><div key={d.id} className="flex flex-wrap items-center gap-3 py-3"><div className="min-w-0 flex-1"><p className="break-all text-sm">{d.recipient}</p><p className="mt-1 text-xs text-muted-foreground">{d.period_key} · {d.error??(d.provider_id?'Provider receipt recorded':'Awaiting scheduled delivery')}</p></div><Badge variant={d.status==='sent'?'success':'secondary'}>{d.status}</Badge>{d.status==='blocked'&&d.attempts<5&&<Button size="icon" variant="ghost" disabled={busy} title="Retry unsent report" aria-label={`Retry report to ${d.recipient}`} onClick={async()=>{setBusy(true);try{await retry({data:{id:d.id}});await qc.invalidateQueries({queryKey:reportDeliveryOptions.queryKey});toast.success('Unsent report queued');}catch(e){toast.error((e as Error).message);}finally{setBusy(false);}}}><RefreshCw/></Button>}</div>)}{!data.deliveries.length&&<p className="py-6 text-sm text-muted-foreground">No scheduled deliveries yet</p>}</div><ListPagination {...pages}/></div></section>;
}