import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

/** Website chat: settings, knowledge sources and team actions on conversations (current workspace, members only). */
type Ctx = { userId: string; supabase: { rpc: (n: string, a?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>; from: (t: string) => any } }; // eslint-disable-line @typescript-eslint/no-explicit-any

async function workspace(context: unknown) {
  const c = context as Ctx;
  const { data: ws } = await c.supabase.rpc('current_workspace_id');
  if (!ws) throw new Error('Choose a workspace first.');
  const { data: member } = await c.supabase.rpc('is_saas_workspace_member', { _workspace: ws });
  if (!member) throw new Error('You are not a member of this workspace.');
  const { db } = await import('./chat-bot.server');
  return { ws: String(ws), d: await db(), userId: c.userId };
}

export const getChatWidget = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { ws, d, userId } = await workspace(context);
  let { data: w } = await d.from('chat_widgets').select('*').eq('workspace_id', ws).maybeSingle();
  if (!w) {
    const { data: wsRow } = await d.from('saas_workspaces').select('name').eq('id', ws).maybeSingle();
    const { data: settings } = await d.from('outreach_settings').select('booking_url').eq('workspace_id', ws).maybeSingle();
    const res = await d.from('chat_widgets').insert({ workspace_id: ws, created_by: userId, company_name: wsRow?.name ?? null, booking_url: settings?.booking_url || null,
      suggestions: ['What do you offer?', 'How much does it cost?', 'Can I book a demo?'],
      qualify: [{ key: 'role', question: 'What is your role?' }, { key: 'team_size', question: 'How big is your team?' }, { key: 'goal', question: 'What are you hoping to achieve?' }] }).select('*').single();
    if (res.error) throw new Error(res.error.message);
    w = res.data;
  }
  const monthStart = new Date(); monthStart.setUTCDate(1); monthStart.setUTCHours(0, 0, 0, 0);
  const { count: aiUsed } = await d.from('chat_messages').select('id', { count: 'exact', head: true }).eq('workspace_id', ws).eq('role', 'bot').gte('created_at', monthStart.toISOString());
  const { handoffOpen } = await import('./chat-bot.server');
  return { widget: w as import('./chat-bot.server').Widget, aiUsed: aiUsed ?? 0, online: handoffOpen(w) };
});

const qualifySchema = z.array(z.object({ key: z.string().regex(/^[a-z0-9_]{1,40}$/), question: z.string().trim().min(1).max(200) })).max(6);
export const saveChatWidget = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({
  enabled: z.boolean(), bot_name: z.string().trim().min(1).max(40), company_name: z.string().trim().max(120).nullable(), greeting: z.string().trim().min(1).max(400),
  suggestions: z.array(z.string().trim().min(1).max(80)).max(4), color: z.string().regex(/^#[0-9a-fA-F]{6}$/), accent_color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable(), avatar_url: z.string().max(300000).regex(/^(https:\/\/|data:image\/(png|jpeg|webp);base64,)/).nullable(), auto_open_seconds: z.number().int().min(0).max(120), position: z.enum(['right', 'left']),
  tone: z.enum(['friendly', 'professional', 'concise', 'enthusiastic']), instructions: z.string().max(3000), capture_mode: z.enum(['before_chat', 'when_interested', 'never']),
  lead_fields: z.array(z.enum(['name', 'email', 'phone', 'company', 'job_title'])).min(1).max(5), qualify: qualifySchema,
  booking_url: z.union([z.string().url().max(500), z.literal('')]), booking_rule: z.enum(['qualified', 'interested', 'off']),
  handoff_enabled: z.boolean(), handoff_hours: z.object({ tz: z.string().max(60), days: z.array(z.number().int().min(0).max(6)).max(7), start: z.number().int().min(0).max(23), end: z.number().int().min(1).max(24) }),
  offline_message: z.string().trim().min(1).max(400), allowed_domains: z.array(z.string().trim().max(120)).max(20), show_branding: z.boolean(), monthly_ai_cap: z.number().int().min(0).max(1000000),
}).parse(v)).handler(async ({ data, context }) => {
  const { ws, d } = await workspace(context);
  try { new Intl.DateTimeFormat('en', { timeZone: data.handoff_hours.tz }); } catch { throw new Error('Choose a valid time zone.'); }
  if (data.handoff_hours.end <= data.handoff_hours.start) throw new Error('Team hours must end after they start.');
  if (!data.lead_fields.includes('email') && !data.lead_fields.includes('phone')) throw new Error('Collect at least an email or a phone number.');
  const { error } = await d.from('chat_widgets').update({ ...data, booking_url: data.booking_url || null, updated_at: new Date().toISOString() }).eq('workspace_id', ws);
  if (error) throw new Error(error.message);
  return { ok: true };
});

export const listChatSources = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { ws, d } = await workspace(context);
  const { data } = await d.from('chat_sources').select('id,kind,title,url,status,pages,chunks,last_error,last_synced_at,created_at').eq('workspace_id', ws).order('created_at', { ascending: false });
  return (data ?? []) as { id: string; kind: 'website' | 'page' | 'text' | 'qa' | 'file'; title: string; url: string | null; status: string; pages: number; chunks: number; last_error: string | null; last_synced_at: string | null; created_at: string }[];
});

export const addChatSource = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('website'), url: z.string().max(500), max_pages: z.number().int().min(1).max(300), include: z.array(z.string().max(200)).max(20), exclude: z.array(z.string().max(200)).max(20) }),
  z.object({ kind: z.literal('page'), url: z.string().max(500) }),
  z.object({ kind: z.literal('text'), title: z.string().trim().min(1).max(200), body: z.string().trim().min(1).max(100000) }),
  z.object({ kind: z.literal('qa'), title: z.string().trim().min(1).max(300), body: z.string().trim().min(1).max(5000) }),
  z.object({ kind: z.literal('file'), title: z.string().trim().min(1).max(200), body: z.string().trim().min(1).max(100000) }),
]).parse(v)).handler(async ({ data, context }) => {
  const { ws, d, userId } = await workspace(context);
  const bot = await import('./chat-bot.server');
  const { count } = await d.from('chat_sources').select('id', { count: 'exact', head: true }).eq('workspace_id', ws);
  if ((count ?? 0) >= 200) throw new Error('You can add up to 200 knowledge sources.');
  if (data.kind === 'website' || data.kind === 'page') {
    const u = bot.safeUrl(/^https?:\/\//i.test(data.url) ? data.url : `https://${data.url}`);
    if (!u) throw new Error('Enter a public web address, like https://example.com');
    const settings = data.kind === 'website' ? { max_pages: data.max_pages, include: data.include.filter(Boolean).map(p => p.startsWith('/') ? p : `/${p}`), exclude: data.exclude.filter(Boolean).map(p => p.startsWith('/') ? p : `/${p}`) } : {};
    const { data: row, error } = await d.from('chat_sources').insert({ workspace_id: ws, kind: data.kind, title: u.hostname + (data.kind === 'page' ? u.pathname : ''), url: u.toString(), settings, created_by: userId }).select('id').single();
    if (error) throw new Error(error.message);
    await bot.startWebSync(row.id);
    return { id: row.id as string };
  }
  const { data: row, error } = await d.from('chat_sources').insert({ workspace_id: ws, kind: data.kind, title: data.title, body: data.body, created_by: userId, status: 'syncing' }).select('*').single();
  if (error) throw new Error(error.message);
  try { await bot.indexTextSource(row); }
  catch (e) { await d.from('chat_sources').update({ status: 'error', last_error: (e as Error).message.slice(0, 300) }).eq('id', row.id); throw e; }
  return { id: row.id as string };
});

export const chatSourceAction = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ id: z.string().uuid(), action: z.enum(['delete', 'resync']) }).parse(v)).handler(async ({ data, context }) => {
  const { ws, d } = await workspace(context);
  const { data: src } = await d.from('chat_sources').select('*').eq('id', data.id).eq('workspace_id', ws).maybeSingle();
  if (!src) throw new Error('Source not found');
  if (data.action === 'delete') { await d.from('chat_sources').delete().eq('id', src.id); return { ok: true }; }
  const bot = await import('./chat-bot.server');
  if (src.kind === 'website' || src.kind === 'page') {
    await d.from('chat_sources').update({ status: 'queued', settings: { ...(src.settings ?? {}), queue: null, done: null }, last_error: null }).eq('id', src.id);
    await bot.startWebSync(src.id);
  } else await bot.indexTextSource(src);
  return { ok: true };
});

/** Team replies take the conversation over from the bot. */
export const chatAgentReply = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ cid: z.string().uuid(), text: z.string().trim().min(1).max(4000) }).parse(v)).handler(async ({ data, context }) => {
  const { ws, d, userId } = await workspace(context);
  const { data: conv } = await d.from('chat_conversations').select('id,status').eq('id', data.cid).eq('workspace_id', ws).maybeSingle();
  if (!conv) throw new Error('Conversation not found');
  const { data: profile } = await d.from('profiles').select('full_name').eq('id', userId).maybeSingle();
  const author = String(profile?.full_name ?? '').split(' ')[0] || 'Team';
  if (conv.status !== 'human') await d.from('chat_messages').insert({ conversation_id: conv.id, workspace_id: ws, role: 'system', content: `${author} joined the chat` });
  const { error } = await d.from('chat_messages').insert({ conversation_id: conv.id, workspace_id: ws, role: 'agent', content: data.text, author_id: userId, meta: { author } });
  if (error) throw new Error(error.message);
  await d.from('chat_conversations').update({ status: 'human', assigned_to: userId, team_unread: 0, last_message_at: new Date().toISOString() }).eq('id', conv.id);
  return { ok: true };
});

export const chatSetStatus = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ cid: z.string().uuid(), status: z.enum(['bot', 'human', 'closed']), read: z.boolean().optional() }).parse(v)).handler(async ({ data, context }) => {
  const { ws, d, userId } = await workspace(context);
  const { data: conv } = await d.from('chat_conversations').select('id,status').eq('id', data.cid).eq('workspace_id', ws).maybeSingle();
  if (!conv) throw new Error('Conversation not found');
  if (conv.status !== data.status) {
    const note = data.status === 'bot' ? 'The assistant is back in this chat' : data.status === 'closed' ? 'This chat was closed. Send a message any time to start again.' : 'The team joined the chat';
    await d.from('chat_messages').insert({ conversation_id: conv.id, workspace_id: ws, role: 'system', content: note });
  }
  await d.from('chat_conversations').update({ status: data.status, ...(data.status === 'human' ? { assigned_to: userId } : {}), team_unread: 0 }).eq('id', conv.id);
  return { ok: true };
});

export const chatMarkRead = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ cid: z.string().uuid() }).parse(v)).handler(async ({ data, context }) => {
  const { ws, d } = await workspace(context);
  await d.from('chat_conversations').update({ team_unread: 0 }).eq('id', data.cid).eq('workspace_id', ws);
  return { ok: true };
});

/** Deletes a conversation and its messages (e.g. on a visitor's request). The CRM contact, if any, is kept. */
export const chatDelete = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ cid: z.string().uuid() }).parse(v)).handler(async ({ data, context }) => {
  const { ws, d } = await workspace(context);
  const { error } = await d.from('chat_conversations').delete().eq('id', data.cid).eq('workspace_id', ws);
  if (error) throw new Error(error.message);
  return { ok: true };
});
