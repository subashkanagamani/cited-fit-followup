import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { mergeInbox } from './unified-inbox';

export const listUnifiedInbox = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const sb = context.supabase;
  const { data: ws, error } = await sb.rpc('current_workspace_id');
  if (error) throw error;
  if (!ws) throw new Error('Select a workspace');
  const [li, em, wa, threads] = await Promise.all([
    sb.from('outreach_conversations').select('id,name,contact_id,classification,sentiment,updated_at').eq('workspace_id', ws).order('updated_at', { ascending: false }).limit(300),
    sb.from('email_sequence_enrollments').select('id,contact_id,replied_at,contacts(first_name,last_name,email)').eq('workspace_id', ws).not('replied_at', 'is', null).order('replied_at', { ascending: false }).limit(300),
    sb.from('whatsapp_messages').select('address,contact_id,body,direction,created_at,contacts(first_name,last_name)').eq('workspace_id', ws).order('created_at', { ascending: false }).limit(500),
    sb.from('email_reply_threads').select('id,enrollment_id,contact_id,last_inbound_at,preview,classification,contacts(first_name,last_name,email)').eq('workspace_id', ws).order('last_inbound_at', { ascending: false }).limit(300),
  ]);
  for (const r of [li, em, wa, threads]) if (r.error) throw r.error;
  const person = (c: { first_name?: string | null; last_name?: string | null; email?: string | null } | null) => c ? [c.first_name, c.last_name].filter(Boolean).join(' ') || c.email || '' : '';
  return mergeInbox({
    linkedin: li.data ?? [],
    email: [...(threads.data ?? []).map(t => ({ id: t.enrollment_id, threadId: t.id, contact_id: t.contact_id, replied_at: t.last_inbound_at, preview: t.preview, classification: t.classification, name: person(t.contacts) || 'Email lead' })), ...(em.data ?? []).filter(e => !threads.data?.some(t => t.enrollment_id === e.id)).map(e => ({ id: e.id, contact_id: e.contact_id, replied_at: e.replied_at, name: person(e.contacts) || 'Email lead' }))],
    whatsapp: (wa.data ?? []).map(w => ({ address: w.address, contact_id: w.contact_id, body: w.body, direction: w.direction, created_at: w.created_at, name: person(w.contacts) || null })),
  });
});
