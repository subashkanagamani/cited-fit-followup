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

/** Saves a WhatsApp review atomically, with the same revisioned shared Pipeline history as email review. */
export const markWhatsappOutcome = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ contactId: z.string().uuid(), address: z.string().min(1).max(40), messageId: z.string().uuid(), outcome: z.enum(['interested','not_interested','booked']), revision: z.string().datetime({ offset: true }).nullable() }).parse(v))
  .handler(async ({ data, context }) => {
    const r = await context.supabase.rpc('mark_whatsapp_outcome', { _contact: data.contactId, _address: data.address, _message: data.messageId, _outcome: data.outcome, ...(data.revision ? { _revision: data.revision } : {}) });
    if (r.error) throw new Error(r.error.message);
    return { ok: true };
  });
