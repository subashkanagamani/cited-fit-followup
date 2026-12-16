// WhatsApp shared inbox actions that need the server: free-form replies inside the 24-hour window, opening media,
// and the WhatsApp business profile. Status, assignee, notes and quick replies are written from the browser under RLS.
import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

type Ctx = { supabase: { rpc: (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>; from: (t: string) => any }; userId: string }; // eslint-disable-line @typescript-eslint/no-explicit-any
const ctx = (c: unknown) => c as Ctx;
const WINDOW_MS = 24 * 3600 * 1000;

async function workspace(c: Ctx) {
  const { data } = await c.supabase.rpc('current_workspace_id', {});
  if (!data) throw new Error('Select a workspace first.');
  return data as string;
}
async function connection(ws: string) {
  const p = await import('./providers.server');
  const wa = await p.loadIntegration<{ access_token: string }>('whatsapp', ws);
  if (!wa?.secret.access_token || !wa.config['phone_number_id']) throw new Error('Connect WhatsApp Business first.');
  return { p, token: wa.secret.access_token, phone: wa.config['phone_number_id'] };
}

/** A free-form reply. Meta allows it only within 24 hours of the person's last message; outside it, use a template. */
export const sendWhatsappText = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ key: z.string().uuid(), address: z.string().regex(/^\d{5,20}$/), text: z.string().trim().min(1).max(4096) }).parse(v))
  .handler(async ({ data, context }) => {
    const c = ctx(context);
    const ws = await workspace(c);
    const { data: conv, error } = await c.supabase.from('whatsapp_conversations').select('id,contact_id,last_inbound_at').eq('workspace_id', ws).eq('address', data.address).maybeSingle();
    if (error) throw error;
    if (!conv) throw new Error('Conversation not found.');
    if (!conv.last_inbound_at || Date.now() - Date.parse(conv.last_inbound_at) > WINDOW_MS) throw new Error('The 24-hour reply window has closed. Send an approved template instead.');
    if (!conv.contact_id) throw new Error('This number has no contact yet. Try again in a moment.');
    const { data: allowed, error: consentError } = await c.supabase.rpc('outreach_contact_allowed', { _contact: conv.contact_id });
    if (consentError) throw consentError;
    if (allowed === false) throw new Error('This contact is marked do-not-contact.');
    const wa = await connection(ws);
    const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
    // Same atomic, request-keyed reservation as template replies: a double click or retry can't send twice.
    const { data: reservation, error: reserveError } = await db.rpc('reserve_whatsapp_manual_reply', { _workspace: ws, _actor: c.userId, _contact: conv.contact_id, _phone: wa.phone, _address: data.address, _body: data.text, _key: data.key });
    if (reserveError) throw reserveError;
    try {
      const id = await wa.p.waSendText(wa.token, wa.phone, data.address, data.text);
      await db.from('whatsapp_messages').update({ provider_message_id: id, status: 'sent', kind: 'text', author_id: c.userId } as never).eq('id', reservation as string);
    } catch (e) {
      await db.from('whatsapp_messages').update({ status: 'failed', kind: 'text', author_id: c.userId, error: (e as Error).message.slice(0, 500) } as never).eq('id', reservation as string);
      throw new Error(`WhatsApp didn't accept the message: ${(e as Error).message}`);
    }
    // A person replying takes the chat over from the AI assistant.
    await db.from('whatsapp_conversations' as never).update({ mode: 'human', unread: 0 } as never).eq('id', conv.id);
    return { ok: true };
  });

/** Opens a photo, video, voice note or document someone sent. Returned inline (max 8 MB) for the browser to show. */
export const whatsappMedia = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ messageId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const c = ctx(context);
    const ws = await workspace(c);
    const { data: msg, error } = await c.supabase.from('whatsapp_messages').select('media,workspace_id').eq('id', data.messageId).maybeSingle();
    if (error) throw error;
    const media = (msg?.media ?? null) as { id?: string; mime_type?: string; filename?: string } | null;
    if (!msg || msg.workspace_id !== ws || !media?.id) throw new Error('No file on this message.');
    const wa = await connection(ws);
    const meta = await fetch(`https://graph.facebook.com/v21.0/${media.id}`, { headers: { Authorization: `Bearer ${wa.token}` } });
    if (!meta.ok) throw new Error('WhatsApp no longer has this file (files expire after about 30 days).');
    const { url, mime_type, file_size } = await meta.json() as { url: string; mime_type?: string; file_size?: number };
    if ((file_size ?? 0) > 8 * 1024 * 1024) throw new Error('This file is larger than 8 MB.');
    const file = await fetch(url, { headers: { Authorization: `Bearer ${wa.token}` } });
    if (!file.ok) throw new Error('Could not download the file from WhatsApp.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { mime: mime_type ?? media.mime_type ?? 'application/octet-stream', filename: media.filename ?? null, base64: btoa(bin) };
  });

const PROFILE_FIELDS = 'about,address,description,email,websites,vertical,profile_picture_url';
export const VERTICALS = ['OTHER', 'AUTO', 'BEAUTY', 'APPAREL', 'EDU', 'ENTERTAIN', 'EVENT_PLAN', 'FINANCE', 'GROCERY', 'GOVT', 'HOTEL', 'HEALTH', 'NONPROFIT', 'PROF_SERVICES', 'RETAIL', 'TRAVEL', 'RESTAURANT'] as const;

/** The business profile people see when they tap your name in WhatsApp. */
export const whatsappProfile = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const wa = await connection(await workspace(ctx(context)));
    const res = await fetch(`https://graph.facebook.com/v21.0/${wa.phone}/whatsapp_business_profile?fields=${PROFILE_FIELDS}`, { headers: { Authorization: `Bearer ${wa.token}` } });
    if (!res.ok) throw new Error(`Couldn't read the WhatsApp profile: ${(await res.text()).slice(0, 200)}`);
    const j = await res.json() as { data?: { about?: string; address?: string; description?: string; email?: string; websites?: string[]; vertical?: string; profile_picture_url?: string }[] };
    const p = j.data?.[0] ?? {};
    return { about: p.about ?? '', address: p.address ?? '', description: p.description ?? '', email: p.email ?? '', websites: p.websites ?? [], vertical: p.vertical ?? 'OTHER', picture: p.profile_picture_url ?? '' };
  });

export const saveWhatsappProfile = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    about: z.string().trim().max(139), address: z.string().trim().max(256), description: z.string().trim().max(512),
    email: z.union([z.literal(''), z.string().trim().email().max(128)]), websites: z.array(z.string().trim().url().max(256)).max(2), vertical: z.enum(VERTICALS),
  }).parse(v))
  .handler(async ({ data, context }) => {
    const c = ctx(context);
    const { data: manager } = await c.supabase.rpc('is_manager', { _user_id: c.userId });
    if (!manager) throw new Error('Only an owner or admin can change the WhatsApp profile.');
    const wa = await connection(await workspace(c));
    const body: Record<string, unknown> = { messaging_product: 'whatsapp', about: data.about || undefined, address: data.address, description: data.description, email: data.email, websites: data.websites, vertical: data.vertical };
    const res = await fetch(`https://graph.facebook.com/v21.0/${wa.phone}/whatsapp_business_profile`, { method: 'POST', headers: { Authorization: `Bearer ${wa.token}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(`WhatsApp didn't accept the profile: ${(await res.text()).slice(0, 200)}`);
    return { ok: true };
  });

/** Connection health, like Gallabox's webhook check: token works, our app receives this account's events, last event seen. */
export const whatsappHealth = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const c = ctx(context);
    const ws = await workspace(c);
    const p = await import('./providers.server');
    const wa = await p.loadIntegration<{ access_token: string }>('whatsapp', ws);
    if (!wa?.secret.access_token) return null;
    const token = wa.secret.access_token, waba = wa.config['business_account_id'] ?? '';
    let tokenOk = true, tokenError = '';
    try { await p.waCheck(token, wa.config['phone_number_id'] ?? ''); } catch (e) { tokenOk = false; tokenError = (e as Error).message.slice(0, 200); }
    let subscribed: boolean | null = null;
    if (tokenOk && waba) {
      const r = await fetch(`https://graph.facebook.com/v21.0/${waba}/subscribed_apps`, { headers: { Authorization: `Bearer ${token}` } });
      if (r.ok) { const j = await r.json() as { data?: unknown[] }; subscribed = (j.data ?? []).length > 0; }
    }
    const { data: last } = await c.supabase.from('whatsapp_messages').select('created_at').eq('workspace_id', ws).eq('direction', 'inbound').order('created_at', { ascending: false }).limit(1).maybeSingle();
    return { tokenOk, tokenError, subscribed, lastEventAt: (last?.created_at as string | undefined) ?? null, connectedVia: wa.config['connected_via'] === 'embedded_signup' ? 'facebook' : 'manual', coexistence: wa.config['coexistence'] === 'true', connectedAt: wa.config['connected_at'] ?? null };
  });

/** Resync: subscribe RevoLogic to the account's events again and refresh the number's name. */
export const whatsappResync = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const c = ctx(context);
    const { data: manager } = await c.supabase.rpc('is_manager', { _user_id: c.userId });
    if (!manager) throw new Error('Only an owner or admin can resync WhatsApp.');
    const ws = await workspace(c);
    const wa = await connection(ws);
    const { loadIntegration } = await import('./providers.server');
    const row = await loadIntegration('whatsapp', ws);
    const waba = row?.config['business_account_id'];
    if (waba) {
      const r = await fetch(`https://graph.facebook.com/v21.0/${waba}/subscribed_apps`, { method: 'POST', headers: { Authorization: `Bearer ${wa.token}` } });
      if (!r.ok) throw new Error(`Meta refused the resync: ${(await r.text()).slice(0, 200)}`);
    }
    const info = await wa.p.waCheck(wa.token, wa.phone);
    const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
    const { data: existing } = await db.from('integrations').select('config').eq('provider', 'whatsapp').eq('workspace_id', ws).maybeSingle();
    await db.from('integrations').update({ config: { ...((existing?.config ?? {}) as Record<string, unknown>), display_phone: info.display_phone_number, verified_name: info.verified_name } as never }).eq('provider', 'whatsapp').eq('workspace_id', ws);
    return { ok: true, number: info.display_phone_number };
  });
