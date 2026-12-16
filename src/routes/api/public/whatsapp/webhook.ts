import { createFileRoute } from '@tanstack/react-router';

type WaMedia = { id?: string; mime_type?: string; caption?: string; filename?: string };
type WaMessage = {
  id: string; from: string; timestamp?: string; type: string; context?: { id?: string };
  text?: { body: string }; button?: { text?: string }; interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
  image?: WaMedia; video?: WaMedia; audio?: WaMedia; document?: WaMedia; sticker?: WaMedia;
  location?: { latitude?: number; longitude?: number; name?: string; address?: string };
  contacts?: { name?: { formatted_name?: string } }[]; reaction?: { emoji?: string };
};
type WaBody = { entry?: { changes?: { field?: string; value?: {
  message_echoes?: (WaMessage & { to: string })[];
  metadata?: { phone_number_id?: string };
  contacts?: { wa_id?: string; profile?: { name?: string } }[];
  statuses?: { id: string; status: string; errors?: { title?: string; message?: string; error_data?: { details?: string } }[] }[];
  messages?: WaMessage[];
} }[] }[] };

async function admin() { const { supabaseAdmin } = await import('@/integrations/supabase/client.server'); return supabaseAdmin; }

/** What to show and store for any message type: readable text, the kind, and media to fetch on demand. */
function describe(m: WaMessage): { body: string; kind: string; media: WaMedia | null } {
  switch (m.type) {
    case 'text': return { body: m.text?.body ?? '', kind: 'text', media: null };
    case 'button': return { body: m.button?.text ?? 'Button', kind: 'button', media: null };
    case 'interactive': return { body: m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? 'Reply', kind: 'button', media: null };
    case 'image': case 'video': case 'audio': case 'document': case 'sticker': {
      const media = m[m.type] ?? null;
      const label = { image: 'Photo', video: 'Video', audio: 'Voice message', document: 'Document', sticker: 'Sticker' }[m.type];
      return { body: media?.caption || (m.type === 'document' && media?.filename ? media.filename : label), kind: m.type, media };
    }
    case 'location': return { body: m.location?.name || m.location?.address || `Location ${m.location?.latitude ?? ''}, ${m.location?.longitude ?? ''}`, kind: 'location', media: m.location ? { caption: `https://maps.google.com/?q=${m.location.latitude},${m.location.longitude}` } : null };
    case 'contacts': return { body: `Contact card: ${m.contacts?.[0]?.name?.formatted_name ?? ''}`.trim(), kind: 'contacts', media: null };
    case 'reaction': return { body: `Reacted ${m.reaction?.emoji ?? ''}`.trim(), kind: 'reaction', media: null };
    default: return { body: `[${m.type}]`, kind: m.type || 'unknown', media: null };
  }
}

export const Route = createFileRoute('/api/public/whatsapp/webhook')({ server: { handlers: {
 GET:async({request})=>{const u=new URL(request.url);const db=await admin();const {data,error}=await db.from('integrations').select('config').eq('provider','whatsapp');if(error)throw error;const token=u.searchParams.get('hub.verify_token');const platform=process.env['META_WEBHOOK_VERIFY_TOKEN'];const match=token&&((!!platform&&token===platform)||(data??[]).some(r=>(r.config as Record<string,string>)['verify_token']===token));return match&&u.searchParams.get('hub.mode')==='subscribe'?new Response(u.searchParams.get('hub.challenge')??''):new Response('Forbidden',{status:403});},
 POST: async ({ request }) => {
  const raw = await request.text();
  let body: WaBody;
  try { body = JSON.parse(raw); } catch { return new Response('Invalid payload', { status: 400 }); }
  const db = await admin();
  const { open, hmacSha256Hex } = await import('@/lib/secure-box.server');
  const sig = request.headers.get('x-hub-signature-256') ?? '';
  const touched = new Map<string, string>();
  for (const e of body.entry ?? []) for (const ch of e.changes ?? []) {
    const phone = ch.value?.metadata?.phone_number_id;
    if (!phone) return new Response('Missing phone number', { status: 400 });
    const { data: row, error } = await db.from('integrations').select('workspace_id,secret_ciphertext').eq('provider', 'whatsapp').eq('config->>phone_number_id', phone).maybeSingle();
    if (error) throw error;
    if (!row?.secret_ciphertext) return new Response('Not configured', { status: 404 });
    const secret = await open<{ app_secret: string }>(row.secret_ciphertext);
    const expected = `sha256=${await hmacSha256Hex(secret.app_secret, raw)}`;
    let difference = sig.length ^ expected.length;
    for (let i = 0; i < expected.length; i++) difference |= expected.charCodeAt(i) ^ (sig.charCodeAt(i) || 0);
    if (difference !== 0) return new Response('Bad signature', { status: 401 });
    const ws = row.workspace_id;

    // Delivery receipts: broadcast recipients and the conversation log, with Meta's reason when it failed.
    for (const s of ch.value?.statuses ?? []) {
      const reason = s.errors?.[0] ? [s.errors[0].title, s.errors[0].error_data?.details ?? s.errors[0].message].filter(Boolean).join(' — ').slice(0, 500) : null;
      const { data: r, error } = await db.from('campaign_recipients').update({ status: s.status, error: reason }).eq('workspace_id', ws).eq('channel', 'whatsapp').eq('provider_message_id', s.id).select('campaign_id').maybeSingle();
      if (error) throw error;
      if (r) touched.set(r.campaign_id, ws);
      await db.from('whatsapp_messages').update({ status: s.status, ...(reason ? { error: reason } : {}) } as never).eq('workspace_id', ws).eq('provider_message_id', s.id);
    }

    // Co-existence: what the team sends from the WhatsApp Business phone app, so the Inbox shows the whole chat.
    for (const m of ch.value?.message_echoes ?? []) {
      const { data: found } = await db.rpc('whatsapp_find_contact' as never, { _workspace: ws, _digits: m.to } as never) as { data: string | null };
      const d = describe(m);
      const at = m.timestamp ? new Date(Number(m.timestamp) * 1000) : new Date();
      const { error: echoError } = await db.from('whatsapp_messages').insert({ workspace_id: ws, phone_number_id: phone, address: m.to, contact_id: found ?? null, direction: 'outbound', body: d.body.slice(0, 4096), kind: d.kind, media: d.media, provider_message_id: m.id, status: 'sent', created_at: Number.isNaN(at.getTime()) ? new Date().toISOString() : at.toISOString() } as never);
      if (echoError && echoError.code !== '23505') throw echoError;
    }

    for (const m of ch.value?.messages ?? []) {
      // The contact for this number (indexed lookup), created on first message like any shared inbox does.
      const { data: found } = await db.rpc('whatsapp_find_contact' as never, { _workspace: ws, _digits: m.from } as never) as { data: string | null };
      let contact: { id: string } | null = found ? { id: found } : null;
      if (!contact) {
        const profileName = (ch.value?.contacts ?? []).find(c => c.wa_id === m.from)?.profile?.name?.trim() ?? '';
        const [first, ...rest] = profileName.split(/\s+/);
        const { data: created } = await db.from('contacts').insert({ workspace_id: ws, first_name: first || `+${m.from}`, last_name: rest.join(' ') || null, mobile: `+${m.from}`, source: 'whatsapp', whatsapp_opt_in: false } as never).select('id').maybeSingle();
        contact = created ? { id: (created as { id: string }).id } : null;
      }
      const timestamp = m.timestamp ? new Date(Number(m.timestamp) * 1000) : new Date();
      const d = describe(m);
      const { error: insertError } = await db.from('whatsapp_messages').insert({ workspace_id: ws, phone_number_id: phone, address: m.from, contact_id: contact?.id ?? null, direction: 'inbound', body: d.body.slice(0, 4096), kind: d.kind, media: d.media, provider_message_id: m.id, created_at: Number.isNaN(timestamp.getTime()) ? new Date().toISOString() : timestamp.toISOString() } as never);
      if (insertError?.code === '23505') continue;
      if (insertError) throw insertError;

      // A reply to a broadcast marks that broadcast's recipient as replied.
      const { data: sent, error: sentError } = await db.from('campaign_recipients').select('id,campaign_id,provider_message_id').eq('workspace_id', ws).eq('channel', 'whatsapp').eq('address', m.from).in('status', ['sent', 'delivered', 'read', 'replied']);
      if (sentError) throw sentError;
      const matches = m.context?.id ? (sent ?? []).filter(r => r.provider_message_id === m.context?.id) : sent ?? [];
      const campaigns = [...new Set(matches.map(r => r.campaign_id))];
      if (campaigns.length === 1) {
        const { error } = await db.from('campaign_recipients').update({ status: 'replied' }).eq('workspace_id', ws).in('id', matches.map(r => r.id));
        if (error) throw error;
        const id = campaigns[0];
        if (id) touched.set(String(id), ws);
      }
      if (contact) await db.from('activities').insert({ workspace_id: ws, entity_type: 'contact', entity_id: contact.id, kind: 'whatsapp_replied', summary: `WhatsApp message: ${d.body.slice(0, 200)}` });
      try {
        const { handleInboundAutomation } = await import('@/lib/whatsapp-auto.server');
        await handleInboundAutomation(ws, phone, m.from, m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title, m.id, contact);
      } catch (error) { console.error('WhatsApp automatic reply failed', error); }
    }
  }
  for (const [id, ws] of touched) {
    const count = async (statuses: string[]) => { const { count, error } = await db.from('campaign_recipients').select('id', { count: 'exact', head: true }).eq('workspace_id', ws).eq('campaign_id', id).in('status', statuses); if (error) throw error; return count ?? 0; };
    const { error } = await db.from('whatsapp_campaigns').update({ delivered: await count(['delivered', 'read', 'replied']), replies: await count(['replied']), failed: await count(['failed']) }).eq('workspace_id', ws).eq('id', id);
    if (error) throw error;
  }
  return new Response('ok');
 },
} } });
