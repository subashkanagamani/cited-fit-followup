import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { supabaseAdmin as db } from '@/integrations/supabase/client.server';
import type { Database } from '@/integrations/supabase/types';

const database = process.env['SUPABASE_SERVICE_ROLE_KEY'] ? describe : describe.skip;
database('verified agency invitations', () => {
  const agency = crypto.randomUUID(), workspace = crypto.randomUUID(), foreign = crypto.randomUUID();
  let ownerId = '', recipientId = '', recipientEmail = '', token = '';
  let owner: SupabaseClient<Database> | null = null, recipient: SupabaseClient<Database> | null = null;
  const check = (r: { error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); };
  async function account(label: string) {
    const email = `agency-invite-test-${label}-${crypto.randomUUID()}@example.invalid`, password = crypto.randomUUID() + crypto.randomUUID();
    const created = await db.auth.admin.createUser({ email, password, email_confirm: true }); check(created);
    const id = created.data.user?.id;
    if (!id) throw new Error('Could not create invitation fixture');
    const url = process.env['SUPABASE_URL'], key = process.env['SUPABASE_PUBLISHABLE_KEY'];
    if (!url || !key) throw new Error('Database configuration unavailable');
    const client = createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false, storageKey: `agency-test-${id}` }, global: { fetch: (input, init) => { const headers = new Headers(init?.headers); if (key.startsWith('sb_') && headers.get('Authorization') === `Bearer ${key}`) headers.delete('Authorization'); headers.set('apikey', key); return fetch(input, { ...init, headers }); } } });
    check(await client.auth.signInWithPassword({ email, password }));
    return { id, email, client };
  }
  beforeAll(async () => {
    const one = await account('owner'); ownerId = one.id; owner = one.client;
    const two = await account('recipient'); recipientId = two.id; recipientEmail = two.email; recipient = two.client;
    check(await db.from('agencies').insert({ id: agency, name: 'Invitation safety test only', created_by: ownerId }));
    check(await db.from('agency_members').insert({ agency_id: agency, user_id: ownerId, role: 'owner' }));
    check(await db.from('saas_workspaces').insert([{ id: workspace, name: 'Invited test client', agency_id: agency, status: 'active' }, { id: foreign, name: 'Not invited test client', agency_id: agency, status: 'active' }]));
    check(await db.from('saas_workspace_members').insert([{ workspace_id: workspace, user_id: ownerId, role: 'owner' }, { workspace_id: foreign, user_id: ownerId, role: 'owner' }]));
    if (!owner) throw new Error('Owner fixture unavailable');
    const invitation = await owner.rpc('create_agency_invite', { _agency: agency, _workspace: workspace, _email: recipientEmail, _role: 'member' }); check(invitation);
    if (!invitation.data) throw new Error('Invitation unavailable');
    token = invitation.data;
  }, 30000);
  it('rejects acceptance by a different verified email', async () => {
    if (!owner) throw new Error('Owner unavailable');
    const result = await owner.rpc('accept_agency_invite', { _token: token });
    expect(result.error?.message).toContain('invited email address');
  });
  it('grants the verified recipient only the explicitly invited workspace', async () => {
    if (!recipient) throw new Error('Recipient unavailable');
    const result = await recipient.rpc('accept_agency_invite', { _token: token }); check(result);
    expect(result.data).toBe(workspace);
    const memberships = await db.from('saas_workspace_members').select('workspace_id,role').eq('user_id', recipientId); check(memberships);
    expect(memberships.data).toEqual([{ workspace_id: workspace, role: 'member' }]);
    const foreignRows = await recipient.from('saas_workspaces').select('id').eq('id', foreign); check(foreignRows);
    expect(foreignRows.data).toEqual([]);
  });
  it('rejects invitation replay', async () => {
    if (!recipient) throw new Error('Recipient unavailable');
    const result = await recipient.rpc('accept_agency_invite', { _token: token });
    expect(result.error?.message).toContain('unavailable or expired');
  });
  it('rejects revoked invitations', async () => {
    if (!owner || !recipient) throw new Error('Accounts unavailable');
    const created = await owner.rpc('create_agency_invite', { _agency: agency, _workspace: workspace, _email: recipientEmail, _role: 'member' }); check(created);
    if (!created.data) throw new Error('Invitation unavailable');
    const row = await db.from('agency_invites').select('id').eq('token', created.data).single(); check(row);
    if (!row.data) throw new Error('Invitation missing');
    check(await owner.rpc('revoke_agency_invite', { _id: row.data.id }));
    expect((await recipient.rpc('accept_agency_invite', { _token: created.data })).error?.message).toContain('unavailable or expired');
  });
  it('rejects a removed inviter even when the recipient already manages the agency', async () => {
    if (!owner || !recipient) throw new Error('Accounts unavailable');
    const created = await owner.rpc('create_agency_invite', { _agency: agency, _workspace: foreign, _email: recipientEmail, _role: 'member' }); check(created);
    if (!created.data) throw new Error('Invitation unavailable');
    check(await db.from('agency_members').update({ role: 'admin' }).eq('agency_id', agency).eq('user_id', recipientId));
    check(await db.from('agency_members').delete().eq('agency_id', agency).eq('user_id', ownerId));
    expect((await recipient.rpc('accept_agency_invite', { _token: created.data })).error?.message).toContain('Inviting agency manager no longer has access');
  });
  afterAll(async () => {
    check(await db.from('agency_invites').delete().eq('agency_id', agency));
    check(await db.from('platform_audit_log').delete().in('actor_id', [ownerId, recipientId].filter(Boolean)));
    check(await db.from('user_workspace_preferences').delete().in('workspace_id', [workspace, foreign]));
    check(await db.from('saas_workspace_members').delete().in('workspace_id', [workspace, foreign]));
    check(await db.from('saas_workspaces').delete().in('id', [workspace, foreign]));
    check(await db.from('agency_members').delete().eq('agency_id', agency));
    check(await db.from('agencies').delete().eq('id', agency));
    if (ownerId) check(await db.auth.admin.deleteUser(ownerId));
    if (recipientId) check(await db.auth.admin.deleteUser(recipientId));
  }, 30000);
});