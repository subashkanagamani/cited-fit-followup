// Server-side plan capacity checks. Limits come from workspace_plan_limit (plan catalog + admin overrides),
// so what the pricing page promises is what the product enforces.
const LABEL: Record<string, [string, string]> = {
  linkedin_seats: ['LinkedIn account', 'LinkedIn accounts'], email_seats: ['mailbox', 'mailboxes'],
  sending_domains: ['sending domain', 'sending domains'], team_members: ['teammate', 'teammates'],
};

/** Throws a clear upgrade message when adding one more `kind` would pass the workspace's plan limit. */
export async function assertPlanCapacity(workspaceId: string, kind: keyof typeof LABEL, used: number) {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { data, error } = await (supabaseAdmin.rpc.bind(supabaseAdmin) as unknown as (f: string, a: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>)('workspace_plan_limit', { _ws: workspaceId, _kind: kind });
  if (error) { console.error('workspace_plan_limit failed', error.message); throw new Error('Could not check your plan limits right now. Please try again.'); }
  const limit = typeof data === 'number' ? data : null;
  if (limit === null || limit >= 1_000_000_000) return;
  if (used >= limit) {
    const [one, many] = LABEL[kind] ?? [kind, kind];
    throw new Error(`Your plan includes ${limit} ${limit === 1 ? one : many}, and you're using ${used}. Upgrade in Settings → Billing & usage, or remove one first.`);
  }
}
