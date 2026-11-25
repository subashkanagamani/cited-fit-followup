import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { supabaseAdmin as db } from '@/integrations/supabase/client.server';
import type { Database } from '@/integrations/supabase/types';

const database = process.env['SUPABASE_SERVICE_ROLE_KEY'] ? describe : describe.skip;
database('agency staff offboarding', () => {
  const agency = crypto.randomUUID(), clientA = crypto.randomUUID(), clientB = crypto.randomUUID();
  const ids: string[] = [];
  let owner: SupabaseClient<Database> | null = null, member: SupabaseClient<Database> | null = null;
  let ownerId = '', adminId = '', memberId = '';
  const check = (r: { error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); };
  async function account(label: string) {
    const email = `offboard-test-${label}-${crypto.randomUUID()}@example.invalid`, password = crypto.randomUUID() + crypto.randomUUID();
    const created = await db.auth.admin.createUser({ email, password, email_confirm: true }); check(created);
    const id = created.data.user?.id; if (!id) throw new Error('fixture');
    ids.push(id);
    const url = process.env['SUPABASE_URL'], key = process.env['SUPABASE_PUBLISHABLE_KEY'];
    if (!url || !key) throw new Error('config');
    const client = createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false, storageKey: `off-${id}` }, global: { fetch: (input, init) => { const h = new Headers(init?.headers); if (key.startsWith('sb_') && h.get('Authorization') === `Bearer ${key}`) h.delete('Authorization'); h.set('apikey', key); return fetch(input, { ...init, headers: h }); } } });
    check(await client.auth.signInWithPassword({ email, password }));
    return { id, client };
  }
  beforeAll(async () => {
    const o = await account('owner'), a = await account('admin'), m = await account('member');
    ownerId = o.id; owner = o.client; adminId = a.id; memberId = m.id; member = m.client;
    check(await db.from('agencies').insert({ id: agency, name: 'Offboarding test only', created_by: ownerId }));
    check(await db.from('agency_members').insert([{ agency_id: agency, user_id: ownerId, role: 'owner' }, { agency_id: agency, user_id: adminId, role: 'admin' }, { agency_id: agency, user_id: memberId, role: 'member' }]));
    check(await db.from('saas_workspaces').insert([{ id: clientA, name: 'Offboard A', agency_id: agency, status: 'active' }, { id: clientB, name: 'Offboard B', agency_id: agency, status: 'active' }]));
    check(await db.from('saas_workspace_members').insert([{ workspace_id: clientA, user_id: memberId, role: 'owner' }, { workspace_id: clientB, user_id: memberId, role: 'member' }, { workspace_id: clientA, user_id: ownerId, role: 'owner' }]));
  }, 30000);
  it('rejects offboarding by a non-manager', async () => {
    const r = await member!.rpc('offboard_agency_member', { _agency: agency, _user: adminId, _transfer_to: ownerId });
    expect(r.error?.message).toContain('manager access');
  });
  it('rejects transferring ownership to a non-manager', async () => {
    const r = await owner!.rpc('offboard_agency_member', { _agency: agency, _user: adminId, _transfer_to: memberId });
    expect(r.error?.message).toContain('owner or admin');
  });
  it('rejects removing the last owner', async () => {
    const r = await owner!.rpc('offboard_agency_member', { _agency: agency, _user: ownerId, _transfer_to: adminId });
    expect(r.error?.message).toContain('yourself');
  });
  it('removes all client access and transfers owned clients', async () => {
    const r = await owner!.rpc('offboard_agency_member', { _agency: agency, _user: memberId, _transfer_to: adminId });
    check(r); expect(r.data).toBe(1);
    const left = await db.from('saas_workspace_members').select('workspace_id').eq('user_id', memberId); check(left);
    expect(left.data).toEqual([]);
    const newOwner = await db.from('saas_workspace_members').select('role').eq('workspace_id', clientA).eq('user_id', adminId).single(); check(newOwner);
    expect(newOwner.data?.role).toBe('owner');
    const agencyRow = await db.from('agency_members').select('user_id').eq('agency_id', agency).eq('user_id', memberId); check(agencyRow);
    expect(agencyRow.data).toEqual([]);
  });
  afterAll(async () => {
    check(await db.from('platform_audit_log').delete().in('actor_id', ids));
    check(await db.from('user_workspace_preferences').delete().in('workspace_id', [clientA, clientB]));
    check(await db.from('saas_workspace_members').delete().in('workspace_id', [clientA, clientB]));
    check(await db.from('saas_workspaces').delete().in('id', [clientA, clientB]));
    check(await db.from('agency_members').delete().eq('agency_id', agency));
    check(await db.from('agencies').delete().eq('id', agency));
    for (const id of ids) check(await db.auth.admin.deleteUser(id));
  }, 30000);
});
