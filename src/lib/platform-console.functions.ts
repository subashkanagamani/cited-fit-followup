// Platform admin console: business metrics, workspace billing controls, plan catalog and platform settings.
// Every function checks is_platform_admin server-side, then reads with the service role and writes an audit entry.
import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { LIMIT_KEYS, type CatalogPlan, type PlatformSettings } from './plan-catalog';

type Ctx = { supabase: { rpc: (n: 'is_platform_admin') => PromiseLike<{ data: unknown; error: unknown }> }; userId: string };
type Res<T = Record<string, unknown>> = PromiseLike<{ data: T[] | null; error: { message: string } | null; count?: number | null }>;
/* eslint-disable @typescript-eslint/no-explicit-any */
type Loose = { from: (t: string) => any; auth: any };
/* eslint-enable @typescript-eslint/no-explicit-any */

async function adminDb(context: unknown) {
  const c = context as Ctx;
  const { data, error } = await c.supabase.rpc('is_platform_admin');
  if (error) throw error;
  if (!data) throw new Error('Platform administrator access required');
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  return supabaseAdmin as unknown as Loose;
}
async function audit(db: Loose, actor: string, action: string, targetType: string, targetId: string, details: Record<string, unknown> = {}) {
  await db.from('platform_audit_log').insert({ actor_id: actor, action, target_type: targetType, target_id: targetId, details });
}
/** Reads every row (the API returns at most 1,000 per call), up to a safety cap. */
async function all<T>(build: (from: number, to: number) => Res<T>, cap = 50000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < cap; from += 1000) {
    const { data, error } = await build(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}
const day = (iso: string) => iso.slice(0, 10);
const lastDays = (n: number) => Array.from({ length: n }, (_, i) => new Date(Date.now() - (n - 1 - i) * 86400000).toISOString().slice(0, 10));

type Plan = { key: string; name: string; monthly_minor: number | null; yearly_discount_pct: number; per_seat: boolean; min_seats: number; limits: Record<string, number | null> };
type Sub = { workspace_id: string; plan_key: string; status: string; seats: number; billing_interval: string; trial_ends_at: string | null; current_period_end: string | null; provider: string | null };
type Ws = { id: string; name: string; status: string; created_at: string; access_mode: string; plan_override: string | null; limit_overrides?: Record<string, number | null> | null; trial_ends_at?: string | null; admin_note?: string | null; agency_id: string | null; archived_at: string | null };

const PAYING = new Set(['active', 'past_due']);
const SUB_STATUSES = new Set(['active', 'trialing', 'past_due', 'canceled']);
/** Monthly recurring revenue of one subscription, in minor units. Yearly plans count as their monthly equivalent. */
function mrrOf(sub: Sub | undefined, plan: Plan | undefined) {
  if (!sub || !plan || plan.monthly_minor === null || !PAYING.has(sub.status)) return 0;
  const qty = plan.per_seat ? Math.max(plan.min_seats, sub.seats || 1) : 1;
  const base = plan.monthly_minor * qty;
  return sub.billing_interval === 'yearly' ? Math.round(base * (100 - plan.yearly_discount_pct) / 100) : base;
}

async function loadCore(db: Loose) {
  const [plans, settings, ws, subs, members] = await Promise.all([
    db.from('saas_plan_catalog').select('*').order('sort_order') as Res<Plan>,
    db.from('platform_settings').select('*').maybeSingle() as PromiseLike<{ data: { default_plan_key?: string } | null }>,
    all<Ws>((a, b) => db.from('saas_workspaces').select('*').order('created_at').range(a, b)),
    all<Sub>((a, b) => db.from('saas_subscriptions').select('*').range(a, b)),
    all<{ workspace_id: string; user_id: string; role: string }>((a, b) => db.from('saas_workspace_members').select('workspace_id,user_id,role').range(a, b)),
  ]);
  const planList = plans.data ?? [];
  const defaultPlan = settings.data?.default_plan_key ?? 'starter';
  const subBy = new Map(subs.map(s => [s.workspace_id, s]));
  const known = (k?: string | null) => !!k && planList.some(p => p.key === k);
  // Placeholder rows (plan 'unassigned', status 'not_configured') are not real subscriptions.
  const realSub = (id: string) => { const sub = subBy.get(id); return sub && known(sub.plan_key) && SUB_STATUSES.has(sub.status) ? sub : undefined; };
  const planKeyOf = (w: Ws) => (known(w.plan_override) ? w.plan_override! : realSub(w.id)?.plan_key ?? defaultPlan);
  return { planList, defaultPlan, ws, subs, subBy, realSub, members, planKeyOf, planBy: (k: string) => planList.find(p => p.key === k) };
}

export const getConsoleOverview = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const db = await adminDb(context);
  const since30 = new Date(Date.now() - 30 * 86400000).toISOString();
  const today = new Date(); today.setUTCHours(0, 0, 0, 0);
  const core = await loadCore(db);
  const [authUsers, usage, actions, recipients] = await Promise.all([
    (async () => { const out: { id: string; created_at: string; last_sign_in_at?: string | null }[] = []; for (let page = 1; page <= 20; page++) { const { data } = await db.auth.admin.listUsers({ page, perPage: 1000 }) as { data: { users: { id: string; created_at: string; last_sign_in_at?: string | null }[] } }; out.push(...(data?.users ?? [])); if ((data?.users ?? []).length < 1000) break; } return out; })(),
    all<{ workspace_id: string; meter: string; quantity: number; created_at: string }>((a, b) => db.from('saas_usage_events').select('workspace_id,meter,quantity,created_at').gte('created_at', since30).range(a, b)),
    all<{ workspace_id: string; kind: string; status: string; created_at: string }>((a, b) => db.from('outreach_action_events').select('workspace_id,kind,status,created_at').gte('created_at', since30).in('status', ['sent', 'failed']).range(a, b)),
    all<{ workspace_id: string; channel: string; status: string; sent_at: string | null; updated_at: string }>((a, b) => db.from('campaign_recipients').select('workspace_id,channel,status,sent_at,updated_at').gte('updated_at', since30).in('status', ['sent', 'failed', 'delivered', 'opened', 'clicked']).range(a, b)),
  ]);
  const profiles = authUsers;

  const days = lastDays(30);
  const series = (rows: { at: string; n?: number }[]) => { const m: Record<string, number> = Object.fromEntries(days.map(d => [d, 0])); for (const r of rows) { const k = day(r.at); if (k in m) m[k] = (m[k] ?? 0) + (r.n ?? 1); } return days.map(d => ({ day: d, count: m[d] ?? 0 })); };

  let mrr = 0; const planMix: Record<string, { workspaces: number; paying: number; mrr: number }> = {};
  let paying = 0, trialing = 0;
  for (const w of core.ws) {
    if (w.archived_at) continue;
    const key = core.planKeyOf(w); const sub = core.realSub(w.id);
    const m = mrrOf(sub, core.planBy(key)); mrr += m;
    const row = planMix[key] ??= { workspaces: 0, paying: 0, mrr: 0 };
    row.workspaces++; row.mrr += m;
    if (m > 0) { paying++; row.paying++; }
    if (sub?.status === 'trialing' || (w.trial_ends_at && new Date(w.trial_ends_at) > new Date())) trialing++;
  }
  const signIns = authUsers;
  const activeIn = (ms: number) => signIns.filter(u => u.last_sign_in_at && Date.now() - new Date(u.last_sign_in_at).getTime() < ms).length;
  const meters: Record<string, number> = {};
  for (const u of usage) meters[u.meter] = (meters[u.meter] ?? 0) + u.quantity;
  const sentLi = actions.filter(a => a.status === 'sent'), failedLi = actions.filter(a => a.status === 'failed');
  const sentMsg = recipients.filter(r => r.status !== 'failed');
  const byWs: Record<string, number> = {};
  for (const a of sentLi) byWs[a.workspace_id] = (byWs[a.workspace_id] ?? 0) + 1;
  for (const r of sentMsg) byWs[r.workspace_id] = (byWs[r.workspace_id] ?? 0) + 1;
  const name = (id: string) => core.ws.find(w => w.id === id)?.name ?? '—';

  return {
    mrr, arr: mrr * 12, paying, trialing,
    workspaces: core.ws.filter(w => !w.archived_at).length, suspended: core.ws.filter(w => w.status !== 'active').length,
    users: profiles.length, signups30: profiles.filter(p => p.created_at >= since30).length,
    active1: activeIn(86400000), active7: activeIn(7 * 86400000), active30: activeIn(30 * 86400000),
    arpa: paying ? Math.round(mrr / paying) : 0,
    linkedinToday: sentLi.filter(a => a.created_at >= today.toISOString()).length, linkedin30: sentLi.length,
    messagesToday: sentMsg.filter(r => (r.sent_at ?? r.updated_at) >= today.toISOString()).length, messages30: sentMsg.length,
    failed30: failedLi.length + recipients.filter(r => r.status === 'failed').length,
    channels30: ['email', 'whatsapp'].map(c => ({ channel: c, sent: sentMsg.filter(r => r.channel === c).length })).concat([{ channel: 'linkedin', sent: sentLi.length }]),
    signupsByDay: series(profiles.map(p => ({ at: p.created_at }))),
    activityByDay: (() => { const li = series(sentLi.map(a => ({ at: a.created_at }))), ms = series(sentMsg.map(r => ({ at: r.sent_at ?? r.updated_at }))); return days.map((d, i) => ({ day: d, linkedin: li[i]!.count, messages: ms[i]!.count })); })(),
    planMix: Object.entries(planMix).map(([key, v]) => ({ key, name: core.planBy(key)?.name ?? key, ...v })),
    meters: Object.entries(meters).map(([meter, total]) => ({ meter, total })).sort((a, b) => b.total - a.total),
    topWorkspaces: Object.entries(byWs).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id, n]) => ({ id, name: name(id), actions: n })),
  };
});

export const listConsoleWorkspaces = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const db = await adminDb(context);
  const since30 = new Date(Date.now() - 30 * 86400000).toISOString();
  const core = await loadCore(db);
  const [usage, accounts, mailboxes] = await Promise.all([
    all<{ workspace_id: string; quantity: number; created_at: string }>((a, b) => db.from('saas_usage_events').select('workspace_id,quantity,created_at').gte('created_at', since30).range(a, b)),
    all<{ workspace_id: string }>((a, b) => db.from('unipile_accounts').select('workspace_id').range(a, b)),
    all<{ workspace_id: string }>((a, b) => db.from('mailboxes').select('workspace_id').range(a, b)),
  ]);
  const count = (rows: { workspace_id: string }[]) => { const m: Record<string, number> = {}; for (const r of rows) m[r.workspace_id] = (m[r.workspace_id] ?? 0) + 1; return m; };
  const acc = count(accounts), mb = count(mailboxes), mem = count(core.members);
  const use: Record<string, number> = {}, last: Record<string, string> = {};
  for (const u of usage) { use[u.workspace_id] = (use[u.workspace_id] ?? 0) + u.quantity; if (!last[u.workspace_id] || u.created_at > last[u.workspace_id]!) last[u.workspace_id] = u.created_at; }
  return {
    plans: core.planList.map(p => ({ key: p.key, name: p.name })),
    workspaces: core.ws.map(w => {
      const key = core.planKeyOf(w); const sub = core.realSub(w.id);
      return {
        id: w.id, name: w.name, status: w.status, archived: !!w.archived_at, agency: !!w.agency_id, created_at: w.created_at,
        plan_key: key, plan_name: core.planBy(key)?.name ?? key, plan_override: w.plan_override, access_mode: w.access_mode,
        sub_status: sub?.status ?? null, seats: sub?.seats ?? 1, interval: sub?.billing_interval ?? 'monthly', trial_ends_at: w.trial_ends_at ?? sub?.trial_ends_at ?? null,
        mrr: mrrOf(sub, core.planBy(key)), members: mem[w.id] ?? 0, linkedin: acc[w.id] ?? 0, mailboxes: mb[w.id] ?? 0,
        usage30: use[w.id] ?? 0, last_activity: last[w.id] ?? null, limit_overrides: w.limit_overrides ?? {}, admin_note: w.admin_note ?? '',
      };
    }),
  };
});

const limitsSchema = z.record(z.enum(LIMIT_KEYS), z.number().int().min(0).max(10_000_000).nullable());

export const updateConsoleWorkspace = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({
  id: z.string().uuid(),
  status: z.enum(['active', 'suspended']),
  access_mode: z.enum(['plan', 'unlimited']),
  plan_override: z.string().max(40).nullable(),
  limit_overrides: limitsSchema,
  trial_ends_at: z.string().datetime().nullable(),
  admin_note: z.string().max(2000),
  subscription: z.object({ plan_key: z.string().max(40), status: z.enum(['active', 'trialing', 'past_due', 'canceled', 'none']), seats: z.number().int().min(1).max(1000), billing_interval: z.enum(['monthly', 'yearly']) }),
}).parse(v)).handler(async ({ data, context }) => {
  const db = await adminDb(context);
  const actor = (context as Ctx).userId;
  const { data: plans } = await db.from('saas_plan_catalog').select('key') as { data: { key: string }[] | null };
  const keys = new Set((plans ?? []).map(p => p.key));
  if (data.plan_override && !keys.has(data.plan_override)) throw new Error('Unknown plan');
  const { error } = await db.from('saas_workspaces').update({ status: data.status, access_mode: data.access_mode, plan_override: data.plan_override, limit_overrides: data.limit_overrides, trial_ends_at: data.trial_ends_at, admin_note: data.admin_note || null }).eq('id', data.id);
  if (error) throw new Error(error.message);
  const s = data.subscription;
  if (s.status === 'none') await db.from('saas_subscriptions').delete().eq('workspace_id', data.id).is('provider_subscription_id', null);
  else {
    if (!keys.has(s.plan_key)) throw new Error('Unknown plan');
    const { error: e2 } = await db.from('saas_subscriptions').upsert({ workspace_id: data.id, plan_key: s.plan_key, status: s.status, seats: s.seats, billing_interval: s.billing_interval, provider: 'manual', updated_at: new Date().toISOString() }, { onConflict: 'workspace_id' });
    if (e2) throw new Error(e2.message);
  }
  await audit(db, actor, 'workspace.billing_updated', 'workspace', data.id, { status: data.status, access_mode: data.access_mode, plan_override: data.plan_override, limit_overrides: data.limit_overrides, subscription: s, trial_ends_at: data.trial_ends_at });
  return { ok: true };
});

const planSchema = z.object({
  key: z.string().regex(/^[a-z0-9_-]{2,30}$/, 'Use 2-30 lowercase letters, numbers, - or _'),
  name: z.string().trim().min(1).max(60), tagline: z.string().max(200),
  monthly_minor: z.number().int().min(0).max(100_000_000).nullable(), yearly_discount_pct: z.number().int().min(0).max(90),
  per_seat: z.boolean(), min_seats: z.number().int().min(1).max(1000), limits: limitsSchema,
  features: z.array(z.string().trim().min(1).max(120)).max(30), badge: z.string().max(30).nullable(),
  sort_order: z.number().int().min(0).max(1000), is_public: z.boolean(), is_active: z.boolean(), trial_days: z.number().int().min(0).max(365),
});

export const listConsolePlans = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const db = await adminDb(context);
  const [{ data: plans }, { data: settings }] = await Promise.all([
    db.from('saas_plan_catalog').select('*').order('sort_order') as Promise<{ data: CatalogPlan[] | null }>,
    db.from('platform_settings').select('*').maybeSingle() as Promise<{ data: Partial<PlatformSettings> | null }>,
  ]);
  return { plans: plans ?? [], settings: settings ?? null };
});

export const saveConsolePlan = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => planSchema.parse(v)).handler(async ({ data, context }) => {
  const db = await adminDb(context);
  const actor = (context as Ctx).userId;
  const limits = Object.fromEntries(Object.entries(data.limits).filter(([, v]) => v !== null));
  const { error } = await db.from('saas_plan_catalog').upsert({ ...data, limits, updated_at: new Date().toISOString(), updated_by: actor }, { onConflict: 'key' });
  if (error) throw new Error(error.message);
  await audit(db, actor, 'plan.saved', 'plan', data.key, { monthly_minor: data.monthly_minor, limits, is_active: data.is_active, is_public: data.is_public });
  return { ok: true };
});

export const saveConsoleSettings = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({
  signups_open: z.boolean(), default_trial_days: z.number().int().min(0).max(365), default_plan_key: z.string().max(40), announcement: z.string().max(300),
}).parse(v)).handler(async ({ data, context }) => {
  const db = await adminDb(context);
  const actor = (context as Ctx).userId;
  const { error } = await db.from('platform_settings').upsert({ id: 1, ...data, updated_at: new Date().toISOString(), updated_by: actor }, { onConflict: 'id' });
  if (error) throw new Error(error.message);
  await audit(db, actor, 'settings.saved', 'platform', 'settings', data);
  return { ok: true };
});

export const setConsoleAdmin = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ id: z.string().uuid(), admin: z.boolean() }).parse(v)).handler(async ({ data, context }) => {
  const db = await adminDb(context);
  const actor = (context as Ctx).userId;
  if (data.id === actor && !data.admin) throw new Error('You cannot remove your own admin access.');
  const { error } = data.admin ? await db.from('platform_administrators').upsert({ user_id: data.id }, { onConflict: 'user_id' }) : await db.from('platform_administrators').delete().eq('user_id', data.id);
  if (error) throw new Error(error.message);
  await audit(db, actor, data.admin ? 'admin.granted' : 'admin.revoked', 'user', data.id);
  return { ok: true };
});
