import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

const brief = z.object({ offer: z.string().max(600), tone: z.string().max(200), goal: z.string().max(200) });

/** "Write with AI" in the campaign builder: drafts one step from the campaign's brief. Never saves or sends. */
export const draftCampaignStep = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ kind: z.enum(['invite', 'message', 'email', 'whatsapp']), brief, senderName: z.string().max(80), day: z.number().int().min(1).max(400), earlier: z.array(z.string().max(4000)).max(10) }).parse(v))
  .handler(async ({ data, context }) => {
    const { data: ws } = await context.supabase.rpc('current_workspace_id');
    if (!ws) throw new Error('Select a workspace');
    const { replyKnowledge } = await import('./reply-knowledge.server');
    const knowledge = await replyKnowledge(context.supabase, ws, null);
    const { reserveCost } = await import('./cost-controls.server');
    await reserveCost({ workspace: ws, category: 'ai_draft', key: `step-ai:${crypto.randomUUID()}` });
    const { AiBlockedError, draftCampaignStepText } = await import('./campaign-ai.server');
    try {
      const text = await draftCampaignStepText({ kind: data.kind, brief: data.brief, workspaceOffer: knowledge.offer, senderName: data.senderName, day: data.day, earlier: data.earlier });
      // LinkedIn refuses a note over 300 characters, so a long draft is cut at the last full sentence that fits.
      if (data.kind !== 'invite' || text.length <= 300) return { text };
      const cut = text.slice(0, 300); const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
      return { text: stop > 120 ? cut.slice(0, stop + 1) : cut.slice(0, cut.lastIndexOf(' ')) };
    } catch (error) {
      if (error instanceof AiBlockedError) {
        const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
        await db.from('outreach_settings').upsert({ workspace_id: ws, ai_paused_reason: error.message, updated_by: context.userId }, { onConflict: 'workspace_id' });
      }
      throw error;
    }
  });

const EMAIL_STAGE = { interested: 'hot', booked: 'demo', not_interested: 'lost' } as const;

/** Outcome buttons on Email and WhatsApp conversations: same effect as on LinkedIn ones. */
export const markChannelOutcome = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ channel: z.enum(['email', 'whatsapp']), contactId: z.string().uuid(), threadId: z.string().uuid().optional(), outcome: z.enum(['interested', 'not_interested', 'booked']) }).parse(v))
  .handler(async ({ data, context }) => {
    const { data: ws } = await context.supabase.rpc('current_workspace_id');
    if (!ws) throw new Error('Select a workspace');
    // Read with the caller's own access: proves the prospect is theirs to see in the active workspace.
    const { data: contact, error } = await context.supabase.from('contacts').select('id').eq('id', data.contactId).maybeSingle();
    if (error) throw error;
    if (!contact) throw new Error('This conversation is not linked to a prospect yet');
    const { OUTCOMES } = await import('./prospect-stage');
    const chosen = OUTCOMES[data.outcome];
    const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
    if (data.channel === 'email' && data.threadId) {
      const { error: threadError } = await db.from('email_reply_threads').update({ classification: chosen.classification, stage: EMAIL_STAGE[data.outcome], reviewed_by: context.userId, reviewed_at: new Date().toISOString() }).eq('id', data.threadId).eq('workspace_id', ws).eq('contact_id', contact.id);
      if (threadError) throw threadError;
    }
    const { data: enrolled, error: stageError } = await db.from('linkedin_enrollments').update({ outcome: chosen.outcome }).eq('workspace_id', ws).eq('contact_id', contact.id).select('id');
    if (stageError) throw stageError;
    const { data: stopped, error: stopError } = await db.from('linkedin_tasks').update({ status: 'skipped', error: `Marked ${chosen.label.toLowerCase()} in the Inbox — campaign stopped for this prospect`, done_at: new Date().toISOString() }).eq('workspace_id', ws).eq('contact_id', contact.id).in('status', ['pending', 'paused']).select('id');
    if (stopError) throw stopError;
    return { ok: true, stopped: stopped?.length ?? 0, onPipeline: (enrolled?.length ?? 0) > 0 };
  });
