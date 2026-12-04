import { createFileRoute, Link } from '@tanstack/react-router';
import { queryOptions, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useState } from 'react';
import { Bell, CheckCheck, Flame, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PageHeader } from '@/components/crm/PageHeader';
import { ListPagination } from '@/components/crm/ListPagination';
import { usePagination } from '@/hooks/usePagination';
import { listWorkspaceNotifications, readNotifications, saveNotificationPreferences } from '@/lib/agency-rollout.functions';
import { pageHead } from '@/lib/page-head';
import { groupAlerts } from '@/lib/ux-rules';
import { ReportDeliverySettings, reportDeliveryOptions } from '@/components/crm/ReportDeliverySettings';
const options = queryOptions({ queryKey: ['workspace-notifications'], queryFn: () => listWorkspaceNotifications(), refetchInterval: 60000 });
export const Route = createFileRoute('/_authenticated/notifications')({ head: () => pageHead('Notifications', 'Workspace hot-lead alerts, blocked outreach and personal notification preferences.'), loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(options),context.queryClient.ensureQueryData(reportDeliveryOptions)]), component: Notifications });
function Notifications() {
  const { data } = useSuspenseQuery(options), qc = useQueryClient();
  const save = useServerFn(saveNotificationPreferences), read = useServerFn(readNotifications);
  const [tab,setTab] = useState('all'), [busy,setBusy] = useState(false);
  const rows = groupAlerts(data.events).filter(g => tab === 'all' || (tab === 'unread' ? g.unread > 0 : g.kind === tab));
  const pages = usePagination(rows,tab);
  const recent = data.events.filter(e => Date.parse(e.created_at) >= Date.now()-86400000);
  const mark = async (ids: string[]) => { if (!ids.length) return;setBusy(true);try { await read({ data:{ ids } });await qc.invalidateQueries({ queryKey:options.queryKey }); }catch(e){toast.error((e as Error).message);}finally{setBusy(false);} };
  return <div className="space-y-6"><PageHeader title="Notifications" children={<Button variant="outline" disabled={busy || !data.events.some(e => !e.read)} onClick={() => mark(data.events.filter(e => !e.read).map(e => e.id))}><CheckCheck />Mark all read</Button>} />
    {data.preferences.daily_digest && <section className="border-y py-5"><h2 className="mb-3 font-semibold">Last 24 hours</h2><div className="flex flex-wrap gap-6 text-sm"><span><strong className="text-xl">{recent.filter(e => e.kind === 'hot_lead').length}</strong> hot-lead alerts</span><span><strong className="text-xl">{recent.filter(e => e.kind === 'blocked_campaign').length}</strong> blocked-outreach alerts</span><span><strong className="text-xl">{recent.filter(e => !e.read).length}</strong> unread</span></div></section>}
    <Tabs value={tab} onValueChange={setTab}><TabsList className="h-auto flex-wrap"><TabsTrigger value="all">All</TabsTrigger><TabsTrigger value="unread">Unread</TabsTrigger><TabsTrigger value="hot_lead">Hot leads</TabsTrigger><TabsTrigger value="blocked_campaign">Blocked outreach</TabsTrigger></TabsList></Tabs>
    <div className="divide-y border-y">{pages.pageRows.map(g => <article key={g.key} className={`flex items-start gap-3 py-4 ${g.unread ? '' : 'text-muted-foreground'}`}><span className="mt-1 text-primary">{g.kind === 'hot_lead' ? <Flame className="size-5" /> : <ShieldAlert className="size-5" />}</span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="break-words font-medium">{g.kind === 'hot_lead' ? g.title : g.count > 1 ? `${g.count} actions blocked` : '1 action blocked'}</h2>{g.unread > 0 && <Badge variant="secondary">New</Badge>}</div><p className="mt-1 break-words text-sm">{g.message}</p><p className="mt-2 text-xs text-muted-foreground">{g.count > 1 ? `Latest ${new Date(g.latest).toLocaleString()}` : new Date(g.latest).toLocaleString()}</p><Button asChild variant="link" size="sm" className="px-0"><Link to={g.kind === 'hot_lead' ? '/inbox' : '/linkedin'}>{g.kind === 'hot_lead' ? 'Open inbox' : 'Check sending limits'}</Link></Button></div>{g.unread > 0 && <Button size="icon" variant="ghost" title="Mark read" aria-label="Mark read" disabled={busy} onClick={() => mark(g.ids)}><CheckCheck /></Button>}</article>)}{!rows.length && <div className="py-14 text-center text-muted-foreground"><Bell className="mx-auto mb-3 size-8" />Nothing here.</div>}</div><ListPagination {...pages} />
    <section className="space-y-4 border-t pt-5"><h2 className="font-semibold">My preferences · this workspace</h2><div className="divide-y">{([['hot_lead','Hot-lead alerts'],['blocked_campaign','Blocked-campaign alerts'],['daily_digest','Daily summary']] as const).map(([key,label]) => <div key={key} className="flex items-center justify-between gap-3 py-3"><Label htmlFor={`notify-${key}`}>{label}</Label><Switch id={`notify-${key}`} checked={data.preferences[key]} disabled={busy} onCheckedChange={async checked => { setBusy(true);try { await save({ data: { ...data.preferences,[key]:checked } });await qc.invalidateQueries({ queryKey:options.queryKey });toast.success('Preference saved'); }catch(e){toast.error((e as Error).message);}finally{setBusy(false);} }} /></div>)}</div></section>
    <ReportDeliverySettings />
  </div>;
}