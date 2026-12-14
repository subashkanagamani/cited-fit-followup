import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { usePagination } from '@/hooks/usePagination';
import { ListPagination } from '@/components/crm/ListPagination';
import { getConsoleOverview, listConsolePlans, listConsoleWorkspaces, saveConsolePlan, saveConsoleSettings, updateConsoleWorkspace } from '@/lib/platform-console.functions';
import { LIMIT_KEYS, LIMIT_LABEL, formatINR, perMonthYearly, planLines, type CatalogPlan, type LimitKey } from '@/lib/plan-catalog';

const errMsg = (e: unknown) => (e as Error).message;
const inr = (minor: number) => formatINR(minor);
const shortDate = (d?: string | null) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const ago = (d?: string | null) => { if (!d) return '—'; const h = (Date.now() - new Date(d).getTime()) / 3600000; return h < 1 ? 'just now' : h < 24 ? `${Math.round(h)} h ago` : `${Math.round(h / 24)} d ago`; };

function Kpi({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: string; tone?: string }) {
  return <div className="rounded-xl border bg-card p-4"><p className="text-xs text-muted-foreground">{label}</p><p className={`mt-1 text-2xl font-semibold tabular-nums ${tone ?? ''}`}>{value}</p>{hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}</div>;
}
function Panel({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return <section className="rounded-xl border bg-card p-5"><div className="mb-3 flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">{title}</h3>{action}</div>{children}</section>;
}
/** Small column chart: one series, or two stacked. Values are shown on hover. */
function Columns({ rows, a, b, aLabel, bLabel }: { rows: { day: string; [k: string]: number | string }[]; a: string; b?: string; aLabel: string; bLabel?: string }) {
  const max = Math.max(1, ...rows.map(r => Number(r[a]) + (b ? Number(r[b]) : 0)));
  return (
    <div>
      <div className="flex h-36 items-end gap-[3px]">
        {rows.map(r => { const va = Number(r[a]), vb = b ? Number(r[b]) : 0; return (
          <div key={r.day} className="flex flex-1 flex-col justify-end" title={`${r.day}: ${aLabel} ${va}${b ? ` · ${bLabel} ${vb}` : ''}`} style={{ height: '100%' }}>
            {b && <div className="rounded-t-sm bg-primary/35" style={{ height: `${(vb / max) * 100}%` }} />}
            <div className={`${b && vb ? '' : 'rounded-t-sm'} bg-primary`} style={{ height: `${Math.max(va ? 2 : 0, (va / max) * 100)}%` }} />
          </div>
        ); })}
      </div>
      <div className="mt-2 flex justify-between text-[11px] text-muted-foreground"><span>{rows[0]?.day.slice(5)}</span><span className="flex gap-3"><span className="flex items-center gap-1"><span className="size-2 rounded-sm bg-primary" />{aLabel}</span>{b && <span className="flex items-center gap-1"><span className="size-2 rounded-sm bg-primary/35" />{bLabel}</span>}</span><span>{rows.at(-1)?.day.slice(5)}</span></div>
    </div>
  );
}
function Bars({ rows }: { rows: { label: string; value: number; sub?: string }[] }) {
  const max = Math.max(1, ...rows.map(r => r.value));
  if (!rows.length) return <p className="text-sm text-muted-foreground">Nothing yet.</p>;
  return <div className="space-y-2">{rows.map(r => <div key={r.label}><div className="flex justify-between text-sm"><span className="truncate">{r.label}</span><span className="tabular-nums text-muted-foreground">{r.sub ?? r.value.toLocaleString('en-IN')}</span></div><div className="mt-1 h-1.5 rounded-full bg-muted"><div className="h-1.5 rounded-full bg-primary" style={{ width: `${(r.value / max) * 100}%` }} /></div></div>)}</div>;
}

export function ConsoleOverview() {
  const load = useServerFn(getConsoleOverview);
  const { data, error } = useQuery({ queryKey: ['console-overview'], queryFn: () => load(), retry: false });
  if (error) return <p className="pt-4 text-destructive">{errMsg(error)}</p>;
  if (!data) return <p className="pt-4">Loading…</p>;
  return (
    <div className="space-y-5 pt-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Monthly recurring revenue" value={inr(data.mrr)} hint={`${inr(data.arr)} a year`} tone="text-primary" />
        <Kpi label="Paying workspaces" value={data.paying} hint={`${inr(data.arpa)} average each`} />
        <Kpi label="On trial" value={data.trialing} />
        <Kpi label="Workspaces" value={data.workspaces} hint={data.suspended ? `${data.suspended} suspended` : 'none suspended'} />
        <Kpi label="Users" value={data.users} hint={`${data.signups30} new in 30 days`} />
        <Kpi label="Active users" value={data.active7} hint={`${data.active1} today · ${data.active30} in 30 days`} />
        <Kpi label="LinkedIn actions" value={data.linkedinToday.toLocaleString('en-IN')} hint={`today · ${data.linkedin30.toLocaleString('en-IN')} in 30 days`} />
        <Kpi label="Emails & WhatsApp sent" value={data.messagesToday.toLocaleString('en-IN')} hint={`today · ${data.messages30.toLocaleString('en-IN')} in 30 days`} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Sending, last 30 days"><Columns rows={data.activityByDay} a="linkedin" b="messages" aLabel="LinkedIn" bLabel="Email & WhatsApp" /></Panel>
        <Panel title="Sign-ups, last 30 days"><Columns rows={data.signupsByDay} a="count" aLabel="Sign-ups" /></Panel>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Revenue by plan"><Bars rows={data.planMix.sort((x, y) => y.mrr - x.mrr).map(p => ({ label: `${p.name} · ${p.workspaces} workspace${p.workspaces === 1 ? '' : 's'}, ${p.paying} paying`, value: p.mrr, sub: inr(p.mrr) }))} /></Panel>
        <Panel title="Usage by meter, 30 days"><Bars rows={data.meters.map(m => ({ label: m.meter.replace(/_/g, ' '), value: m.total }))} /></Panel>
        <Panel title="Busiest workspaces, 30 days"><Bars rows={data.topWorkspaces.map(w => ({ label: w.name, value: w.actions }))} /></Panel>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Sent by channel, 30 days"><Bars rows={data.channels30.map(c => ({ label: c.channel === 'linkedin' ? 'LinkedIn' : c.channel === 'email' ? 'Email' : 'WhatsApp', value: c.sent }))} /></Panel>
        <Panel title="Failures, 30 days"><p className={`text-3xl font-semibold tabular-nums ${data.failed30 ? 'text-destructive' : ''}`}>{data.failed30.toLocaleString('en-IN')}</p><p className="mt-1 text-sm text-muted-foreground">Failed LinkedIn actions and campaign sends. Details are on the Health tab.</p></Panel>
      </div>
    </div>
  );
}

type WsRow = Awaited<ReturnType<typeof listConsoleWorkspaces>>['workspaces'][number];

export function ConsoleWorkspaces({ detail }: { detail: (id: string) => ReactNode }) {
  const load = useServerFn(listConsoleWorkspaces);
  const { data, error } = useQuery({ queryKey: ['console-workspaces'], queryFn: () => load(), retry: false });
  const [q, setQ] = useState('');
  const [plan, setPlan] = useState('all');
  const [status, setStatus] = useState('all');
  const [sort, setSort] = useState<'created' | 'mrr' | 'usage'>('created');
  const [open, setOpen] = useState<WsRow | null>(null);
  const rows = useMemo(() => (data?.workspaces ?? [])
    .filter(w => w.name.toLowerCase().includes(q.toLowerCase()))
    .filter(w => plan === 'all' || w.plan_key === plan)
    .filter(w => status === 'all' || (status === 'paying' ? w.mrr > 0 : status === 'trial' ? !!w.trial_ends_at && new Date(w.trial_ends_at) > new Date() : status === 'unlimited' ? w.access_mode === 'unlimited' : w.status === status))
    .sort((a, b) => sort === 'mrr' ? b.mrr - a.mrr : sort === 'usage' ? b.usage30 - a.usage30 : b.created_at.localeCompare(a.created_at)), [data, q, plan, status, sort]);
  const pages = usePagination(rows);
  if (error) return <p className="pt-4 text-destructive">{errMsg(error)}</p>;
  if (!data) return <p className="pt-4">Loading…</p>;
  const sel = 'h-9 rounded-md border border-input bg-background px-2 text-sm';
  return (
    <div className="space-y-4 pt-4">
      <div className="flex flex-wrap gap-2">
        <Input placeholder="Search workspaces" value={q} onChange={e => setQ(e.target.value)} className="max-w-xs" aria-label="Search workspaces" />
        <select className={sel} aria-label="Plan" value={plan} onChange={e => setPlan(e.target.value)}><option value="all">All plans</option>{data.plans.map(p => <option key={p.key} value={p.key}>{p.name}</option>)}</select>
        <select className={sel} aria-label="Status" value={status} onChange={e => setStatus(e.target.value)}><option value="all">All statuses</option><option value="paying">Paying</option><option value="trial">On trial</option><option value="unlimited">Unlimited access</option><option value="active">Active</option><option value="suspended">Suspended</option></select>
        <select className={sel} aria-label="Sort" value={sort} onChange={e => setSort(e.target.value as typeof sort)}><option value="created">Newest first</option><option value="mrr">Highest revenue</option><option value="usage">Most usage</option></select>
        <span className="self-center text-sm text-muted-foreground">{rows.length} workspaces</span>
      </div>
      <div className="overflow-x-auto rounded-xl border bg-card"><table className="w-full text-left text-sm">
        <thead className="text-xs text-muted-foreground"><tr>{['Workspace', 'Plan', 'Billing', 'MRR', 'Members', 'LinkedIn · Mailboxes', 'Usage 30d', 'Last activity', 'Created'].map(h => <th className="p-3 font-medium" key={h}>{h}</th>)}</tr></thead>
        <tbody>{pages.pageRows.map(w => (
          <tr key={w.id} className="cursor-pointer border-t hover:bg-muted/40" onClick={() => setOpen(w)}>
            <td className="p-3 font-medium">{w.name}{w.status !== 'active' && <Badge variant="destructive" className="ml-2">{w.status}</Badge>}{w.agency && <Badge variant="outline" className="ml-2">Client</Badge>}</td>
            <td className="p-3">{w.plan_name}{w.plan_override && <span className="text-xs text-muted-foreground"> (set by admin)</span>}{w.access_mode === 'unlimited' && <Badge variant="secondary" className="ml-2">Unlimited</Badge>}</td>
            <td className="p-3 text-muted-foreground">{w.sub_status ? `${w.sub_status} · ${w.interval}${w.seats > 1 ? ` · ${w.seats} seats` : ''}` : w.trial_ends_at && new Date(w.trial_ends_at) > new Date() ? `trial to ${shortDate(w.trial_ends_at)}` : 'free'}</td>
            <td className="p-3 tabular-nums">{w.mrr ? inr(w.mrr) : '—'}</td>
            <td className="p-3 tabular-nums">{w.members}</td>
            <td className="p-3 tabular-nums">{w.linkedin} · {w.mailboxes}</td>
            <td className="p-3 tabular-nums">{w.usage30.toLocaleString('en-IN')}</td>
            <td className="p-3 text-muted-foreground">{ago(w.last_activity)}</td>
            <td className="p-3 text-muted-foreground">{shortDate(w.created_at)}</td>
          </tr>))}
        </tbody></table></div>
      <ListPagination {...pages} />
      <Sheet open={!!open} onOpenChange={o => !o && setOpen(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
          {open && <div className="space-y-6"><SheetHeader><SheetTitle>{open.name}</SheetTitle></SheetHeader><WorkspaceBilling w={open} plans={data.plans} onSaved={() => setOpen(null)} />{detail(open.id)}</div>}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function LimitsEditor({ value, onChange, placeholder }: { value: Partial<Record<LimitKey, number | null>>; onChange: (v: Partial<Record<LimitKey, number | null>>) => void; placeholder?: (k: LimitKey) => string }) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {LIMIT_KEYS.map(k => <div key={k}><Label className="text-xs" htmlFor={`lim-${k}`}>{LIMIT_LABEL[k]}</Label><Input id={`lim-${k}`} type="number" min={0} value={value[k] ?? ''} placeholder={placeholder?.(k) ?? 'Unlimited'}
        onChange={e => { const v = { ...value }; if (e.target.value === '') delete v[k]; else v[k] = Math.max(0, Math.floor(Number(e.target.value))); onChange(v); }} /></div>)}
    </div>
  );
}

function WorkspaceBilling({ w, plans, onSaved }: { w: WsRow; plans: { key: string; name: string }[]; onSaved: () => void }) {
  const save = useServerFn(updateConsoleWorkspace);
  const qc = useQueryClient();
  const [f, setF] = useState({
    status: w.status as 'active' | 'suspended', access_mode: w.access_mode as 'plan' | 'unlimited', plan_override: w.plan_override,
    limit_overrides: (w.limit_overrides ?? {}) as Partial<Record<LimitKey, number | null>>, trial: w.trial_ends_at ? w.trial_ends_at.slice(0, 10) : '', admin_note: w.admin_note ?? '',
    sub: { plan_key: w.plan_key, status: (w.sub_status ?? 'none') as 'active' | 'trialing' | 'past_due' | 'canceled' | 'none', seats: w.seats, billing_interval: w.interval as 'monthly' | 'yearly' },
  });
  const [busy, setBusy] = useState(false);
  const sel = 'h-9 w-full rounded-md border border-input bg-background px-2 text-sm';
  const submit = async () => {
    setBusy(true);
    try {
      await save({ data: { id: w.id, status: f.status, access_mode: f.access_mode, plan_override: f.plan_override, limit_overrides: f.limit_overrides, trial_ends_at: f.trial ? new Date(`${f.trial}T23:59:59Z`).toISOString() : null, admin_note: f.admin_note, subscription: f.sub } });
      toast.success('Workspace updated');
      void qc.invalidateQueries({ queryKey: ['console-workspaces'] }); void qc.invalidateQueries({ queryKey: ['console-overview'] });
      onSaved();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <section className="space-y-4 rounded-xl border p-4">
      <h3 className="text-sm font-semibold">Plan, billing and limits</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><Label className="text-xs">Subscription plan</Label><select className={sel} value={f.sub.plan_key} onChange={e => setF({ ...f, sub: { ...f.sub, plan_key: e.target.value } })}>{plans.map(p => <option key={p.key} value={p.key}>{p.name}</option>)}</select></div>
        <div><Label className="text-xs">Subscription status</Label><select className={sel} value={f.sub.status} onChange={e => setF({ ...f, sub: { ...f.sub, status: e.target.value as typeof f.sub.status } })}><option value="none">No subscription</option><option value="trialing">Trialing</option><option value="active">Active (paying)</option><option value="past_due">Past due</option><option value="canceled">Canceled</option></select></div>
        <div><Label className="text-xs">Seats</Label><Input type="number" min={1} value={f.sub.seats} onChange={e => setF({ ...f, sub: { ...f.sub, seats: Math.max(1, Number(e.target.value) || 1) } })} /></div>
        <div><Label className="text-xs">Billing</Label><select className={sel} value={f.sub.billing_interval} onChange={e => setF({ ...f, sub: { ...f.sub, billing_interval: e.target.value as 'monthly' | 'yearly' } })}><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></div>
        <div><Label className="text-xs">Limits follow</Label><select className={sel} value={f.plan_override ?? ''} onChange={e => setF({ ...f, plan_override: e.target.value || null })}><option value="">The subscription plan</option>{plans.map(p => <option key={p.key} value={p.key}>{p.name} (admin override)</option>)}</select></div>
        <div><Label className="text-xs">Access</Label><select className={sel} value={f.access_mode} onChange={e => setF({ ...f, access_mode: e.target.value as 'plan' | 'unlimited' })}><option value="plan">Plan limits</option><option value="unlimited">Unlimited (no limits)</option></select></div>
        <div><Label className="text-xs">Trial ends</Label><Input type="date" value={f.trial} onChange={e => setF({ ...f, trial: e.target.value })} /></div>
        <div><Label className="text-xs">Workspace status</Label><select className={sel} value={f.status} onChange={e => setF({ ...f, status: e.target.value as 'active' | 'suspended' })}><option value="active">Active</option><option value="suspended">Suspended (blocks sending)</option></select></div>
      </div>
      <div><p className="mb-2 text-xs text-muted-foreground">Custom limits for this workspace only. Leave a box empty to use the plan's limit.</p><LimitsEditor value={f.limit_overrides} onChange={v => setF({ ...f, limit_overrides: v })} placeholder={() => 'Plan limit'} /></div>
      <div><Label className="text-xs">Admin note (only admins see this)</Label><Textarea rows={2} value={f.admin_note} onChange={e => setF({ ...f, admin_note: e.target.value })} /></div>
      <div className="flex justify-end"><Button disabled={busy} onClick={() => void submit()}>{busy ? 'Saving…' : 'Save changes'}</Button></div>
    </section>
  );
}

const EMPTY_PLAN: CatalogPlan = { key: '', name: '', tagline: '', monthly_minor: 0, yearly_discount_pct: 20, per_seat: false, min_seats: 1, limits: {}, features: [], badge: null, sort_order: 10, is_public: true, is_active: true, trial_days: 14 };

export function ConsolePlans() {
  const load = useServerFn(listConsolePlans);
  const { data, error } = useQuery({ queryKey: ['console-plans'], queryFn: () => load(), retry: false });
  const [edit, setEdit] = useState<{ plan: CatalogPlan; isNew: boolean } | null>(null);
  if (error) return <p className="pt-4 text-destructive">{errMsg(error)}</p>;
  if (!data) return <p className="pt-4">Loading…</p>;
  const plans = data.plans as CatalogPlan[];
  return (
    <div className="space-y-4 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-2xl text-sm text-muted-foreground">These plans drive the public pricing page, the in-app Billing page and the limits every workspace gets. Changes apply straight away. Prices are in rupees, before GST.</p>
        <Button onClick={() => setEdit({ plan: { ...EMPTY_PLAN, sort_order: plans.length + 1 }, isNew: true })}><Plus className="size-4" />New plan</Button>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {plans.map(p => (
          <article key={p.key} className={`flex flex-col rounded-xl border bg-card p-5 ${p.is_active ? '' : 'opacity-60'}`}>
            <div className="flex flex-wrap items-center gap-2"><h3 className="text-lg font-semibold">{p.name}</h3>{p.badge && <Badge>{p.badge}</Badge>}{!p.is_active && <Badge variant="secondary">Hidden everywhere</Badge>}{p.is_active && !p.is_public && <Badge variant="outline">Not on pricing page</Badge>}</div>
            <p className="text-xs text-muted-foreground">key: {p.key}</p>
            <p className="mt-3 text-2xl font-semibold">{p.monthly_minor === null ? 'Contact sales' : inr(p.monthly_minor)}{p.monthly_minor !== null && <span className="text-sm font-normal text-muted-foreground"> /{p.per_seat ? 'sender/' : ''}month</span>}</p>
            {p.monthly_minor !== null && <p className="text-xs text-muted-foreground">{inr(perMonthYearly(p)!)} a month billed yearly ({p.yearly_discount_pct}% off){p.per_seat ? ` · min ${p.min_seats} senders` : ''}</p>}
            <ul className="mt-3 flex-1 space-y-1 text-sm">{planLines(p).map(l => <li key={l}>· {l}</li>)}</ul>
            <Button variant="outline" className="mt-4" onClick={() => setEdit({ plan: p, isNew: false })}>Edit plan</Button>
          </article>
        ))}
      </div>
      {edit && <PlanEditor initial={edit.plan} isNew={edit.isNew} onClose={() => setEdit(null)} />}
    </div>
  );
}

function PlanEditor({ initial, isNew, onClose }: { initial: CatalogPlan; isNew: boolean; onClose: () => void }) {
  const save = useServerFn(saveConsolePlan);
  const qc = useQueryClient();
  const [p, setP] = useState<CatalogPlan>(initial);
  const [rupees, setRupees] = useState(initial.monthly_minor === null ? '' : String(initial.monthly_minor / 100));
  const [custom, setCustom] = useState(initial.monthly_minor === null);
  const [features, setFeatures] = useState(initial.features.join('\n'));
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const monthly_minor = custom ? null : Math.round(Number(rupees || 0) * 100);
      await save({ data: { key: p.key, name: p.name, tagline: p.tagline, monthly_minor, yearly_discount_pct: p.yearly_discount_pct, per_seat: p.per_seat, min_seats: p.min_seats, limits: p.limits, features: features.split('\n').map(s => s.trim()).filter(Boolean), badge: p.badge?.trim() || null, sort_order: p.sort_order, is_public: p.is_public, is_active: p.is_active, trial_days: p.trial_days } });
      toast.success(`${p.name} saved`);
      for (const k of ['console-plans', 'plan-catalog', 'console-overview', 'console-workspaces']) void qc.invalidateQueries({ queryKey: [k] });
      onClose();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <Sheet open onOpenChange={o => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
        <SheetHeader><SheetTitle>{isNew ? 'New plan' : `Edit ${initial.name}`}</SheetTitle></SheetHeader>
        <div className="mt-4 space-y-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div><Label className="text-xs">Name</Label><Input value={p.name} onChange={e => setP({ ...p, name: e.target.value })} /></div>
            <div><Label className="text-xs">Key (used in code, can't change later)</Label><Input value={p.key} disabled={!isNew} onChange={e => setP({ ...p, key: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '') })} /></div>
            <div className="sm:col-span-2"><Label className="text-xs">Tagline</Label><Input value={p.tagline} onChange={e => setP({ ...p, tagline: e.target.value })} /></div>
            <div><Label className="text-xs">Monthly price (₹, before GST){p.per_seat ? ' per sender' : ''}</Label><Input type="number" min={0} disabled={custom} value={rupees} onChange={e => setRupees(e.target.value)} /></div>
            <label className="flex items-end gap-2 pb-2 text-sm"><Switch checked={custom} onCheckedChange={setCustom} />Contact sales (no listed price)</label>
            <div><Label className="text-xs">Yearly discount %</Label><Input type="number" min={0} max={90} value={p.yearly_discount_pct} onChange={e => setP({ ...p, yearly_discount_pct: Math.min(90, Math.max(0, Number(e.target.value) || 0)) })} /></div>
            <div><Label className="text-xs">Free trial days</Label><Input type="number" min={0} max={365} value={p.trial_days} onChange={e => setP({ ...p, trial_days: Math.max(0, Number(e.target.value) || 0) })} /></div>
            <label className="flex items-center gap-2 text-sm"><Switch checked={p.per_seat} onCheckedChange={v => setP({ ...p, per_seat: v })} />Priced per sender (seat)</label>
            {p.per_seat && <div><Label className="text-xs">Minimum senders</Label><Input type="number" min={1} value={p.min_seats} onChange={e => setP({ ...p, min_seats: Math.max(1, Number(e.target.value) || 1) })} /></div>}
            <div><Label className="text-xs">Badge (optional)</Label><Input value={p.badge ?? ''} placeholder="Most popular" onChange={e => setP({ ...p, badge: e.target.value })} /></div>
            <div><Label className="text-xs">Order on the pricing page</Label><Input type="number" min={0} value={p.sort_order} onChange={e => setP({ ...p, sort_order: Number(e.target.value) || 0 })} /></div>
            <label className="flex items-center gap-2 text-sm"><Switch checked={p.is_public} onCheckedChange={v => setP({ ...p, is_public: v })} />Show on the pricing page</label>
            <label className="flex items-center gap-2 text-sm"><Switch checked={p.is_active} onCheckedChange={v => setP({ ...p, is_active: v })} />Active (off hides it everywhere)</label>
          </div>
          <div><h4 className="mb-2 text-sm font-semibold">Limits{p.per_seat ? ' per sender' : ''}</h4><p className="mb-2 text-xs text-muted-foreground">Leave a box empty for unlimited. Workspaces on this plan are held to these numbers.</p><LimitsEditor value={p.limits} onChange={v => setP({ ...p, limits: v })} /></div>
          <div><Label className="text-xs">Extra features shown on the pricing card (one per line)</Label><Textarea rows={5} value={features} onChange={e => setFeatures(e.target.value)} placeholder={'Unified inbox\nAI campaigns (beta)'} /></div>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={busy || !p.name || p.key.length < 2} onClick={() => void submit()}>{busy ? 'Saving…' : 'Save plan'}</Button></div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function ConsoleSettings() {
  const load = useServerFn(listConsolePlans);
  const save = useServerFn(saveConsoleSettings);
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['console-plans'], queryFn: () => load(), retry: false });
  const [f, setF] = useState({ signups_open: true, default_trial_days: 14, default_plan_key: 'starter', announcement: '' });
  const [busy, setBusy] = useState(false);
  useEffect(() => { const s = data?.settings as Partial<typeof f> | null | undefined; if (s) setF(v => ({ ...v, ...Object.fromEntries(Object.entries(s).filter(([k]) => k in v)) })); }, [data]);
  if (!data) return <p className="pt-4">Loading…</p>;
  const submit = async () => {
    setBusy(true);
    try { await save({ data: f }); toast.success('Settings saved'); void qc.invalidateQueries({ queryKey: ['console-plans'] }); void qc.invalidateQueries({ queryKey: ['platform-settings'] }); }
    catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <div className="max-w-2xl space-y-5 pt-4">
      <Panel title="Sign-ups and trials">
        <div className="space-y-4">
          <label className="flex items-center gap-3 text-sm"><Switch checked={f.signups_open} onCheckedChange={v => setF({ ...f, signups_open: v })} /><span><b>New sign-ups open</b><br /><span className="text-muted-foreground">When off, the sign-up form tells visitors sign-ups are paused. Invited teammates can still join.</span></span></label>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><Label className="text-xs">Plan for workspaces without a subscription</Label><select className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" value={f.default_plan_key} onChange={e => setF({ ...f, default_plan_key: e.target.value })}>{(data.plans as CatalogPlan[]).map(p => <option key={p.key} value={p.key}>{p.name}</option>)}</select></div>
            <div><Label className="text-xs">Default trial length (days)</Label><Input type="number" min={0} max={365} value={f.default_trial_days} onChange={e => setF({ ...f, default_trial_days: Math.max(0, Number(e.target.value) || 0) })} /></div>
          </div>
        </div>
      </Panel>
      <Panel title="Announcement banner">
        <p className="mb-2 text-xs text-muted-foreground">Shown at the top of the app for every signed-in user. Leave empty to hide it.</p>
        <Textarea rows={2} maxLength={300} value={f.announcement} onChange={e => setF({ ...f, announcement: e.target.value })} placeholder="Scheduled maintenance on Sunday 2–3 AM IST." />
      </Panel>
      <div className="flex justify-end"><Button disabled={busy} onClick={() => void submit()}>{busy ? 'Saving…' : 'Save settings'}</Button></div>
    </div>
  );
}
