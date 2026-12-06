import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useRows } from '@/lib/crm-data';
import { listMailboxes } from '@/lib/mailboxes.functions';
import { listWhatsappTemplates } from '@/lib/integrations.functions';
import type { SequenceStep } from '@/lib/sequence-graph';
import { STEP_INFO, stepDays, builderChecks } from '@/lib/campaign-steps';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { CampaignWrite, ChecksList, type AiBrief } from './CampaignWrite';

type EmailDraft = { id: string; name: string; status: string; steps: { type: string; delay_days: number; subject?: string; body?: string; new_thread?: boolean }[]; settings: { start_hour: number; end_hour: number; days: number[]; tz: string; stop_on_reply: boolean; list_id?: string; sending_account_id?: string; ai_brief?: AiBrief } };
const TABS = ['Audience','Channels & steps','Write','Sending','Review'];
/** Standalone email and WhatsApp drafts use their existing channel records, not a LinkedIn account or new sender. */
export function ChannelCampaignWizard({ channel, onClose, emailDraft }: { channel: 'email' | 'whatsapp'; onClose: () => void; emailDraft?: EmailDraft }) {
  const qc = useQueryClient(), boxesFn = useServerFn(listMailboxes), waFn = useServerFn(listWhatsappTemplates);
  const { data: lists = [] } = useRows('contact_lists'), { data: people = [] } = useRows('contacts'), { data: companies = [] } = useRows('companies');
  const boxes = useQuery({ queryKey: ['mailboxes'], queryFn: () => boxesFn(), enabled: channel === 'email' });
  const approved = useQuery({ queryKey: ['whatsapp-templates'], queryFn: () => waFn(), enabled: channel === 'whatsapp', retry: false });
  const [tab,setTab] = useState(0), [name,setName] = useState(emailDraft?.name ?? ''), [listId,setListId] = useState(emailDraft?.settings.list_id ?? ''), [mailbox,setMailbox] = useState(emailDraft?.settings.sending_account_id ?? '');
  const [tz,setTz] = useState(emailDraft?.settings.tz ?? 'Asia/Kolkata'), [start,setStart] = useState(emailDraft?.settings.start_hour ?? 9), [end,setEnd] = useState(emailDraft?.settings.end_hour ?? 18), [days,setDays] = useState(emailDraft?.settings.days ?? [1,2,3,4,5]), [stop,setStop] = useState(emailDraft?.settings.stop_on_reply ?? true), [scheduled,setScheduled] = useState('');
  const [steps,setSteps] = useState<SequenceStep[]>(emailDraft ? emailDraft.steps.map(s => ({ a: 'send_email', d: s.delay_days, m: `${s.subject ?? ''}\n${s.body ?? ''}` })) : [{ a: channel === 'email' ? 'send_email' : 'send_whatsapp', d: 0, m: '' }]);
  const [brief,setBrief] = useState<AiBrief>(emailDraft?.settings.ai_brief ?? { offer: '', tone: 'Friendly, short', goal: 'Start a conversation' });
  const [template,setTemplate] = useState(''), [values,setValues] = useState<string[]>([]), [busy,setBusy] = useState(false);
  const list = lists.find(l => l.id === listId), ids = (list?.contact_ids ?? []) as string[];
  const leads = people.filter(p => ids.includes(p.id)).map(p => ({ ...p, companies: { name: companies.find(c => c.id === p.company_id)?.name ?? '' } }));
  const t = approved.data?.find(t => `${t.name}|${t.language}` === template);
  const params = t ? new Set([...t.body.matchAll(/\{\{(\d+)\}\}/g)].map(m => m[1])).size : 0;
  const checks = builderChecks(steps, leads);
  const save = async () => {
    if (!name.trim() || !listId) { setTab(0); toast.error('Give the campaign a name and choose a list'); return; }
    if (channel === 'email' && (!days.length || start >= end)) { setTab(3); toast.error('Choose working days and a valid sending window'); return; }
    try { new Intl.DateTimeFormat('en',{timeZone:tz}).format(); } catch { setTab(3); toast.error('Choose a valid timezone'); return; }
    setBusy(true);
    try {
      if (channel === 'email') {
        const row = { name: name.trim(), status: emailDraft?.status ?? 'paused', steps: steps.map(s => { const [subject = '', ...lines] = s.m.split('\n'); return { type: 'email', delay_days: s.d, subject, body: lines.join('\n'), new_thread: emailDraft?.steps[steps.indexOf(s)]?.new_thread ?? false }; }), settings: { ...emailDraft?.settings, start_hour: start, end_hour: end, days, tz, stop_on_reply: stop, suggested_contact_ids: ids, list_id: listId, sending_account_id: mailbox, ai_brief: brief } };
        const r = emailDraft ? await supabase.from('email_sequences').update(row).eq('id', emailDraft.id).select('id').single() : await supabase.from('email_sequences').insert(row); if (r.error) throw r.error;
      } else {
        const r = await supabase.from('whatsapp_campaigns').insert({ name: name.trim(), audience_type: 'list', list_id: listId, status: 'draft', template_name: t?.name ?? "", template_language: t?.language ?? 'en', message: values.join('|'), scheduled_at: scheduled ? new Date(scheduled).toISOString() : null }); if (r.error) throw r.error;
      }
      await Promise.all([qc.invalidateQueries({queryKey:['email-sequences']}),qc.invalidateQueries({queryKey:['whatsapp_campaigns']})]);
      toast.success('Campaign draft saved. Nothing was sent.'); onClose();
    } catch(e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return <Dialog open onOpenChange={o => !o && onClose()}><DialogContent className="campaign-dialog flex h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] max-w-[1600px] flex-col gap-0 p-0"><DialogTitle className="sr-only">New {channel === 'email' ? 'Email' : 'WhatsApp'} campaign</DialogTitle><DialogDescription className="sr-only">Campaign draft</DialogDescription>
    <nav aria-label="Campaign steps" className="grid grid-cols-5 border-b pr-10">{TABS.map((t,i) => <Button key={t} variant="ghost" aria-current={tab===i?'step':undefined} className={`h-auto whitespace-normal rounded-none border-b-2 px-2 py-4 text-xs sm:text-sm ${tab===i?'border-primary text-primary':'border-transparent text-muted-foreground'}`} onClick={()=>setTab(i)}>{i+1}. {t}</Button>)}</nav>
    <div className="min-h-0 min-w-0 flex-1 overflow-y-auto p-4 sm:p-6">
      {tab===0&&<div className="mx-auto max-w-3xl space-y-5"><label className="block space-y-2 text-sm font-medium">Campaign name<Input aria-label="Campaign name" value={name} maxLength={200} onChange={e=>setName(e.target.value)} /></label><h2 className="text-lg font-semibold">Lists of prospects</h2><div className="grid gap-3 sm:grid-cols-2">{lists.map(l=><Button key={l.id} variant="outline" className={`h-auto items-start whitespace-normal p-4 text-left ${listId===l.id?'border-primary bg-accent':''}`} onClick={()=>setListId(l.id)}><span>{l.name}<span className="mt-1 block text-sm text-muted-foreground">{l.contact_ids?.length??0} prospects</span></span></Button>)}</div>{!lists.length&&<p className="text-sm text-muted-foreground">Create a list in Prospects before adding an audience.</p>}</div>}
      {tab===1&&<div className="mx-auto max-w-3xl space-y-5"><h2 className="text-lg font-semibold">{channel==='email'?'Email steps':'WhatsApp Business'}</h2><ol className="divide-y">{steps.map((s,i)=><li key={i} className="flex items-center gap-3 py-4"><p className="min-w-0 flex-1 font-medium">{STEP_INFO[s.a].title} · Day {stepDays(steps)[i]}</p>{i>0&&<label className="text-sm">Wait days<Input className="w-20" type="number" min={0} max={60} value={s.d} onChange={e=>setSteps(steps.map((s,j)=>j===i?{...s,d:Math.max(0,Math.min(60,Number(e.target.value)))}:s))} /></label>}{channel==='email'&&steps.length>1&&<Button variant="ghost" size="icon" aria-label={`Remove step ${i+1}`} onClick={()=>setSteps(steps.filter((_,j)=>j!==i))}><Trash2 /></Button>}</li>)}</ol>{channel==='email'&&<Button variant="outline" onClick={()=>setSteps([...steps,{a:'send_email',d:2,m:''}])}><Plus />Add email</Button>}{channel==='whatsapp'&&<p className="text-sm text-muted-foreground">Only provider-approved templates can be sent.</p>}</div>}
      {tab===2&&(channel==='email'?<CampaignWrite steps={steps} setSteps={setSteps} brief={brief} setBrief={setBrief} leads={leads} senderName={boxes.data?.find(b=>b.id===mailbox)?.name||'You'} onAddStep={()=>setTab(1)}/>:<div className="mx-auto max-w-3xl space-y-4"><h2 className="text-xl font-semibold">Approved WhatsApp template</h2><Select value={template} onValueChange={v=>{setTemplate(v);setValues([]);setSteps([{a:'send_whatsapp',d:0,m:v}]);}}><SelectTrigger aria-label="Campaign WhatsApp template"><SelectValue placeholder="Choose an approved template"/></SelectTrigger><SelectContent>{approved.data?.filter(t=>t.status==='APPROVED').map(t=><SelectItem key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>{t.name} · {t.language}</SelectItem>)}</SelectContent></Select>{approved.error&&<p role="alert" className="text-sm text-muted-foreground">Connect WhatsApp Business to load approved templates.</p>}{t&&<p className="whitespace-pre-wrap rounded-lg border bg-card p-5">{t.body}</p>}{Array.from({length:params},(_,i)=><label key={i} className="block space-y-1 text-sm">Value {i+1}<Input aria-label={`Campaign template value ${i+1}`} maxLength={300} value={values[i]??''} onChange={e=>setValues(v=>Array.from({length:params},(_,j)=>j===i?e.target.value:v[j]??''))}/></label>)}<ChecksList checks={checks}/></div>)}
      {tab===3&&<div className="mx-auto max-w-xl space-y-5"><h2 className="text-xl font-semibold">Sending</h2>{channel==='email'?<><Select value={mailbox} onValueChange={setMailbox}><SelectTrigger aria-label="Campaign mailbox"><SelectValue placeholder="Choose a connected mailbox"/></SelectTrigger><SelectContent>{boxes.data?.map(b=><SelectItem key={b.id} value={b.id}>{b.email}</SelectItem>)}</SelectContent></Select><label className="block space-y-2 text-sm">Timezone<Input value={tz} onChange={e=>setTz(e.target.value)}/></label><div className="flex flex-wrap gap-2">{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((d,i)=><Button key={d} size="sm" variant={days.includes(i)?'default':'outline'} onClick={()=>setDays(days.includes(i)?days.filter(x=>x!==i):[...days,i])}>{d}</Button>)}</div><div className="grid grid-cols-2 gap-3"><label className="text-sm">Start hour<Input type="number" min={0} max={23} value={start} onChange={e=>setStart(Number(e.target.value))}/></label><label className="text-sm">End hour<Input type="number" min={1} max={24} value={end} onChange={e=>setEnd(Number(e.target.value))}/></label></div><label className="flex justify-between gap-3 text-sm">Stop on reply<Switch checked={stop} onCheckedChange={setStop}/></label></>:<><p className="text-sm text-muted-foreground">Uses your connected WhatsApp Business account.</p><label className="block space-y-2 text-sm">Scheduled date<Input type="datetime-local" value={scheduled} onChange={e=>setScheduled(e.target.value)}/></label></>}</div>}
      {tab===4&&<div className="mx-auto max-w-3xl space-y-5"><h2 className="text-xl font-semibold">Review {name||'campaign'}</h2><p>{ids.length} prospects · {list?.name||'No list'}</p><ol className="divide-y">{steps.map((s,i)=><li key={i} className="py-4"><p className="font-semibold">Day {stepDays(steps)[i]} · {STEP_INFO[s.a].title}</p><p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted-foreground">{channel==='whatsapp'?t?.body||'No approved template selected':s.m||'Not written yet'}</p></li>)}</ol><ChecksList checks={checks}/><p className="text-sm text-muted-foreground">Saved as a draft. {channel==='email'?'Add recipients and resume it from Email campaigns when ready.':'Send or schedule it from WhatsApp campaigns when ready.'}</p></div>}
    </div><footer className="flex shrink-0 flex-wrap justify-end gap-2 border-t p-4">{tab>0&&<Button variant="outline" onClick={()=>setTab(tab-1)}>Back</Button>}<Button variant="outline" disabled={busy} onClick={save}>Save draft</Button>{tab<4?<Button onClick={()=>setTab(tab+1)}>Continue to {TABS[tab+1]}</Button>:<Button disabled={busy} onClick={save}>Finish & save draft</Button>}</footer>
  </DialogContent></Dialog>;
}
