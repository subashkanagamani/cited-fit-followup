import { createFileRoute, Link } from '@tanstack/react-router';
import { queryOptions, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useState } from 'react';
import { AlertTriangle, Bell, CheckCheck, Flame, MessageSquare, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/crm/PageHeader';
import { ListPagination } from '@/components/crm/ListPagination';
import { usePagination } from '@/hooks/usePagination';
import { listWorkspaceNotifications, readNotifications, saveNotificationPreferences } from '@/lib/agency-rollout.functions';
import { pageHead } from '@/lib/page-head';
import { groupAlerts } from '@/lib/ux-rules';
import { ReportDeliverySettings, reportDeliveryOptions } from '@/components/crm/ReportDeliverySettings';
const options = queryOptions({ queryKey: ['workspace-notifications'], queryFn: () => listWorkspaceNotifications(), refetchInterval: 60000 });
export const Route = createFileRoute('/_authenticated/notifications')({ head: () => pageHead('Notifications', 'Workspace hot-lead alerts, blocked outreach and personal notification preferences.'), loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(options),context.queryClient.ensureQueryData(reportDeliveryOptions)]), component: Notifications });
const KIND: Record<string, { icon: typeof Bell; title: (g: ReturnType<typeof groupAlerts>[number]) => string; to: string; search?: Record<string, string>; cta: string }> = {
  hot_lead: { icon: Flame, title: g => g.title, to: '/inbox', cta: 'Open Inbox' },
  website_chat: { icon: MessageSquare, title: g => g.title || 'Website chat', to: '/inbox', search: { view: 'chats' }, cta: 'Open chat' },
  system_alert: { icon: AlertTriangle, title: g => g.title, to: '/platform-admin', cta: 'Open system health' },
  blocked_campaign: { icon: ShieldAlert, title: g => g.count > 1 ? `${g.count} actions blocked` : '1 action blocked', to: '/linkedin', cta: 'Check sending limits' },
};
const kindOf = (k: string) => KIND[k] ?? KIND['blocked_campaign']!;
const TABS = [['all', 'All'], ['unread', 'Unread'], ['hot_lead', 'Hot leads'], ['website_chat', 'Website chat'], ['blocked_campaign', 'Blocked outreach']] as const;

function Notifications() {
  const { data } = useSuspenseQuery(options), qc = useQueryClient();
  const save = useServerFn(saveNotificationPreferences), read = useServerFn(readNotifications);
  const [tab,setTab] = useState('all'), [busy,setBusy] = useState(false);
  const rows = groupAlerts(data.events).filter(g => tab === 'all' || (tab === 'unread' ? g.unread > 0 : g.kind === tab));
  const pages = usePagination(rows,tab);
  const hasSystem = data.events.some(e => e.kind === 'system_alert');
  const mark = async (ids: string[]) => { if (!ids.length) return;setBusy(true);try { await read({ data:{ ids } });await qc.invalidateQueries({ queryKey:options.queryKey }); }catch(e){toast.error((e as Error).message);}finally{setBusy(false);} };
  return <div className="mx-auto max-w-3xl space-y-6">
    <PageHeader title="Notifications" children={<Button variant="outline" disabled={busy || !data.events.some(e => !e.read)} onClick={() => mark(data.events.filter(e => !e.read).map(e => e.id))}><CheckCheck />Mark all read</Button>}
      tabs={<nav aria-label="Filter notifications" className="page-tabs">{[...TABS, ...(hasSystem ? [['system_alert', 'System'] as const] : [])].map(([k, l]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}</nav>} />
    <div className="divide-y rounded-xl border bg-card">{pages.pageRows.map(g => { const K = kindOf(g.kind); return <article key={g.key} className={`flex items-start gap-3 px-5 py-4 ${g.unread ? '' : 'opacity-70'}`}>
      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-accent text-primary"><K.icon className="size-4" /></span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2"><h2 className="break-words text-sm font-semibold">{K.title(g)}</h2>{g.unread > 0 && <span className="size-2 rounded-full bg-primary" aria-label="Unread" />}</div>
        {g.message && <p className="mt-0.5 break-words text-sm text-muted-foreground">{g.message}</p>}
        <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-muted-foreground"><time>{new Date(g.latest).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</time><Link to={K.to} search={K.search as never} className="font-medium text-primary hover:underline">{K.cta}</Link></div>
      </div>
      {g.unread > 0 && <Button size="icon" variant="ghost" className="size-8" title="Mark read" aria-label="Mark read" disabled={busy} onClick={() => mark(g.ids)}><CheckCheck className="size-4" /></Button>}
    </article>; })}{!rows.length && <div className="py-14 text-center text-sm text-muted-foreground"><Bell className="mx-auto mb-3 size-7 opacity-50" />You’re all caught up.</div>}</div>
    <ListPagination {...pages} />
    <section className="settings-section"><div className="settings-section-head"><div className="min-w-0 flex-1"><h2>Notify me about</h2><p>Your choices for this workspace.</p></div></div><div className="settings-section-body">{([['hot_lead','Hot leads','A prospect shows strong interest.'],['blocked_campaign','Blocked outreach','A send was stopped by a limit or error.'],['daily_digest','Daily summary','A once-a-day roundup.']] as const).map(([key,label,hint]) => <div key={key} className="flex items-center justify-between gap-3 py-3"><div><Label htmlFor={`notify-${key}`}>{label}</Label><p className="text-xs text-muted-foreground">{hint}</p></div><Switch id={`notify-${key}`} checked={data.preferences[key]} disabled={busy} onCheckedChange={async checked => { setBusy(true);try { await save({ data: { ...data.preferences,[key]:checked } });await qc.invalidateQueries({ queryKey:options.queryKey });toast.success('Saved'); }catch(e){toast.error((e as Error).message);}finally{setBusy(false);} }} /></div>)}</div></section>
    <ReportDeliverySettings />
  </div>;
}
