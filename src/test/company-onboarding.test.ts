import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { supabaseAdmin as db } from '@/integrations/supabase/client.server';
import type { Database } from '@/integrations/supabase/types';

const enabled = Boolean(process.env['SUPABASE_SERVICE_ROLE_KEY']);
describe.skipIf(!enabled)('company-domain onboarding', () => {
  const users: string[] = [], workspaces: string[] = [];
  const domain = `onboarding-${crypto.randomUUID()}.com`;
  const password = crypto.randomUUID() + 'Aa9!';
  let owner: ReturnType<typeof createClient<Database>>, teammate: ReturnType<typeof createClient<Database>>;
  let teammateEmail = '';
  const details = (website = `https://${domain}`) => ({ company_name: 'Onboarding verification', website, offer: '', timezone: 'UTC', goal: 'Book sales meetings', ideal_customer: '', onboarding_completed: true });
  beforeAll(async () => {
    const url = process.env['SUPABASE_URL'], key = process.env['SUPABASE_PUBLISHABLE_KEY'];
    if (!url || !key) throw new Error('Test configuration missing');
    const clients = [];
    for (let i = 0; i < 2; i++) {
      const email = `onboarding-${crypto.randomUUID()}@example.com`;
      const created = await db.auth.admin.createUser({ email, password, email_confirm: true });
      if (created.error || !created.data.user) throw new Error('Could not create isolated verification account');
      users.push(created.data.user.id);
      if (i === 1) teammateEmail = email;
      const client = createClient<Database>(url, key, { auth: { persistSession: false } });
      const signIn = await client.auth.signInWithPassword({ email, password });
      if (signIn.error) throw new Error('Verification sign-in failed');
      clients.push(client);
    }
    const [first, second] = clients;
    if (!first || !second) throw new Error('Missing verification clients');
    owner = first; teammate = second;
  }, 30000);
  afterAll(async () => {
    for (const workspace_id of workspaces) {
      await db.from('saas_workspace_invites').delete().eq('workspace_id', workspace_id);
      await db.from('outreach_settings').delete().eq('workspace_id', workspace_id);
      await db.from('saas_subscriptions').delete().eq('workspace_id', workspace_id);
      await db.from('saas_workspace_members').delete().eq('workspace_id', workspace_id);
      await db.from('saas_workspaces').delete().eq('id', workspace_id);
    }
    for (const id of users) await db.auth.admin.deleteUser(id);
  }, 30000);
  it('creates no workspace at signup or when opening authenticated onboarding', async () => {
    for (const client of [owner, teammate]) {
      const result = await client.rpc('ensure_current_workspace');
      expect(result.error).toBeNull(); expect(result.data).toBeNull();
    }
    const memberships = await db.from('saas_workspace_members').select('user_id').in('user_id', users);
    expect(memberships.error).toBeNull(); expect(memberships.data).toEqual([]);
  });
  it('creates the workspace only from the submitted company domain', async () => {
    const result = await owner.rpc('save_company_onboarding', { _details: details() });
    if (result.error) throw result.error;
    const payload = result.data as { ok: boolean; workspace_id: string };
    expect(payload.ok).toBe(true); workspaces.push(payload.workspace_id);
    expect((await db.from('saas_workspaces').select('company_domain').eq('id', payload.workspace_id).single()).data?.company_domain).toBe(domain);
    expect((await owner.rpc('ensure_current_workspace')).data).toBe(payload.workspace_id);
  });
  it('normalizes www and blocks duplicate onboarding without giving team access', async () => {
    const result = await teammate.rpc('save_company_onboarding', { _details: details(`https://www.${domain}/about`) });
    expect(result.error).toBeNull(); expect(result.data).toMatchObject({ ok: false, join_required: true, domain });
    expect((await teammate.rpc('current_workspace_id')).data).toBeNull();
    expect((await teammate.from('contacts').select('id')).data).toEqual([]);
  });
  it('rejects public email-provider domains as company websites', async () => {
    const result = await teammate.rpc('save_company_onboarding', { _details: details('https://gmail.com') });
    expect(result.error?.message).toContain('not a public email provider');
    expect((await teammate.rpc('current_workspace_id')).data).toBeNull();
  });
  it('joins the existing team only through an exact-email owner invitation', async () => {
    const ws = workspaces[0], invitedBy = users[0]; if (!ws || !invitedBy) throw new Error('Missing test workspace or owner');
    const token = crypto.randomUUID().replaceAll('-', '');
    const inserted = await db.from('saas_workspace_invites').insert({ workspace_id: ws, email: teammateEmail, role: 'member', token, invited_by: invitedBy });
    if (inserted.error) throw inserted.error;
    expect((await owner.rpc('accept_workspace_invite', { _token: token })).error?.message).toContain('different email');
    const accepted = await teammate.rpc('accept_workspace_invite', { _token: token });
    expect(accepted.error).toBeNull(); expect(accepted.data).toBe(ws);
    expect((await teammate.rpc('ensure_current_workspace')).data).toBe(ws);
    expect((await db.from('saas_workspaces').select('id').eq('company_domain', domain)).data?.length).toBe(1);
  });
});