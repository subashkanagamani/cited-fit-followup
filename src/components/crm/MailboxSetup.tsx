import { queryOptions, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useState } from 'react';
import { CheckCircle2, ShieldAlert, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { mailboxReadiness } from '@/lib/agency-rollout';
import { configureMailboxSetup, mailboxSetupData } from '@/lib/agency-rollout.functions';
import { checkMailboxConnection, listMailboxes, updateMailbox } from '@/lib/mailboxes.functions';
import { useWorkspaceRole } from '@/lib/workspace';

export const mailboxSetupOptions = queryOptions({ queryKey: ['mailbox-setup'], queryFn: () => mailboxSetupData() });
export function MailboxSetup({ accounts }: { accounts: Awaited<ReturnType<typeof listMailboxes>> }) {
  const { data } = useSuspenseQuery(mailboxSetupOptions), role = useWorkspaceRole(), qc = useQueryClient();
  const configure = useServerFn(configureMailboxSetup), update = useServerFn(updateMailbox), check = useServerFn(checkMailboxConnection);
  const [busy,setBusy] = useState('');
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey:['mailboxes'] }),qc.invalidateQueries({ queryKey:['mailbox-setup'] })]);
  const run = async (id:string, action:()=>Promise<unknown>, message:string) => { setBusy(id);try{await action();await refresh();toast.success(message);}catch(e){toast.error((e as Error).message);}finally{setBusy('');} };
  return <section className="space-y-4 border-y py-5"><div><h2 className="font-semibold">Mailbox readiness</h2><p className="mt-1 text-xs text-muted-foreground">Primary domain: {data.primaryDomain ?? 'Not configured'}</p></div><div className="divide-y">{accounts.map(m => {
    const setup=data.setup.find(s=>s.mailbox_id===m.id), cold=setup?.cold_outreach ?? false, ready=mailboxReadiness(m,data.primaryDomain,cold), canEdit=m.mine || role.data==='owner' || role.data==='admin';
    return <div key={m.id} className="space-y-3 py-4"><div className="flex flex-wrap items-center gap-3">{ready.ready ? <CheckCircle2 className="size-5 text-success" /> : <ShieldAlert className="size-5 text-warning" />}<span className="min-w-0 flex-1 break-all text-sm font-medium">{m.email}</span><Badge variant={ready.ready?'success':'secondary'}>{ready.ready?'Account checks passed':'Needs attention'}</Badge>{canEdit && <Button variant="outline" size="sm" disabled={!!busy} onClick={()=>run(m.id,()=>check({data:{id:m.id}}),'Connection checked; no email sent')}><RefreshCw />{busy===m.id?'Checking…':'Check connection'}</Button>}</div>
    <div className="flex flex-wrap items-center gap-3 text-xs"><span>{m.daily_limit} / mailbox / day</span><span>{cold?`${setup?.domain_daily_limit ?? 125} / domain / day`:'Original domain settings'}</span><span>{m.provider==='MAIL'?'Reply sync unavailable':'Google / Microsoft thread sync'}</span><span>DNS / warm-up / placement: not verified</span></div>
    {!!ready.reasons.length && <ul className="space-y-1 text-xs text-warning">{ready.reasons.map(r=><li key={r}>{r}</li>)}</ul>}
    <div className="flex flex-wrap items-center justify-between gap-3"><label className="flex items-center gap-2 text-sm"><Switch aria-label={`Cold outreach safeguards for ${m.email}`} checked={cold} disabled={!canEdit||!!busy} onCheckedChange={value=>{if(!confirm(value?'Apply cold outreach domain safeguards to this mailbox? The primary domain will be blocked.':'Use this as a non-cold mailbox? Consent checks and sending limits still apply.'))return;run(m.id,()=>configure({data:{mailboxId:m.id,cold:value}}),'Mailbox setup saved');}} />Cold outreach safeguards{!setup && <Badge variant="secondary">Existing setup preserved</Badge>}</label>{cold&&m.daily_limit>25&&canEdit&&<Button size="sm" variant="outline" disabled={!!busy} onClick={()=>{if(confirm('Lower this mailbox to 25 sends per day? Existing campaigns retain all other settings.'))run(m.id,()=>update({data:{id:m.id,daily_limit:25}}),'Daily limit set to 25');}}>Set 25 / day</Button>}</div></div>;
  })}</div></section>;
}