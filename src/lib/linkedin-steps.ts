import { supabase } from '@/integrations/supabase/client';
import { logActivity, type Row } from './crm-data';

export const ACTION_LABEL: Record<string, string> = {
  view_profile: 'View profile', send_invitation: 'Send connection request', send_invitation_plain: 'Send connection request (no note)',
  send_message: 'Send message', withdraw_invitation: 'Withdraw request',
};

/** Fills the prospect's first name into a step's message. */
export const fillStep = (text: string, contact?: Row) => text.replace(/\{\{\s*first_name\s*\}\}/g, contact?.first_name ?? '');

/** Marks a manual LinkedIn step done or skipped and keeps the campaign's request count true. */
export async function finishLinkedinStep(step: Row, status: 'done' | 'skipped') {
  const { error } = await supabase.from('linkedin_tasks').update({ status, done_at: new Date().toISOString() }).eq('id', step.id);
  if (error) throw error;
  if (status !== 'done') return;
  if (step.contact_id) await logActivity('contact', step.contact_id, `linkedin_${step.action}`, `LinkedIn: ${ACTION_LABEL[step.action] ?? step.action}`);
  if (step.action === 'send_invitation') {
    const { count } = await supabase.from('linkedin_tasks').select('id', { count: 'exact', head: true }).eq('campaign_id', step.campaign_id).eq('action', step.action).eq('status', 'done');
    await supabase.from('linkedin_campaigns').update({ requests_sent: count ?? 0 }).eq('id', step.campaign_id);
  }
}
