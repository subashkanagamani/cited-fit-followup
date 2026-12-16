import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { ConsoleOverview, ConsolePlans, ConsoleSettings, ConsoleWorkspaces } from '@/components/admin/ConsoleViews';
import { setConsoleAdmin } from '@/lib/platform-console.functions';
import { PeopleData } from '@/components/admin/PeopleData';
import { getPlatformStats, getPlatformWorkspace, addPlatformWorkspaceNote, setPlatformWorkspaceStatusAudited, listPlatformUsers, setPlatformUserAccess, getPlatformHealth, setInquiryStatus } from '@/lib/platform-admin.functions';
import { pageHead } from '@/lib/page-head';
import { PageHeader } from '@/components/crm/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { usePagination } from '@/hooks/usePagination';
import { ListPagination } from '@/components/crm/ListPagination';

const TABS = [['overview', 'Overview'], ['workspaces', 'Workspaces & billing'], ['users', 'Users'], ['plans', 'Plans & pricing'], ['people', 'People data'], ['settings', 'Settings'], ['health', 'Health'], ['enquiries', 'Enquiries'], ['audit', 'Audit log']] as const;
type Tab = typeof TABS[number][0];
export const Route = createFileRoute('/_authenticated/platform-admin')({ validateSearch: (s: Record<string, unknown>): { tab?: Tab } => (TABS.some(([k]) => k === s['tab']) ? { tab: s['tab'] as Tab } : {}), head: () => pageHead('Platform administration', 'Restricted platform metrics, workspaces, users, audit and health.'), component: Admin });

const fmt = (d?: string | null) => (d ? new Date(d).toLocaleString() : '—');
const errMsg = (e: unknown) => (e as Error).message;

function Admin() {
  const tab = Route.useSearch().tab ?? 'overview';
  const navigate = Route.useNavigate();
  const loadStats = useServerFn(getPlatformStats);
  const { error } = useQuery({ queryKey: ['platform-stats'], queryFn: () => loadStats(), retry: false });
  if (error) return <div className="space-y-6"><PageHeader title="Platform administration" /><p role="alert" className="text-destructive">Platform administrator access required.</p></div>;
  return (
    <div className="space-y-6">
      <PageHeader title="Platform administration" subtitle="Revenue, users, usage, plans and limits across every workspace." />
      <Tabs value={tab} onValueChange={(v) => void navigate({ search: { tab: v as Tab } })}>
        <TabsList className="flex-wrap h-auto">{TABS.map(([k, label]) => <TabsTrigger key={k} value={k}>{label}</TabsTrigger>)}</TabsList>
        <TabsContent value="overview"><ConsoleOverview /></TabsContent>
        <TabsContent value="workspaces"><ConsoleWorkspaces detail={(id) => <WorkspaceDetail id={id} />} /></TabsContent>
        <TabsContent value="users"><Users /></TabsContent>
        <TabsContent value="plans"><ConsolePlans /></TabsContent>
        <TabsContent value="people"><PeopleData /></TabsContent>
        <TabsContent value="settings"><ConsoleSettings /></TabsContent>
        <TabsContent value="health"><Health part="health" /></TabsContent>
        <TabsContent value="enquiries"><Health part="enquiries" /></TabsContent>
        <TabsContent value="audit"><Health part="audit" /></TabsContent>
      </Tabs>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return <div className="rounded-lg border bg-card p-4"><p className="text-xs text-muted-foreground">{label}</p><p className={`mt-1 text-2xl font-semibold ${tone ?? ''}`}>{value.toLocaleString()}</p></div>;
}

function WorkspaceDetail({ id }: { id: string }) {
  const load = useServerFn(getPlatformWorkspace);
  const addNote = useServerFn(addPlatformWorkspaceNote);
  const setStatus = useServerFn(setPlatformWorkspaceStatusAudited);
  const qc = useQueryClient();
  const [note, setNote] = useState('');
  const { data, error } = useQuery({ queryKey: ['platform-workspace', id], queryFn: () => load({ data: { id } }) });
  if (error) return <p className="text-destructive">{errMsg(error)}</p>;
  if (!data) return <p>Loading…</p>;
  const w = data.workspace;
  const refresh = () => { qc.invalidateQueries({ queryKey: ['platform-workspace', id] }); qc.invalidateQueries({ queryKey: ['platform-overview'] }); qc.invalidateQueries({ queryKey: ['platform-health'] }); };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2 text-sm"><Badge variant={w.status === 'active' ? 'secondary' : 'destructive'}>{w.status}</Badge><span className="text-muted-foreground">Created {fmt(w.created_at)}</span>
        <Button size="sm" variant={w.status === 'active' ? 'destructive' : 'default'} className="ml-auto" onClick={async () => { const status = w.status === 'active' ? 'suspended' : 'active'; if (!confirm(`${status === 'active' ? 'Restore' : 'Suspend'} ${w.name}?`)) return; try { await setStatus({ data: { id, status } }); refresh(); } catch (e) { toast.error(errMsg(e)); } }}>{w.status === 'active' ? 'Suspend' : 'Restore'}</Button></div>
      <div className="grid grid-cols-3 gap-2"><Stat label="Leads" value={data.contacts} /><Stat label="Campaigns" value={data.campaigns.length} /><Stat label="Members" value={data.members.length} /></div>
      <p className="text-sm">Plan: {data.subscription ? `${data.subscription.plan_key} · ${data.subscription.status} · ${data.subscription.seats} seats` : 'No subscription'}</p>
      <Section title="Members">{data.members.map((m) => <Row key={m.user_id} a={m.email ?? m.user_id} b={m.role} />)}</Section>
      <Section title="Connected accounts">{[...data.accounts.map((a) => <Row key={a.id} a={`LinkedIn · ${a.name ?? 'Account'}`} b={a.paused ? 'paused' : a.status} err={a.last_error} />), ...data.mailboxes.map((m) => <Row key={m.id} a={`Mailbox · ${m.email}`} b={m.paused ? 'paused' : m.status} err={m.last_error} />)]}</Section>
      <Section title="Campaigns">{data.campaigns.map((c) => <Row key={c.id} a={`${c.channel} · ${c.name}`} b={c.status} />)}</Section>
      <Section title="Usage, last 30 days">{data.usage.map((u) => <Row key={u.meter} a={u.meter} b={u.total.toLocaleString()} />)}</Section>
      <Section title="Internal notes">
        <form className="space-y-2" onSubmit={async (e) => { e.preventDefault(); try { await addNote({ data: { id, body: note } }); setNote(''); refresh(); } catch (er) { toast.error(errMsg(er)); } }}><Textarea value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} placeholder="Visible to platform administrators only" /><Button size="sm" disabled={!note.trim()}>Add note</Button></form>
        {data.notes.map((n) => <div key={n.id} className="border-b py-2 text-sm"><p className="whitespace-pre-wrap">{n.body}</p><p className="text-xs text-muted-foreground">{fmt(n.created_at)}</p></div>)}
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const empty = Array.isArray(children) && children.length === 0;
  return <div><h3 className="mb-2 text-sm font-semibold">{title}</h3>{empty ? <p className="text-sm text-muted-foreground">None</p> : children}</div>;
}
function Row({ a, b, err }: { a: string; b: string; err?: string | null }) {
  return <div className="border-b py-2 text-sm"><div className="flex justify-between gap-2"><span className="truncate">{a}</span><span className="text-muted-foreground">{b}</span></div>{err && <p className="text-xs text-destructive">{err}</p>}</div>;
}

function Users() {
  const load = useServerFn(listPlatformUsers);
  const setAccess = useServerFn(setPlatformUserAccess);
  const setAdmin = useServerFn(setConsoleAdmin);
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const { data, isPending } = useQuery({ queryKey: ['platform-users', page, q], queryFn: () => load({ data: { page, search: q } }) });
  return (
    <div className="space-y-4 pt-4">
      <form className="flex max-w-md gap-2" onSubmit={(e) => { e.preventDefault(); setPage(1); setQ(search.trim()); }}><Input placeholder="Search by email" value={search} onChange={(e) => setSearch(e.target.value)} /><Button variant="outline">Search</Button></form>
      {isPending ? <p>Loading users…</p> : <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{['Email', 'Workspaces', 'Signed up', 'Last sign-in', 'Access', ''].map((h) => <th className="p-3" key={h}>{h}</th>)}</tr></thead>
        <tbody>{data?.users.map((u) => <tr key={u.id} className="border-b"><td className="p-3 font-medium">{u.email}{u.platformAdmin && <Badge className="ml-2">Admin</Badge>}</td><td className="p-3 text-xs">{u.workspaces.join(', ') || '—'}</td><td className="p-3">{fmt(u.createdAt)}</td><td className="p-3">{fmt(u.lastSignIn)}</td><td className="p-3"><Badge variant={u.disabled ? 'destructive' : 'secondary'}>{u.disabled ? 'Disabled' : 'Active'}</Badge></td>
          <td className="p-3">{!u.platformAdmin && <Button size="sm" variant="outline" onClick={async () => { if (!confirm(`${u.disabled ? 'Enable' : 'Disable'} ${u.email}?`)) return; try { await setAccess({ data: { id: u.id, disabled: !u.disabled } }); qc.invalidateQueries({ queryKey: ['platform-users'] }); qc.invalidateQueries({ queryKey: ['platform-health'] }); } catch (e) { toast.error(errMsg(e)); } }}>{u.disabled ? 'Enable' : 'Disable'}</Button>}
            <Button size="sm" variant="ghost" className="ml-1" onClick={async () => { if (!confirm(`${u.platformAdmin ? 'Remove platform admin access from' : 'Give platform admin access to'} ${u.email}?`)) return; try { await setAdmin({ data: { id: u.id, admin: !u.platformAdmin } }); qc.invalidateQueries({ queryKey: ['platform-users'] }); } catch (e) { toast.error(errMsg(e)); } }}>{u.platformAdmin ? 'Remove admin' : 'Make admin'}</Button></td></tr>)}</tbody></table></div>}
      {!q && <div className="flex gap-2"><Button size="sm" variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button><span className="self-center text-sm">Page {page}</span><Button size="sm" variant="outline" disabled={!data?.hasMore} onClick={() => setPage(page + 1)}>Next</Button></div>}
    </div>
  );
}

function Health({ part }: { part: 'health' | 'enquiries' | 'audit' }) {
  const load = useServerFn(getPlatformHealth);
  const setStatus = useServerFn(setInquiryStatus);
  const qc = useQueryClient();
  const [filter, setFilter] = useState<'open' | 'resolved'>('open');
  const { data } = useQuery({ queryKey: ['platform-health'], queryFn: () => load() });
  const issues = usePagination(data?.issues ?? []);
  const auditRows = usePagination(data?.audit ?? []);
  const inq = usePagination((data?.inquiries ?? []).filter((i) => i.status === filter));
  if (!data) return <p className="pt-4">Loading…</p>;
  if (part === 'health') return (
    <div className="space-y-6 pt-4">
      <Section title="Scheduled jobs">{data.jobs.length ? data.jobs.map((j) => <Row key={j.name} a={`${j.ok ? '●' : '▲'} ${j.label}`} b={`${j.ok ? 'Running' : 'Needs attention'} · last success ${j.last_ok_at ? fmt(j.last_ok_at) : 'never'}${j.failures ? ` · ${j.failures} failures in a row` : ''}${j.duration_ms != null ? ` · ${Math.round(j.duration_ms / 100) / 10}s` : ''}`} err={j.error} />) : <p className="text-sm text-muted-foreground">No job runs recorded yet.</p>}</Section>
      <Section title="Accounts reporting errors">{data.accounts.map((a) => <Row key={a.id} a={`${a.kind} · ${a.label} · ${a.workspace}`} b={a.paused ? 'paused' : ''} err={a.error} />)}</Section>
      <div><h3 className="mb-2 text-sm font-semibold">Failed sends, last 7 days</h3>{issues.pageRows.length ? <><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{['When', 'Source', 'Workspace', 'Error'].map((h) => <th className="p-2" key={h}>{h}</th>)}</tr></thead><tbody>{issues.pageRows.map((i) => <tr key={i.id} className="border-b"><td className="p-2 whitespace-nowrap">{fmt(i.at)}</td><td className="p-2">{i.source}</td><td className="p-2">{i.workspace}</td><td className="p-2 text-destructive">{i.error}</td></tr>)}</tbody></table></div><ListPagination {...issues} /></> : <p className="text-sm text-muted-foreground">No failures.</p>}</div>
    </div>
  );
  if (part === 'audit') return (
    <div className="space-y-3 pt-4">{auditRows.pageRows.length ? <><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{['When', 'Administrator', 'Action', 'Target'].map((h) => <th className="p-2" key={h}>{h}</th>)}</tr></thead><tbody>{auditRows.pageRows.map((a) => <tr key={a.id} className="border-b"><td className="p-2 whitespace-nowrap">{fmt(a.created_at)}</td><td className="p-2">{a.actor}</td><td className="p-2">{a.action}</td><td className="p-2 text-xs">{a.target_type} {a.target_id}</td></tr>)}</tbody></table></div><ListPagination {...auditRows} /></> : <p className="text-sm text-muted-foreground">No administrator actions recorded yet.</p>}</div>
  );
  return (
    <div className="space-y-3 pt-4">
      <div className="flex gap-2">{(['open', 'resolved'] as const).map((s) => <Button key={s} size="sm" variant={filter === s ? 'default' : 'outline'} onClick={() => setFilter(s)}>{s === 'open' ? 'Open' : 'Resolved'}</Button>)}</div>
      {inq.pageRows.map((i) => <article key={i.id} className="border-b py-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="font-medium">{i.name} · <a className="text-primary" href={`mailto:${i.email}`}>{i.email}</a></p><Button size="sm" variant="outline" onClick={async () => { try { await setStatus({ data: { id: i.id, status: i.status === 'open' ? 'resolved' : 'open' } }); qc.invalidateQueries({ queryKey: ['platform-health'] }); } catch (e) { toast.error(errMsg(e)); } }}>{i.status === 'open' ? 'Mark resolved' : 'Reopen'}</Button></div><p className="mt-2 whitespace-pre-wrap text-sm">{i.message}</p><p className="text-xs text-muted-foreground">{fmt(i.created_at)}</p></article>)}
      {!inq.pageRows.length && <p className="text-sm text-muted-foreground">No {filter} enquiries.</p>}
      <ListPagination {...inq} />
    </div>
  );
}
