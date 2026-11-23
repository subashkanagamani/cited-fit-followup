export async function reserveCost(input: { workspace: string; project?: string | null | undefined; campaign?: string | null; category: string; quantity?: number; key: string }) {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { data, error } = await supabaseAdmin.rpc('reserve_outreach_cost', { _workspace: input.workspace, _project: input.project ?? '00000000-0000-0000-0000-000000000000', _campaign: input.campaign ?? '00000000-0000-0000-0000-000000000000', _category: input.category, _quantity: input.quantity ?? 1, _key: input.key });
  if (error) throw new Error(error.message);
  return data;
}