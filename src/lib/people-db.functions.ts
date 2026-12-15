// Internal people database for platform admins: sources (Google Sheets / uploads), search, and saving people as prospects.
import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import type { Database } from '@/integrations/supabase/types';
import { PEOPLE_FIELDS, alignRow, customKey, defaultCustom, guessMapping, parseSheetLink, toPerson, unionHeaders, type PeopleFilters, type PersonRecord, type StoredMapping } from './people-db';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Loose = { from: (t: string) => any };
type Ctx = { supabase: { rpc: (n: string, a?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>; from: (t: string) => any }; userId: string };
/* eslint-enable @typescript-eslint/no-explicit-any */

async function adminDb(context: unknown) {
  const c = context as Ctx;
  const { data, error } = await c.supabase.rpc('is_platform_admin');
  if (error) throw error;
  if (!data) throw new Error('Only platform administrators can use the people database.');
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  return supabaseAdmin as unknown as Loose;
}

const mappingSchema = z.record(z.enum(PEOPLE_FIELDS), z.string().max(200));
const customSchema = z.record(z.string().max(200), z.string().trim().min(1).max(60)).refine(m => Object.keys(m).length <= 200, 'Too many custom attributes');

export const listPeopleSources = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const db = await adminDb(context);
  const [{ data: sources, error }, { count }] = await Promise.all([
    db.from('people_db_sources').select('id,name,kind,sheet_id,gid,status,cursor_row,total_rows,imported_rows,last_error,last_synced_at,auto_sync,created_at,updated_at,tabs:mapping->_tabs,all_tabs:mapping->_allTabs,tab:mapping->_tab').order('created_at', { ascending: false }),
    db.from('people_db').select('id', { count: 'estimated', head: true }),
  ]);
  if (error) throw new Error(error.message);
  return { sources: (sources ?? []) as { id: string; name: string; kind: string; sheet_id: string | null; status: string; cursor_row: number; total_rows: number | null; imported_rows: number; last_error: string | null; last_synced_at: string | null; auto_sync: boolean; tabs: { gid: string; name: string }[] | null; all_tabs: boolean | null; tab: number | null }[], total: count ?? 0 };
});

/**
 * Reads every tab's header row and first rows so the admin can pick tabs and confirm the column mapping.
 * Columns from all tabs are merged by name; the tab in the link is listed first.
 */
export const previewSheet = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ url: z.string().url().max(500) }).parse(v)).handler(async ({ data, context }) => {
  await adminDb(context);
  const link = parseSheetLink(data.url);
  if (!link) throw new Error('Paste the link of a Google Sheet (docs.google.com/spreadsheets/d/…).');
  const { fetchSheetRows, listSheetTabs } = await import('./people-db.server');
  // Checks access (and gives the "share with anyone" message) before anything else.
  const first = await fetchSheetRows(link.sheetId, link.gid, 1, 4);
  const found = (await listSheetTabs(link.sheetId)) ?? [{ gid: link.gid, name: 'Linked tab' }];
  const list = found.slice(0, 60);
  const tabs = await Promise.all(list.map(async t => {
    const rows = t.gid === link.gid ? first : await fetchSheetRows(link.sheetId, t.gid, 1, 4).catch(() => [] as string[][]);
    return { gid: t.gid, name: t.name, headers: (rows[0] ?? []).map(h => h.trim()), sample: rows.slice(1, 3) };
  }));
  const withData = tabs.filter(t => t.headers.some(Boolean));
  if (!withData.length) throw new Error('The sheet is empty. The first row of each tab should hold column names.');
  const headers = unionHeaders(withData.map(t => t.headers));
  const sample = withData.flatMap(t => t.sample.map(r => alignRow(t.headers, r, headers))).slice(0, 8);
  const mapping = guessMapping(headers);
  return {
    ...link, headers, sample, mapping, custom: defaultCustom(headers, mapping),
    tabs: tabs.map(t => ({ gid: t.gid, name: t.name, columns: t.headers.filter(Boolean).length, empty: !t.headers.some(Boolean) })),
    truncated: found.length > list.length,
  };
});

export const saveSheetSource = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({
  id: z.string().uuid().optional(), name: z.string().trim().min(1).max(120), sheetId: z.string().regex(/^[a-zA-Z0-9_-]{20,}$/), gid: z.string().regex(/^\d+$/),
  headers: z.array(z.string().max(200)).max(600), mapping: mappingSchema, custom: customSchema, autoSync: z.boolean(),
  tabs: z.array(z.object({ gid: z.string().regex(/^\d+$/), name: z.string().max(200) })).min(1).max(200), allTabs: z.boolean(),
}).parse(v)).handler(async ({ data, context }) => {
  const db = await adminDb(context);
  const mapping = { ...data.mapping, _headers: data.headers, _custom: data.custom, _tabs: data.tabs, _allTabs: data.allTabs, _tab: 0, _rows: 0 };
  const row = { name: data.name, kind: 'google_sheet', sheet_id: data.sheetId, gid: data.tabs[0]!.gid, mapping, auto_sync: data.autoSync, status: 'queued', cursor_row: 0, run_id: null, last_error: null, updated_at: new Date().toISOString() };
  const res = data.id ? await db.from('people_db_sources').update(row).eq('id', data.id).select('id').single() : await db.from('people_db_sources').insert({ ...row, created_by: (context as Ctx).userId }).select('id').single();
  if (res.error) throw new Error(res.error.message);
  return { id: res.data.id as string };
});

export const syncPeopleSource = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ id: z.string().uuid() }).parse(v)).handler(async ({ data, context }) => {
  const db = await adminDb(context);
  const { error } = await db.from('people_db_sources').update({ status: 'queued', cursor_row: 0, run_id: null, last_error: null, updated_at: new Date().toISOString() }).eq('id', data.id).eq('kind', 'google_sheet');
  if (error) throw new Error(error.message);
  // Start straight away instead of waiting for the next scheduled minute.
  const { runPeopleSync } = await import('./people-db.server');
  return runPeopleSync();
});

export const deletePeopleSource = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ id: z.string().uuid() }).parse(v)).handler(async ({ data, context }) => {
  const db = await adminDb(context);
  // Remove the people in batches first so one huge cascade does not time out.
  for (let i = 0; i < 400; i++) {
    const { data: ids } = await db.from('people_db').select('id').eq('source_id', data.id).limit(1000);
    if (!ids?.length) break;
    await db.from('people_db').delete().in('id', ids.map((r: { id: string }) => r.id));
  }
  const { error } = await db.from('people_db_sources').delete().eq('id', data.id);
  if (error) throw new Error(error.message);
  return { ok: true };
});

/** Custom attribute names across all sources, for the Find people filter and detail view. */
export const listPeopleAttributes = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const db = await adminDb(context);
  const { data } = await db.from('people_db_sources').select('mapping');
  const out = new Map<string, string>();
  for (const r of (data ?? []) as { mapping: StoredMapping }[]) {
    const m = r.mapping ?? {};
    if (m._custom) for (const label of Object.values(m._custom)) out.set(customKey(label), label);
    else { const used = new Set(Object.entries(m).filter(([k]) => !k.startsWith('_')).map(([, v]) => v)); for (const h of m._headers ?? []) if (h && !used.has(h)) out.set(customKey(h), h); }
  }
  return [...out].map(([key, label]) => ({ key, label })).sort((a, b) => a.label.localeCompare(b.label));
});

/** Uploads: the browser reads the CSV/Excel file and sends it in batches of up to 1,000 rows. */
export const startPeopleUpload = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ name: z.string().trim().min(1).max(120), headers: z.array(z.string().max(200)).max(600), mapping: mappingSchema, custom: customSchema, total: z.number().int().min(0).max(5_000_000) }).parse(v)).handler(async ({ data, context }) => {
  const db = await adminDb(context);
  const runId = crypto.randomUUID();
  const { data: row, error } = await db.from('people_db_sources').insert({ name: data.name, kind: 'upload', mapping: { ...data.mapping, _headers: data.headers, _custom: data.custom }, status: 'syncing', run_id: runId, total_rows: data.total, auto_sync: false, created_by: (context as Ctx).userId }).select('id').single();
  if (error) throw new Error(error.message);
  return { id: row.id as string, runId };
});

export const uploadPeopleBatch = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ id: z.string().uuid(), runId: z.string().uuid(), rows: z.array(z.array(z.string().max(2000)).max(600)).max(1000), done: z.boolean() }).parse(v)).handler(async ({ data, context }) => {
  const db = await adminDb(context);
  const { data: src, error } = await db.from('people_db_sources').select('mapping,imported_rows,cursor_row,run_id').eq('id', data.id).single();
  if (error) throw new Error(error.message);
  if (src.run_id !== data.runId) throw new Error('This upload was replaced. Start it again.');
  const mapping = src.mapping as StoredMapping;
  const headers = mapping._headers ?? [];
  const people = data.rows.map(r => toPerson(headers, r, mapping)).filter((p): p is PersonRecord => !!p);
  const { upsertPeople } = await import('./people-db.server');
  const saved = await upsertPeople(people, data.id, data.runId);
  const patch: Record<string, unknown> = { imported_rows: src.imported_rows + saved, cursor_row: src.cursor_row + data.rows.length, updated_at: new Date().toISOString() };
  if (data.done) Object.assign(patch, { status: 'done', last_synced_at: new Date().toISOString() });
  await db.from('people_db_sources').update(patch).eq('id', data.id);
  return { saved };
});

const list = (n: number, len = 100) => z.array(z.string().max(len)).max(n).optional();
const filtersSchema = z.object({
  q: z.string().max(200).optional(), names: list(30),
  titles: list(40), titles_not: list(40), seniority: list(20, 60), seniority_not: list(20, 60), departments: list(20, 80), departments_not: list(20, 80),
  locations: list(40), locations_not: list(40), companies: list(100, 150), companies_not: list(300, 150), industries: list(30), industries_not: list(30),
  keywords: list(30), keywords_not: list(30), email_status: list(10, 60),
  employees_min: z.number().int().min(0).nullable().optional(), employees_max: z.number().int().min(0).nullable().optional(),
  email: z.enum(['has', 'missing']).optional(), phone: z.enum(['has', 'missing']).optional(), linkedin: z.enum(['has', 'missing']).optional(),
  custom: z.array(z.object({ key: z.string().regex(/^[a-z0-9_]{1,60}$/), op: z.enum(['contains', 'not_contains', 'has', 'empty']), value: z.string().max(100) })).max(10).optional(),
  sources: z.array(z.string().uuid()).max(50).optional(), updated_days: z.number().int().min(1).max(3650).nullable().optional(),
  not_connected_to: z.array(z.string().uuid()).max(50).optional(), connected_to: z.array(z.string().uuid()).max(50).optional(), not_prospect: z.boolean().optional(),
});
const SORTS = ['default', 'name', 'company', 'employees_desc', 'employees_asc', 'recent'] as const;

async function currentWorkspace(context: unknown): Promise<string> {
  const { data, error } = await (context as Ctx).supabase.rpc('current_workspace_id');
  if (error || !data) throw new Error('Choose a workspace first.');
  return String(data);
}

/** LinkedIn accounts in the current workspace must be checked before they are used in a filter. */
async function ownAccounts(db: Loose, ws: string, ids: string[] | undefined) {
  if (!ids?.length) return;
  const { data } = await db.from('unipile_accounts').select('id').eq('workspace_id', ws).in('id', ids);
  if ((data ?? []).length !== new Set(ids).size) throw new Error('That LinkedIn account is not in this workspace.');
}

export const searchPeopleDb = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ filters: filtersSchema, page: z.number().int().min(1).max(1000), pageSize: z.number().int().min(10).max(100), sort: z.enum(SORTS).optional() }).parse(v)).handler(async ({ data, context }) => {
  const db = await adminDb(context);
  const ws = await currentWorkspace(context);
  const f: PeopleFilters = data.filters;
  await ownAccounts(db, ws, [...(f.not_connected_to ?? []), ...(f.connected_to ?? [])]);
  const rpc = (db as unknown as { rpc: (n: string, a: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }> });
  const { data: res, error } = await rpc.rpc.bind(db)('search_people_db', { p_filters: f, p_workspace: ws, p_limit: data.pageSize, p_offset: (data.page - 1) * data.pageSize, p_sort: data.sort ?? 'default' });
  if (error) throw new Error(/timeout|canceling statement/i.test(error.message) ? 'That search took too long. Add a filter such as job title or location and try again.' : error.message);
  const out = (res ?? { rows: [], total: 0, capped: false }) as { rows: (Pick<Database['public']['Tables']['people_db']['Row'], 'id' | 'extra' | 'updated_at' | typeof PEOPLE_FIELDS[number]>)[]; total: number; capped: boolean };
  const people = out.rows ?? [];
  // Mark people already saved as prospects, and which connected LinkedIn accounts already know them.
  const c = context as Ctx;
  const emails = people.flatMap(p => p.email ? [p.email] : []), links = people.flatMap(p => p.linkedin_url ? [p.linkedin_url] : []);
  const saved = new Set<string>();
  const connectedBy = new Map<string, string[]>();
  if (emails.length) { const { data: hit } = await c.supabase.from('contacts').select('email').eq('workspace_id', ws).in('email', emails); for (const h of hit ?? []) if (h.email) saved.add(String(h.email).toLowerCase()); }
  if (links.length) {
    const { data: hit } = await c.supabase.from('contacts').select('linkedin_url').eq('workspace_id', ws).in('linkedin_url', links); for (const h of hit ?? []) if (h.linkedin_url) saved.add(String(h.linkedin_url).toLowerCase());
    const { data: rel } = await db.from('linkedin_connections').select('linkedin_url,account_id').eq('workspace_id', ws).in('linkedin_url', links);
    for (const r of (rel ?? []) as { linkedin_url: string; account_id: string }[]) connectedBy.set(r.linkedin_url, [...(connectedBy.get(r.linkedin_url) ?? []), r.account_id]);
  }
  return {
    rows: people.map(p => ({ ...p, saved: (!!p.email && saved.has(p.email)) || (!!p.linkedin_url && saved.has(p.linkedin_url.toLowerCase())), connected_by: p.linkedin_url ? connectedBy.get(p.linkedin_url) ?? [] : [] })),
    total: out.total ?? 0, capped: !!out.capped,
  };
});

/**
 * IDs of everyone matching the filters, in the given order, for "save all matching". Collected before anything is
 * saved, so saving (which can change filters like "hide people already in my prospects") cannot shift the pages.
 */
export const collectPeopleIds = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ filters: filtersSchema, sort: z.enum(SORTS).optional(), offset: z.number().int().min(0).max(10000), limit: z.number().int().min(1).max(1000) }).parse(v)).handler(async ({ data, context }) => {
  const db = await adminDb(context);
  const ws = await currentWorkspace(context);
  const f: PeopleFilters = data.filters;
  await ownAccounts(db, ws, [...(f.not_connected_to ?? []), ...(f.connected_to ?? [])]);
  const rpc = (db as unknown as { rpc: (n: string, a: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }> });
  const ids: string[] = [];
  for (let off = data.offset; ids.length < data.limit; off += 200) {
    const take = Math.min(200, data.limit - ids.length);
    const { data: res, error } = await rpc.rpc.bind(db)('search_people_db', { p_filters: f, p_workspace: ws, p_limit: take, p_offset: off, p_sort: data.sort ?? 'default' });
    if (error) throw new Error(error.message);
    const rows = ((res as { rows?: { id: string }[] } | null)?.rows ?? []);
    ids.push(...rows.map(r => r.id));
    if (rows.length < take) break;
  }
  return { ids };
});

/** Most common values of a field (seniority, department, industry, locations, email status) for filter suggestions. */
export const peopleFacets = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ field: z.enum(['seniority', 'department', 'industry', 'country', 'state', 'city', 'email_status']) }).parse(v)).handler(async ({ data, context }) => {
  const db = await adminDb(context);
  const rpc = (db as unknown as { rpc: (n: string, a: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }> });
  const { data: rows, error } = await rpc.rpc.bind(db)('people_db_facets', { p_field: data.field, p_limit: 40 });
  if (error) throw new Error(error.message);
  return ((rows ?? []) as { value: string; n: number }[]).map(r => ({ value: r.value, n: Number(r.n) }));
});

/** The current workspace's LinkedIn accounts with their connection-sync state. */
export const listConnectionAccounts = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const db = await adminDb(context);
  const ws = await currentWorkspace(context);
  const { data: accounts } = await db.from('unipile_accounts').select('id,name,status').eq('workspace_id', ws).order('created_at');
  const ids = ((accounts ?? []) as { id: string }[]).map(a => a.id);
  const { data: syncs } = ids.length ? await db.from('linkedin_connection_syncs').select('account_id,status,synced_count,total,last_synced_at,last_error').in('account_id', ids) : { data: [] };
  const byId = new Map(((syncs ?? []) as { account_id: string }[]).map(s => [s.account_id, s]));
  return ((accounts ?? []) as { id: string; name: string | null; status: string }[]).map(a => ({ ...a, sync: (byId.get(a.id) ?? null) as null | { status: string; synced_count: number; total: number | null; last_synced_at: string | null; last_error: string | null } }));
});

/** Starts (or restarts) syncing one account's LinkedIn connections. They re-sync daily afterwards. */
export const syncLinkedinConnections = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ accountId: z.string().uuid() }).parse(v)).handler(async ({ data, context }) => {
  const db = await adminDb(context);
  const ws = await currentWorkspace(context);
  await ownAccounts(db, ws, [data.accountId]);
  const { error } = await db.from('linkedin_connection_syncs').upsert({ account_id: data.accountId, workspace_id: ws, status: 'queued', cursor: null, run_id: null, last_error: null, updated_at: new Date().toISOString() }, { onConflict: 'account_id' });
  if (error) throw new Error(error.message);
  const { runConnectionSync } = await import('./people-db.server');
  return runConnectionSync(20000);
});

/** Copies people into the current workspace as prospects (skipping ones already there), optionally into a list. */
export const savePeopleToProspects = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ ids: z.array(z.string().uuid()).min(1).max(200), listName: z.string().trim().max(120).optional() }).parse(v)).handler(async ({ data, context }) => {
  const db = await adminDb(context);
  const c = context as Ctx;
  const { data: ws } = await c.supabase.rpc('current_workspace_id');
  if (!ws) throw new Error('Pick a workspace first.');
  const { data: people, error } = await db.from('people_db').select('*').in('id', data.ids);
  if (error) throw new Error(error.message);
  type P = PersonRecord & { id: string };
  const list = (people ?? []) as P[];
  const emails = list.flatMap(p => p.email ? [p.email] : []), links = list.flatMap(p => p.linkedin_url ? [p.linkedin_url] : []);
  const existing = new Map<string, string>();
  if (emails.length) { const { data: hit } = await c.supabase.from('contacts').select('id,email').eq('workspace_id', ws).in('email', emails); for (const h of hit ?? []) existing.set(String(h.email).toLowerCase(), h.id); }
  if (links.length) { const { data: hit } = await c.supabase.from('contacts').select('id,linkedin_url').eq('workspace_id', ws).in('linkedin_url', links); for (const h of hit ?? []) existing.set(String(h.linkedin_url).toLowerCase(), h.id); }
  // Companies: reuse by name inside the workspace, create the missing ones once.
  const names = [...new Set(list.flatMap(p => p.company_name ? [p.company_name] : []))];
  const companyId = new Map<string, string>();
  if (names.length) {
    const { data: found } = await c.supabase.from('companies').select('id,name').eq('workspace_id', ws).in('name', names);
    for (const r of found ?? []) companyId.set(String(r.name).toLowerCase(), r.id);
    const missing = names.filter(n => !companyId.has(n.toLowerCase()));
    if (missing.length) {
      const rows = missing.map(n => { const p = list.find(x => x.company_name === n)!; return { name: n, website: p.company_domain ?? null, industry: p.industry ?? null, employees: p.employees ?? null, linkedin_url: p.company_linkedin ?? null, city: p.city ?? null, country: p.country ?? null, owner_id: c.userId }; });
      const { data: made, error: e } = await c.supabase.from('companies').insert(rows).select('id,name');
      if (e) throw new Error(e.message);
      for (const r of made ?? []) companyId.set(String(r.name).toLowerCase(), r.id);
    }
  }
  const fresh = list.filter(p => !(p.email && existing.has(p.email)) && !(p.linkedin_url && existing.has(p.linkedin_url.toLowerCase())));
  let created: string[] = [];
  if (fresh.length) {
    const rows = fresh.map(p => ({
      first_name: p.first_name || p.full_name || 'Unknown', last_name: p.last_name ?? null, email: p.email ?? null, phone: p.phone ?? null, job_title: p.title ?? null,
      linkedin_url: p.linkedin_url ?? null, city: p.city ?? null, state: p.state ?? null, country: p.country ?? null, company_id: p.company_name ? companyId.get(p.company_name.toLowerCase()) ?? null : null,
      source: 'people_database', owner_id: c.userId, custom_fields: { ...(p.extra ?? {}), ...(p.seniority ? { seniority: p.seniority } : {}), ...(p.department ? { department: p.department } : {}), ...(p.email_status ? { email_status: p.email_status } : {}) },
    }));
    const { data: made, error: e } = await c.supabase.from('contacts').insert(rows).select('id');
    if (e) throw new Error(e.message);
    created = (made ?? []).map((r: { id: string }) => r.id);
  }
  // Custom attributes become contact custom fields in this workspace, so they show on each prospect.
  const keys = [...new Set(fresh.flatMap(p => Object.keys(p.extra ?? {})))];
  if (keys.length) {
    const { data: defs } = await c.supabase.from('custom_fields').select('field_key').eq('workspace_id', ws).eq('entity_type', 'contact');
    const have = new Set((defs ?? []).map((d: { field_key: string }) => d.field_key));
    const { data: srcs } = await db.from('people_db_sources').select('mapping');
    const labels = new Map<string, string>();
    for (const r of (srcs ?? []) as { mapping: StoredMapping }[]) for (const l of Object.values(r.mapping?._custom ?? {})) labels.set(customKey(l), l);
    const add = keys.filter(k => !have.has(k)).map(k => { const label = labels.get(k) ?? k.replace(/_/g, ' '); return { entity_type: 'contact', field_key: k, label, field_type: /url|link|website/i.test(label) ? 'URL' : 'TEXT', options: [], owner_id: c.userId }; });
    if (add.length) await c.supabase.from('custom_fields').insert(add);
  }
  const allIds = [...created, ...list.flatMap(p => { const id = (p.email && existing.get(p.email)) || (p.linkedin_url && existing.get(p.linkedin_url.toLowerCase())); return id ? [id] : []; })];
  if (data.listName && allIds.length) {
    const { data: found } = await c.supabase.from('contact_lists').select('id,contact_ids').eq('workspace_id', ws).eq('name', data.listName).maybeSingle();
    if (found) await c.supabase.from('contact_lists').update({ contact_ids: [...new Set([...(found.contact_ids ?? []), ...allIds])] }).eq('id', found.id);
    else await c.supabase.from('contact_lists').insert({ name: data.listName, contact_ids: allIds, owner_id: c.userId });
  }
  return { created: created.length, existing: list.length - fresh.length };
});
