import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { emailReviewSchema, matchingInbound, plainReplyHtml, reviewedReturnAt, threadReference } from './email-inbox';

export const listEmailInbox = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.from('email_reply_threads').select('*,contacts(first_name,last_name,email,job_title,city,companies(name))').order('last_inbound_at', { ascending: false }).limit(500);
  if (error) throw error;
  return data ?? [];
});

export const emailThreadMessages = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ id: z.string().uuid() }).parse(v)).handler(async ({ data, context }) => {
  const { data: thread, error } = await context.supabase.from('email_reply_threads').select('id').eq('id', data.id).single();
  if (error || !thread) throw new Error('Conversation not available');
  const result = await context.supabase.from('email_reply_messages').select('*').eq('thread_id', thread.id).order('message_at').limit(300);
  if (result.error) throw result.error;
  return result.data ?? [];
});

export const syncEmailInbox = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ mailboxId: z.string().uuid(), offset: z.number().int().min(0).default(0) }).parse(v)).handler(async ({ data, context }) => {
  const { data: workspace, error: wsError } = await context.supabase.rpc('current_workspace_id');
  if (wsError || !workspace) throw new Error('Select a workspace');
  const { data: role } = await context.supabase.rpc('workspace_role', { _workspace: workspace });
  if (!role) throw new Error('Workspace membership required');
  const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
  const { data: mb } = await db.from('mailboxes').select('*').eq('id', data.mailboxId).eq('workspace_id', workspace).single();
  if (!mb || (mb.user_id !== context.userId && !['owner', 'admin'].includes(role))) throw new Error('Mailbox owner permission required');
  if (!['GOOGLE', 'OUTLOOK'].includes(mb.provider)) throw new Error('SMTP cannot read replies; connect Google or Microsoft');
  const { data: enrollments, error } = await db.from('email_sequence_enrollments').select('*,contacts(email)').eq('workspace_id', workspace).eq('mailbox_id', mb.id).not('thread_ref', 'is', null).order('created_at', { ascending: false }).range(data.offset, data.offset + 9);
  if (error) throw error;
  const { readMailboxThread } = await import('./mail-senders.server');
  const { reserveCost } = await import('./cost-controls.server');
  let synced = 0;
  const failures: string[] = [];
  for (const e of enrollments ?? []) {
    const ref = threadReference(e.thread_ref);
    if (!ref || !e.contacts?.email || !e.last_sent_at) continue;
    try {
      const { data: sequence, error: sequenceError } = await db.from('email_sequences').select('id,project_id').eq('id', e.sequence_id).eq('workspace_id', workspace).single();
      if (sequenceError) throw sequenceError;
      await reserveCost({ workspace, project: sequence.project_id, campaign: sequence.id, category: 'email', key: `inbox-sync:${e.id}:${crypto.randomUUID()}` });
      const messages = await readMailboxThread(mb, e.thread_ref ?? '');
      const inbound = matchingInbound(messages, e.contacts.email, e.created_at).sort((a, b) => a.at.localeCompare(b.at));
      const last = inbound.at(-1);
      if (!last) continue;
      const { data: existing, error: existingError } = await db.from('email_reply_threads').select('*').eq('mailbox_id', mb.id).eq('provider_thread_id', ref.tid).maybeSingle();
      if (existingError) throw existingError;
      if (existing && existing.contact_id !== e.contact_id) throw new Error('Provider thread is already linked to a different lead');
      const result = existing ? await db.from('email_reply_threads').update({ last_inbound_at: last.at, preview: last.body.slice(0, 160), ...(last.at > existing.last_inbound_at ? { draft: '', draft_inbound_at: null } : {}) }).eq('id', existing.id).select('id').single() : await db.from('email_reply_threads').insert({ workspace_id: workspace, mailbox_id: mb.id, enrollment_id: e.id, contact_id: e.contact_id, provider_thread_id: ref.tid, subject: last.subject, last_inbound_at: last.at, preview: last.body.slice(0, 160) }).select('id').single();
      if (result.error) throw result.error;
      const valid = messages.filter(m => !m.inbound || inbound.some(i => i.providerId === m.providerId));
      const saved = await db.from('email_reply_messages').upsert(valid.map(m => ({ workspace_id: workspace, thread_id: result.data.id, provider_id: m.providerId, body: m.body, sender_email: m.from, message_at: m.at, direction: m.inbound ? 'inbound' : 'outbound', status: m.inbound ? 'received' : 'sent', provider_ref: JSON.stringify({ tid: ref.tid, ...(m.messageId ? { mid: m.messageId } : {}) }) })), { onConflict: 'thread_id,provider_id', ignoreDuplicates: true });
      if (saved.error) throw saved.error;
      // The insertion trigger atomically stops follow-ups with actual inbound evidence.
      synced++;
    } catch (err) { failures.push((err as Error).message); }
  }
  return { synced, failures, nextOffset: enrollments?.length === 10 ? data.offset + 10 : null };
});

export const saveEmailReview = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => emailReviewSchema.parse(v)).handler(async ({ data, context }) => {
  const { data: thread, error } = await context.supabase.from('email_reply_threads').select('*').eq('id', data.id).single();
  if (error || !thread) throw new Error('Conversation not available');
  const { data: role } = await context.supabase.rpc('workspace_role', { _workspace: thread.workspace_id });
  if (!role || !['owner', 'admin', 'member'].includes(role)) throw new Error('Workspace editing permission required');
  const returnAt = reviewedReturnAt(data.classification, data.returnAt);
  const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
  const saved = await db.from('email_reply_threads').update({ classification: data.classification, stage: data.stage, next_step: data.nextStep, return_at: returnAt, draft: data.draft, draft_inbound_at: thread.last_inbound_at, assignee_id: data.assigneeId, reviewed_by: context.userId, reviewed_at: new Date().toISOString() }).eq('id', thread.id).eq('last_inbound_at',data.revision).select('id').maybeSingle();
  if (saved.error) throw saved.error;
  if (!saved.data) throw new Error('A new reply arrived; review the conversation again');
  return { saved: true };
});

export const sendEmailInboxReply = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ id: z.string().uuid(), text: z.string().trim().min(1).max(16000), revision: z.string().datetime({ offset: true }), key: z.string().uuid() }).parse(v)).handler(async ({ data, context }) => {
  const { data: thread, error } = await context.supabase.from('email_reply_threads').select('*').eq('id', data.id).single();
  if (error || !thread) throw new Error('Conversation not available');
  const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
  const { data: mb, error: mbError } = await db.from('mailboxes').select('*').eq('id', thread.mailbox_id).eq('workspace_id', thread.workspace_id).single();
  if (mbError) throw mbError;
  const { data: contact, error: contactError } = await context.supabase.from('contacts').select('email,first_name,last_name').eq('id', thread.contact_id).single();
  if (contactError || !contact?.email) throw new Error('Recipient email unavailable');
  const { data: inbound, error: inboundError } = await db.from('email_reply_messages').select('*').eq('thread_id', thread.id).eq('direction', 'inbound').order('message_at', { ascending: false }).limit(1).single();
  if (inboundError || !inbound?.provider_id || !inbound.provider_ref) throw new Error('Sync the original inbound message first');
  const { data: reservation, error: reserveError } = await db.rpc('reserve_email_inbox_reply', { _thread: thread.id, _actor: context.userId, _body: data.text, _revision: data.revision, _key: data.key });
  if (reserveError) throw reserveError;
  const { replyToMailboxThread } = await import('./mail-senders.server');
  try {
    const ref = await replyToMailboxThread(mb, inbound.provider_id, { email: contact.email, name: [contact.first_name, contact.last_name].filter(Boolean).join(' ') }, /^re:/i.test(thread.subject) ? thread.subject : `Re: ${thread.subject}`, plainReplyHtml(data.text), inbound.provider_ref);
    const saved = await db.from('email_reply_messages').update({ status: 'sent', provider_ref: ref }).eq('id', reservation);
    if (saved.error) throw saved.error;
    const cleared = await db.from('email_reply_threads').update({ draft: '', draft_inbound_at: null }).eq('id', thread.id).eq('last_inbound_at', data.revision);
    if (cleared.error) throw cleared.error;
    return { sent: true };
  } catch (err) {
    await db.from('email_reply_messages').update({ status: 'uncertain' }).eq('id', reservation);
    console.error('Inbox reply dispatch requires review', (err as Error).message);
    throw new Error('Delivery could not be confirmed. Check the original mailbox before attempting another reply.');
  }
});

export const assistEmailInboxReply = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ id: z.string().uuid() }).parse(v)).handler(async ({ data, context }) => {
  const { data: thread, error } = await context.supabase.from('email_reply_threads').select('*').eq('id', data.id).single();
  if (error || !thread) throw new Error('Conversation not available');
  const { data: role } = await context.supabase.rpc('workspace_role', { _workspace: thread.workspace_id });
  if (!role || !['owner', 'admin', 'member'].includes(role)) throw new Error('Workspace editing permission required');
  const { data: enrollment, error: enrollmentError } = await context.supabase.from('email_sequence_enrollments').select('sequence_id,email_sequences(project_id)').eq('id', thread.enrollment_id).single();
  if (enrollmentError) throw enrollmentError;
  const { data: messages, error: messagesError } = await context.supabase.from('email_reply_messages').select('body,direction').eq('thread_id', thread.id).order('message_at', { ascending: false }).limit(30);
  if (messagesError) throw messagesError;
  const project = enrollment.email_sequences?.project_id ?? null;
  const { replyKnowledge } = await import('./reply-knowledge.server');
  const knowledge = await replyKnowledge(context.supabase, thread.workspace_id, project);
  const { reserveCost } = await import('./cost-controls.server');
  await reserveCost({ workspace: thread.workspace_id, project, campaign: enrollment.sequence_id, category: 'ai_draft', key: `email-reply-ai:${crypto.randomUUID()}` });
  const { assistReply } = await import('./outreach-ai.server');
  const result = await assistReply({ mode: 'reply', text: [...(messages ?? [])].reverse().map(m => `${m.direction === 'inbound' ? 'Lead' : 'Me'}: ${m.body}`).join('\n').slice(-16000) }, knowledge.offer, knowledge.tone, knowledge.bookingUrl, knowledge.facts);
  const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
  const saved = await db.from('email_reply_threads').update({ draft: result.suggested_reply.slice(0,16000), draft_inbound_at: thread.last_inbound_at }).eq('id', thread.id).eq('last_inbound_at', thread.last_inbound_at).select('id').maybeSingle();
  if (saved.error) throw saved.error;
  if (!saved.data) throw new Error('A new reply arrived; regenerate your draft');
  return result;
});