import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { mergeInbox } from './unified-inbox';

/** Last 10 digits, so +91 98…, 9198… and 98… are the same number. */
const phoneKey = (v: string | null | undefined) => (v ?? '').replace(/\D/g, '').slice(-10);

/** `refresh: false` answers from the saved previews at once; `true` first fetches the latest messages from LinkedIn. */
export const listUnifiedInbox = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ refresh: z.boolean().default(true) }).parse(v ?? {})).handler(async ({ context, data: input }) => {
  const sb = context.supabase;
  const { data: ws, error } = await sb.rpc('current_workspace_id');
  if (error) throw error;
  if (!ws) throw new Error('Select a workspace');
  const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
  const { data: grants, error: grantError } = await db.from('outreach_account_access').select('account_id').eq('user_id', context.userId).eq('workspace_id', ws).limit(100);
  if (grantError) throw grantError;
  const ids = (grants ?? []).map(g => g.account_id).concat('00000000-0000-0000-0000-000000000000');
  const { data: accounts, error: accountError } = await db.from('unipile_accounts').select('id').eq('workspace_id', ws).or(`user_id.eq.${context.userId},id.in.(${ids.join(',')})`).order('id').limit(100);
  if (accountError) throw accountError;
  const { loadCampaignInbox, campaignInboxContacts } = await import('./linkedin-inbox.server');
  const allowed = new Set<string>();
  let accountIndex = 0;
  await Promise.all(Array.from({ length: Math.min(2, accounts?.length ?? 0) }, async () => {
    while (accountIndex < (accounts?.length ?? 0)) {
      const account = accounts?.[accountIndex++];
      if (!account) continue;
      const contacts = await campaignInboxContacts(db, account.id, ws);
      for (const contact of contacts) allowed.add(`${account.id}:${contact.id}`);
      if (contacts.length && input.refresh) {
        try { await loadCampaignInbox(account.id, context.userId); }
        catch (error) { console.error('Campaign inbox preview refresh failed', error instanceof Error ? error.message : 'Unknown error'); }
      }
    }
  }));
  // WhatsApp: only numbers a campaign or broadcast messaged. People who write to your number on their own stay out.
  const waAllowed = { numbers: new Set<string>(), contacts: new Set<string>() };
  for (let offset = 0; offset < 20000; offset += 1000) {
    const { data, error: rError } = await db.from('campaign_recipients').select('address,contact_id').eq('workspace_id', ws).eq('channel', 'whatsapp').not('sent_at', 'is', null).order('id').range(offset, offset + 999);
    if (rError) throw rError;
    for (const r of data ?? []) { const n = phoneKey(r.address); if (n) waAllowed.numbers.add(n); if (r.contact_id) waAllowed.contacts.add(r.contact_id); }
    if (!data || data.length < 1000) break;
  }
  const [li, em, wa, threads, outcomes] = await Promise.all([
    db.from('outreach_conversations').select('id,account_id,chat_id,picture,name,contact_id,classification,sentiment,updated_at,preview_text,preview_at,preview_mine').eq('workspace_id', ws).in('account_id', (accounts ?? []).map(a => a.id).concat('00000000-0000-0000-0000-000000000000')).order('preview_at', { ascending: false, nullsFirst: false }).limit(300),
    sb.from('email_sequence_enrollments').select('id,contact_id,replied_at,contacts(first_name,last_name,email)').eq('workspace_id', ws).not('replied_at', 'is', null).order('replied_at', { ascending: false }).limit(300),
    sb.from('whatsapp_messages').select('id,address,contact_id,body,direction,created_at,contacts(first_name,last_name)').eq('workspace_id', ws).order('created_at', { ascending: false }).limit(500),
    sb.from('email_reply_threads').select('id,enrollment_id,contact_id,last_inbound_at,preview,classification,contacts(first_name,last_name,email)').eq('workspace_id', ws).order('last_inbound_at', { ascending: false }).limit(300),
    sb.from('whatsapp_conversation_outcomes').select('address,classification,message_id').eq('workspace_id', ws).limit(1000),
  ]);
  for (const r of [li, em, wa, threads, outcomes]) if (r.error) throw r.error;
  const person = (c: { first_name?: string | null; last_name?: string | null; email?: string | null } | null) => c ? [c.first_name, c.last_name].filter(Boolean).join(' ') || c.email || '' : '';
  return mergeInbox({
    linkedin: (li.data ?? []).filter(c => c.contact_id && allowed.has(`${c.account_id}:${c.contact_id}`)),
    email: [...(threads.data ?? []).map(t => ({ id: t.enrollment_id, threadId: t.id, contact_id: t.contact_id, replied_at: t.last_inbound_at, preview: t.preview, classification: t.classification, name: person(t.contacts) || 'Email lead' })), ...(em.data ?? []).filter(e => !threads.data?.some(t => t.enrollment_id === e.id)).map(e => ({ id: e.id, contact_id: e.contact_id, replied_at: e.replied_at, name: person(e.contacts) || 'Email lead' }))],
    whatsapp: (wa.data ?? []).filter(w => waAllowed.numbers.has(phoneKey(w.address)) || (w.contact_id && waAllowed.contacts.has(w.contact_id))).map(w => ({ address: w.address, contact_id: w.contact_id, body: w.body, classification: outcomes.data?.find(o => o.address === w.address && o.message_id === w.id)?.classification ?? null, direction: w.direction, created_at: w.created_at, name: person(w.contacts) || null })),
  });
});
