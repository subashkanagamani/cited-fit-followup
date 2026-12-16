import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';

type Ctx = { supabase: { rpc: (n: 'is_platform_admin') => PromiseLike<{ data: unknown; error: unknown }> }; userId: string };

async function adminDb(context: Ctx) {
  const { data, error } = await context.supabase.rpc('is_platform_admin');
  if (error) throw error;
  if (!data) throw new Error('Platform administrator access required');
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  return supabaseAdmin;
}
type Db = Awaited<ReturnType<typeof adminDb>>;
async function audit(db: Db, actor: string, action: string, targetType: string, targetId: string, details: Record<string, unknown> = {}) {
  await db.from('platform_audit_log').insert({ actor_id: actor, action, target_type: targetType, target_id: targetId, details: details as never });
}
const dayStart = () => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); return d.toISOString(); };

export const getPlatformStats = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const db = await adminDb(context as Ctx);
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  const today = dayStart();
  const [ws, profiles, recent, li, em, wa, actions, emails, failedActions] = await Promise.all([
    db.from('saas_workspaces').select('status'),
    db.from('profiles').select('id', { count: 'exact', head: true }),
    db.from('profiles').select('created_at').gte('created_at', since),
    db.from('linkedin_campaigns').select('id', { count: 'exact', head: true }).in('status', ['active', 'running', 'sent']),
    db.from('email_campaigns').select('id', { count: 'exact', head: true }).in('status', ['scheduled', 'sending']),
    db.from('whatsapp_campaigns').select('id', { count: 'exact', head: true }).in('status', ['scheduled', 'sending']),
    db.from('outreach_action_events').select('id', { count: 'exact', head: true }).eq('status', 'sent').gte('created_at', today),
    db.from('campaign_recipients').select('id', { count: 'exact', head: true }).eq('status', 'sent').gte('sent_at', today),
    db.from('outreach_action_events').select('id', { count: 'exact', head: true }).eq('status', 'failed').gte('created_at', today),
  ]);
  const days: Record<string, number> = {};
  for (let i = 29; i >= 0; i--) days[new Date(Date.now() - i * 86400000).toISOString().slice(0, 10)] = 0;
  for (const p of recent.data ?? []) { const k = p.created_at.slice(0, 10); if (k in days) days[k] = (days[k] ?? 0) + 1; }
  const w = ws.data ?? [];
  return {
    workspaces: w.length, suspended: w.filter((x) => x.status !== 'active').length, users: profiles.count ?? 0,
    signups30: recent.data?.length ?? 0, activeCampaigns: (li.count ?? 0) + (em.count ?? 0) + (wa.count ?? 0),
    linkedinToday: actions.count ?? 0, emailsToday: emails.count ?? 0, failedToday: failedActions.count ?? 0,
    signupsByDay: Object.entries(days).map(([day, count]) => ({ day, count })),
  };
});

export const getPlatformWorkspace = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ id: z.string().uuid() }).parse(v)).handler(async ({ data, context }) => {
  const db = await adminDb(context as Ctx);
  const id = data.id;
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  const [ws, members, accounts, mailboxes, contacts, li, em, wa, usage, notes, sub] = await Promise.all([
    db.from('saas_workspaces').select('id,name,status,created_at,access_mode,plan_override').eq('id', id).maybeSingle(),
    db.from('saas_workspace_members').select('user_id,role,created_at').eq('workspace_id', id),
    db.from('unipile_accounts').select('id,name,status,paused,last_error,last_checked_at').eq('workspace_id', id),
    db.from('mailboxes').select('id,email,provider,status,paused,last_error,sent_today').eq('workspace_id', id),
    db.from('contacts').select('id', { count: 'exact', head: true }).eq('workspace_id', id),
    db.from('linkedin_campaigns').select('id,name,status').eq('workspace_id', id).order('created_at', { ascending: false }).limit(50),
    db.from('email_campaigns').select('id,name,status').eq('workspace_id', id).order('created_at', { ascending: false }).limit(50),
    db.from('whatsapp_campaigns').select('id,name,status').eq('workspace_id', id).order('created_at', { ascending: false }).limit(50),
    db.from('saas_usage_events').select('meter,quantity').eq('workspace_id', id).gte('created_at', since).limit(10000),
    db.from('platform_workspace_notes').select('id,body,created_at,author_id').eq('workspace_id', id).order('created_at', { ascending: false }),
    db.from('saas_subscriptions').select('plan_key,status,seats').eq('workspace_id', id).maybeSingle(),
  ]);
  if (!ws.data) throw new Error('Workspace not found');
  const ids = (members.data ?? []).map((m) => m.user_id);
  const { data: profs } = ids.length ? await db.from('profiles').select('id,full_name,email').in('id', ids) : { data: [] };
  const usageByMeter: Record<string, number> = {};
  for (const u of usage.data ?? []) usageByMeter[u.meter] = (usageByMeter[u.meter] ?? 0) + u.quantity;
  return {
    workspace: ws.data, subscription: sub.data ?? null, contacts: contacts.count ?? 0,
    members: (members.data ?? []).map((m) => { const p = profs?.find((x) => x.id === m.user_id); return { ...m, name: p?.full_name ?? null, email: p?.email ?? null }; }),
    accounts: accounts.data ?? [], mailboxes: mailboxes.data ?? [],
    campaigns: [...(li.data ?? []).map((c) => ({ ...c, channel: 'LinkedIn' })), ...(em.data ?? []).map((c) => ({ ...c, channel: 'Email' })), ...(wa.data ?? []).map((c) => ({ ...c, channel: 'WhatsApp' }))],
    usage: Object.entries(usageByMeter).map(([meter, total]) => ({ meter, total })), notes: notes.data ?? [],
  };
});

export const addPlatformWorkspaceNote = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ id: z.string().uuid(), body: z.string().trim().min(1).max(2000) }).parse(v)).handler(async ({ data, context }) => {
  const db = await adminDb(context as Ctx);
  const { error } = await db.from('platform_workspace_notes').insert({ workspace_id: data.id, author_id: context.userId, body: data.body });
  if (error) throw error;
  await audit(db, context.userId, 'workspace.note_added', 'workspace', data.id);
  return { ok: true };
});

export const setPlatformWorkspaceStatusAudited = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ id: z.string().uuid(), status: z.enum(['active', 'suspended']) }).parse(v)).handler(async ({ data, context }) => {
  const db = await adminDb(context as Ctx);
  const { error } = await db.from('saas_workspaces').update({ status: data.status }).eq('id', data.id);
  if (error) throw error;
  await audit(db, context.userId, data.status === 'active' ? 'workspace.restored' : 'workspace.suspended', 'workspace', data.id);
  return { ok: true };
});

export const listPlatformUsers = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ page: z.number().int().min(1).max(1000), search: z.string().max(200).default('') }).parse(v)).handler(async ({ data, context }) => {
  const db = await adminDb(context as Ctx);
  const perPage = 25;
  const { data: list, error } = await db.auth.admin.listUsers({ page: data.page, perPage: data.search ? 1000 : perPage });
  if (error) throw error;
  const q = data.search.toLowerCase();
  let users = list.users;
  if (q) users = users.filter((u) => (u.email ?? '').toLowerCase().includes(q));
  const ids = users.map((u) => u.id);
  const [mem, admins] = await Promise.all([
    ids.length ? db.from('saas_workspace_members').select('user_id,role,workspace_id,saas_workspaces(name)').in('user_id', ids) : Promise.resolve({ data: [] as never[] }),
    db.from('platform_administrators').select('user_id'),
  ]);
  return {
    hasMore: !q && list.users.length === perPage,
    users: users.map((u) => ({
      id: u.id, email: u.email ?? '', createdAt: u.created_at, lastSignIn: u.last_sign_in_at ?? null,
      disabled: !!(u as { banned_until?: string }).banned_until && new Date((u as { banned_until?: string }).banned_until!) > new Date(),
      platformAdmin: (admins.data ?? []).some((a) => a.user_id === u.id),
      workspaces: ((mem.data ?? []) as { user_id: string; role: string; saas_workspaces: { name: string } | null }[]).filter((m) => m.user_id === u.id).map((m) => `${m.saas_workspaces?.name ?? 'Workspace'} (${m.role})`),
    })),
  };
});

export const setPlatformUserAccess = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ id: z.string().uuid(), disabled: z.boolean() }).parse(v)).handler(async ({ data, context }) => {
  const db = await adminDb(context as Ctx);
  if (data.id === context.userId) throw new Error('You cannot disable your own account.');
  const { data: isAdmin } = await db.from('platform_administrators').select('user_id').eq('user_id', data.id).maybeSingle();
  if (isAdmin && data.disabled) throw new Error('Platform administrators cannot be disabled here.');
  const { error } = await db.auth.admin.updateUserById(data.id, { ban_duration: data.disabled ? '876000h' : 'none' });
  if (error) throw error;
  await audit(db, context.userId, data.disabled ? 'user.disabled' : 'user.enabled', 'user', data.id);
  return { ok: true };
});

export const getPlatformHealth = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const db = await adminDb(context as Ctx);
  const since = new Date(Date.now() - 7 * 86400000).toISOString();
  const [failed, accounts, mailboxes, recipients, auditLog, inquiries, ws, jobs] = await Promise.all([
    db.from('outreach_action_events').select('id,kind,error,created_at,workspace_id').eq('status', 'failed').gte('created_at', since).order('created_at', { ascending: false }).limit(100),
    db.from('unipile_accounts').select('id,name,status,paused,last_error,workspace_id').not('last_error', 'is', null),
    db.from('mailboxes').select('id,email,status,last_error,workspace_id').not('last_error', 'is', null),
    db.from('campaign_recipients').select('id,channel,error,updated_at,workspace_id').eq('status', 'failed').gte('updated_at', since).order('updated_at', { ascending: false }).limit(100),
    db.from('platform_audit_log').select('*').order('created_at', { ascending: false }).limit(200),
    db.from('contact_inquiries').select('*').order('created_at', { ascending: false }).limit(200),
    db.from('saas_workspaces').select('id,name'),
    db.from('job_health').select('*').order('name'),
  ]);
  const name = (id: string | null) => ws.data?.find((w) => w.id === id)?.name ?? '—';
  const actorIds = [...new Set((auditLog.data ?? []).map((a) => a.actor_id))];
  const { data: actors } = actorIds.length ? await db.from('profiles').select('id,email').in('id', actorIds) : { data: [] };
  return {
    issues: [
      ...(failed.data ?? []).map((f) => ({ id: f.id, source: `LinkedIn ${f.kind}`, workspace: name(f.workspace_id), error: f.error ?? 'Failed', at: f.created_at })),
      ...(recipients.data ?? []).map((r) => ({ id: r.id, source: `${r.channel} campaign`, workspace: name(r.workspace_id), error: r.error ?? 'Failed', at: r.updated_at })),
    ].sort((a, b) => b.at.localeCompare(a.at)),
    accounts: [
      ...(accounts.data ?? []).map((a) => ({ id: a.id, kind: 'LinkedIn', label: a.name ?? 'LinkedIn account', workspace: name(a.workspace_id), error: a.last_error ?? '', paused: a.paused })),
      ...(mailboxes.data ?? []).map((m) => ({ id: m.id, kind: 'Mailbox', label: m.email, workspace: name(m.workspace_id), error: m.last_error ?? '', paused: false })),
    ],
    audit: (auditLog.data ?? []).map((a) => ({ ...a, actor: actors?.find((x) => x.id === a.actor_id)?.email ?? a.actor_id })),
    inquiries: inquiries.data ?? [],
    jobs: await (async () => {
      const { staleAfterMinutes, JOB_EVERY, label } = await import('./job-health.server');
      return (jobs.data ?? []).map((j) => {
        const fresh = !!j.last_ok_at && Date.now() - Date.parse(j.last_ok_at) < staleAfterMinutes(j.expected_every_minutes || JOB_EVERY[j.name] || 1) * 60000;
        return { name: j.name, label: label(j.name), ok: fresh && j.consecutive_failures < 3, last_ok_at: j.last_ok_at, failures: j.consecutive_failures, error: j.consecutive_failures ? j.last_error : null, duration_ms: j.last_duration_ms };
      });
    })(),
  };
});

export const setInquiryStatus = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ id: z.string().uuid(), status: z.enum(['open', 'resolved']) }).parse(v)).handler(async ({ data, context }) => {
  const db = await adminDb(context as Ctx);
  const { error } = await db.from('contact_inquiries').update({ status: data.status }).eq('id', data.id);
  if (error) throw error;
  await audit(db, context.userId, `inquiry.${data.status}`, 'inquiry', data.id);
  return { ok: true };
});

export const setPlatformWorkspaceAccess = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ id: z.string().uuid(), accessMode: z.enum(['plan', 'unlimited']), planOverride: z.enum(['starter', 'multichannel', 'agency', 'enterprise']).nullable() }).parse(v)).handler(async ({ data, context }) => {
  const db = await adminDb(context as Ctx);
  const { error } = await db.from('saas_workspaces').update({ access_mode: data.accessMode, plan_override: data.planOverride }).eq('id', data.id);
  if (error) throw error;
  await audit(db, context.userId, 'workspace.access_changed', 'workspace', data.id, { accessMode: data.accessMode, planOverride: data.planOverride });
  return { ok: true };
});
