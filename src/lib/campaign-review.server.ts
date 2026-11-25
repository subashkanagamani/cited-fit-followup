export async function campaignReviewReady(channel: 'linkedin_campaigns' | 'email_sequences' | 'email_campaigns', campaign: string, workspace: string) {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { data, error } = await supabaseAdmin.rpc('campaign_review_ready', { _channel: channel, _campaign: campaign, _workspace: workspace });
  if (error) throw new Error(error.message);
  return data === true;
}