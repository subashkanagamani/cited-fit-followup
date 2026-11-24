import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { supabaseAdmin as db } from '@/integrations/supabase/client.server';

const database = process.env['SUPABASE_SERVICE_ROLE_KEY'] ? describe : describe.skip;
database('agency isolation and spending reservations', () => {
  const agency = crypto.randomUUID(), workspace = crypto.randomUUID(), other = crypto.randomUUID(), project = crypto.randomUUID();
  const actor = crypto.randomUUID(), contact = crypto.randomUUID(), foreignContact = crypto.randomUUID();
  const check = (r: { error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); };
  const noResource = '00000000-0000-0000-0000-000000000000';
  beforeAll(async () => {
    check(await db.from('agencies').insert({ id: agency, name: 'Agency safety test only', created_by: actor }));
    check(await db.from('saas_workspaces').insert([{ id: workspace, name: 'Agency safety test only', status: 'active', agency_id: agency }, { id: other, name: 'Foreign agency test only', status: 'active' }]));
    check(await db.from('client_projects').insert({ id: project, workspace_id: workspace, name: 'Agency safety project', created_by: actor }));
    check(await db.from('agency_exclusions').insert({ agency_id: agency, match_field: 'email', match_value: 'suppressed@example.invalid', created_by: actor }));
    check(await db.from('contacts').insert([{ id: contact, workspace_id: workspace, first_name: 'Suppressed', email: 'suppressed@example.invalid' }, { id: foreignContact, workspace_id: other, first_name: 'Not suppressed', email: 'suppressed@example.invalid' }]));
  });
  it('suppresses imports in the agency without touching unrelated customers', async () => {
    const local = await db.from('contacts').select('do_not_contact,email_opt_in').eq('id', contact).single(); check(local);
    const foreign = await db.from('contacts').select('do_not_contact,email_opt_in').eq('id', foreignContact).single(); check(foreign);
    expect(local.data?.do_not_contact).toBe(true);
    expect(local.data?.email_opt_in).toBe(false);
    expect(foreign.data?.do_not_contact).toBe(false);
    expect((await db.rpc('outreach_contact_allowed', { _contact: contact })).data).toBe(false);
    expect((await db.rpc('outreach_contact_allowed', { _contact: foreignContact })).data).toBe(true);
  });
  it('rejects a project knowledge link from another workspace', async () => {
    const invalid = await db.from('project_knowledge').insert({ workspace_id: other, project_id: project, kind: 'fact', title: 'Must fail', body: 'Foreign link', created_by: actor });
    expect(invalid.error?.code).toBe('23503');
  });
  it('reserves only two 1-cent operations against a 2-cent daily cap concurrently', async () => {
    check(await db.from('outreach_cost_rates').insert({ workspace_id: workspace, category: 'ai_draft', unit_micros: 10000 }));
    check(await db.from('outreach_cost_limits').insert({ workspace_id: workspace, scope: 'workspace', resource_id: workspace, daily_micros: 20000 }));
    const results = await Promise.all(Array.from({ length: 4 }, (_, n) => db.rpc('reserve_outreach_cost', { _workspace: workspace, _project: project, _campaign: noResource, _category: 'ai_draft', _quantity: 1, _key: `agency-test:${n}` })));
    expect(results.filter(r => !r.error && r.data).length).toBe(2);
    expect(results.filter(r => r.error?.message.includes('Spending cap reached')).length).toBe(2);
    const events = await db.from('outreach_cost_events').select('estimated_micros').eq('workspace_id', workspace); check(events);
    expect(events.data?.reduce((sum, row) => sum + row.estimated_micros, 0)).toBe(20000);
  });
  it('fails closed on a missing rate when spending caps are configured', async () => {
    const result = await db.rpc('reserve_outreach_cost', { _workspace: workspace, _project: project, _campaign: noResource, _category: 'email', _quantity: 1, _key: 'missing-rate' });
    expect(result.error?.message).toContain('Configure a cost estimate');
  });
  it('rejects project spending against a foreign workspace', async () => {
    const result = await db.rpc('reserve_outreach_cost', { _workspace: other, _project: project, _campaign: noResource, _category: 'ai_draft', _quantity: 1, _key: 'foreign-project' });
    expect(result.error?.message).toContain('Project unavailable');
  });
  it('blocks paid operations when agency outreach is paused', async () => {
    check(await db.from('saas_workspaces').update({ agency_paused: true }).eq('id', workspace));
    const result = await db.rpc('reserve_outreach_cost', { _workspace: workspace, _project: project, _campaign: noResource, _category: 'ai_draft', _quantity: 1, _key: 'paused-workspace' });
    expect(result.error?.message).toContain('Workspace sending paused');
  });
  afterAll(async () => {
    for (const table of ['outreach_cost_events', 'outreach_cost_limits', 'outreach_cost_rates', 'project_knowledge', 'client_projects', 'contacts', 'activities'] as const) {
      check(await db.from(table).delete().in('workspace_id', [workspace, other]));
    }
    check(await db.from('agency_exclusions').delete().eq('agency_id', agency));
    check(await db.from('saas_workspaces').delete().in('id', [workspace, other]));
    check(await db.from('agencies').delete().eq('id', agency));
  });
});