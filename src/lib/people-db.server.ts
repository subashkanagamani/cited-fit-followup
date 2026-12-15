// People database sync: reads a public Google Sheet in row ranges through the CSV export (no API key), maps the
// columns, and upserts people by LinkedIn URL / email / name+company. Runs from the people-sync scheduled job.
import { parseCsv, toPerson, type PersonRecord, type SheetTab, type StoredMapping } from './people-db';

export const CHUNK = 5000;
/* eslint-disable @typescript-eslint/no-explicit-any */
type Db = { from: (t: string) => any };
/* eslint-enable @typescript-eslint/no-explicit-any */

export type Source = {
  id: string; name: string; kind: 'google_sheet' | 'upload'; sheet_id: string | null; gid: string; mapping: StoredMapping;
  status: string; cursor_row: number; run_id: string | null; total_rows: number | null; imported_rows: number; last_synced_at: string | null; auto_sync: boolean;
};

async function db(): Promise<Db> {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  return supabaseAdmin as unknown as Db;
}

/** Fetches sheet rows [from, to] (1-based, inclusive) as CSV cells. The sheet must be shared as "anyone with the link can view". */
export async function fetchSheetRows(sheetId: string, gid: string, from: number, to: number): Promise<string[][]> {
  const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}/export?format=csv&gid=${encodeURIComponent(gid)}&range=A${from}:ZZ${to}`;
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(25000) });
  const type = res.headers.get('content-type') ?? '';
  if (res.status === 404) throw new Error('Sheet not found. Check the link.');
  if (!res.ok || /text\/html/.test(type)) throw new Error("Couldn't read the sheet. In Google Sheets, click Share → General access → \"Anyone with the link\" (Viewer), then try again.");
  return parseCsv(await res.text(), true); // blank rows kept so 5,000-row steps stay aligned with the sheet
}

const unescapeJs = (s: string) => s.replace(/\\x([0-9a-f]{2})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16))).replace(/\\u([0-9a-f]{4})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16))).replace(/\\(.)/g, '$1');

/** Lists the tabs of a public sheet (name + gid) from its read-only HTML view. Returns null if the list can't be read. */
export async function listSheetTabs(sheetId: string): Promise<SheetTab[] | null> {
  try {
    const res = await fetch(`https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}/htmlview`, { redirect: 'follow', signal: AbortSignal.timeout(20000) });
    if (!res.ok) return null;
    const html = await res.text();
    const tabs: SheetTab[] = [];
    for (const m of html.matchAll(/items\.push\(\{name:\s*"((?:[^"\\]|\\.)*)"[^}]*?gid:\s*"(\d+)"/g)) {
      if (!tabs.some(t => t.gid === m[2])) tabs.push({ name: unescapeJs(m[1]!).slice(0, 200), gid: m[2]! });
    }
    return tabs.length ? tabs : null;
  } catch { return null; }
}

const isTimeout = (m: string) => /statement timeout|canceling statement|timed out|timeout/i.test(m);

/** Short content fingerprint of a person, so unchanged rows are not rewritten (and their search indexes not touched). */
async function rowHash(p: PersonRecord): Promise<string> {
  const { dedupe_key: _k, ...rest } = p;
  const keys = Object.keys(rest).sort();
  const text = JSON.stringify(keys.map(k => [k, (rest as Record<string, unknown>)[k] ?? null]));
  const buf = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf).slice(0, 12), b => b.toString(16).padStart(2, '0')).join('');
}

/** Writes one batch; if the database is slow (8 s limit per statement), the batch is split and retried in halves. */
async function writeBatch(d: Db, rows: Record<string, unknown>[]): Promise<void> {
  const { error } = await d.from('people_db').upsert(rows, { onConflict: 'dedupe_key' });
  if (!error) return;
  if (isTimeout(error.message) && rows.length > 10) {
    const mid = Math.ceil(rows.length / 2);
    await writeBatch(d, rows.slice(0, mid));
    await writeBatch(d, rows.slice(mid));
    return;
  }
  throw new Error(error.message);
}

/**
 * Upserts people in batches of 100; duplicate keys inside one call keep the last row. People whose data and source are
 * unchanged only get their run marker updated, which is cheap, so daily re-syncs of big sheets stay fast.
 */
export async function upsertPeople(people: PersonRecord[], sourceId: string, runId: string) {
  const d = await db();
  const unique = [...new Map(people.map(p => [p.dedupe_key, p])).values()];
  const now = new Date().toISOString();
  for (let i = 0; i < unique.length; i += 100) {
    const batch = unique.slice(i, i + 100);
    const hashes = await Promise.all(batch.map(rowHash));
    const { data: existing, error: readErr } = await d.from('people_db').select('id,dedupe_key,row_hash,source_id').in('dedupe_key', batch.map(p => p.dedupe_key));
    if (readErr) throw new Error(readErr.message);
    const have = new Map(((existing ?? []) as { id: string; dedupe_key: string; row_hash: string | null; source_id: string | null }[]).map(r => [r.dedupe_key, r]));
    const same: string[] = [];
    const write: Record<string, unknown>[] = [];
    batch.forEach((p, j) => {
      const old = have.get(p.dedupe_key);
      if (old && old.row_hash === hashes[j] && old.source_id === sourceId) same.push(old.id);
      else write.push({ ...p, row_hash: hashes[j], source_id: sourceId, last_run: runId, updated_at: now });
    });
    if (same.length) { const { error } = await d.from('people_db').update({ last_run: runId }).in('id', same); if (error) throw new Error(error.message); }
    if (write.length) await writeBatch(d, write);
  }
  return unique.length;
}

/** Removes a source's people not seen in the latest full pass, in small batches. */
async function removeStale(d: Db, sourceId: string, runId: string) {
  for (let i = 0; i < 1000; i++) {
    const { data: ids, error } = await d.from('people_db').select('id').eq('source_id', sourceId).neq('last_run', runId).limit(500);
    if (error) throw new Error(error.message);
    if (!ids?.length) return;
    const { error: delErr } = await d.from('people_db').delete().in('id', (ids as { id: string }[]).map(r => r.id));
    if (delErr) throw new Error(delErr.message);
  }
}

/**
 * Processes the next chunk of one sheet source. Sources can cover several tabs; they are read one after another and
 * people missing from every tab are removed only once the last tab is done. Returns true when the whole source is read.
 */
async function syncChunk(src: Source): Promise<boolean> {
  const d = await db();
  const m: StoredMapping = { ...src.mapping };
  const fresh = !src.run_id;
  if (fresh) {
    m._tab = 0; m._rows = 0;
    if (m._allTabs) { const tabs = await listSheetTabs(src.sheet_id!); if (tabs) m._tabs = tabs; }
  }
  const tabs: SheetTab[] = m._tabs?.length ? m._tabs : [{ gid: src.gid, name: '' }];
  const tabIdx = Math.min(m._tab ?? 0, tabs.length - 1);
  const tab = tabs[tabIdx]!;
  const multi = tabs.length > 1 || !!m._allTabs;
  // Each tab has its own header row; columns are matched by name, so tabs can order their columns differently.
  // At the start of a tab, the header row and the first rows come in one request.
  const first = src.cursor_row === 0 && (multi || !m._headers) ? await fetchSheetRows(src.sheet_id!, tab.gid, 1, CHUNK + 1) : null;
  const headers = (first ? first[0] : multi || !m._headers ? (await fetchSheetRows(src.sheet_id!, tab.gid, 1, 1))[0] : m._headers) ?? [];
  const runId = src.run_id ?? crypto.randomUUID();
  let rows: string[][] = [];
  let saved = 0;
  if (headers.some(h => h.trim())) {
    const from = src.cursor_row + 2; // row 1 is the header
    rows = first ? first.slice(1) : await fetchSheetRows(src.sheet_id!, tab.gid, from, from + CHUNK - 1);
    const people = rows.map(r => toPerson(headers, r, m)).filter((p): p is PersonRecord => !!p);
    saved = await upsertPeople(people, src.id, runId);
  } else if (!multi) throw new Error('The sheet has no header row.');
  const tabDone = rows.length < CHUNK;
  const done = tabDone && tabIdx >= tabs.length - 1;
  m._rows = (m._rows ?? 0) + rows.length;
  if (tabDone && !done) m._tab = tabIdx + 1;
  delete m._fails;
  const patch: Record<string, unknown> = { cursor_row: tabDone ? 0 : src.cursor_row + rows.length, imported_rows: (fresh ? 0 : src.imported_rows) + saved, run_id: runId, status: done ? 'done' : 'syncing', last_error: null, mapping: m, updated_at: new Date().toISOString() };
  if (done) {
    // People removed from the sheet since the last full sync are removed here too.
    await removeStale(d, src.id, runId);
    m._tab = 0; delete m._fails;
    Object.assign(patch, { total_rows: m._rows, last_synced_at: new Date().toISOString(), cursor_row: 0, run_id: null });
  }
  const { error } = await d.from('people_db_sources').update(patch).eq('id', src.id);
  if (error) throw new Error(error.message);
  Object.assign(src, patch);
  return done;
}

/**
 * Scheduled job: queues daily re-syncs, then works through queued sheets for up to ~20 seconds. Each source is leased
 * while it runs, so the minute job and "Sync now" never import the same sheet at once. A slow database or Google
 * response is retried on the next run; only five failures in a row mark the source as failed.
 */
export async function runPeopleSync() {
  const d = await db();
  const dayAgo = new Date(Date.now() - 86400000).toISOString();
  await d.from('people_db_sources').update({ status: 'queued', cursor_row: 0, run_id: null }).eq('kind', 'google_sheet').eq('auto_sync', true).in('status', ['done']).lt('last_synced_at', dayAgo);
  const { data } = await d.from('people_db_sources').select('*').eq('kind', 'google_sheet').in('status', ['queued', 'syncing']).order('updated_at');
  const started = Date.now();
  let chunks = 0;
  for (const src of (data ?? []) as (Source & { lease_until?: string | null })[]) {
    if (Date.now() - started >= 20000) break;
    const nowIso = new Date().toISOString();
    const { data: claimed } = await d.from('people_db_sources').update({ lease_until: new Date(Date.now() + 90000).toISOString() })
      .eq('id', src.id).or(`lease_until.is.null,lease_until.lt.${nowIso}`).select('id');
    if (!claimed?.length) continue;
    try {
      while (Date.now() - started < 20000) { chunks++; if (await syncChunk(src)) break; }
    } catch (e) {
      const msg = (e as Error).message;
      const fails = ((src.mapping as StoredMapping & { _fails?: number })._fails ?? 0) + 1;
      const transient = fails < 5 && (isTimeout(msg) || /fetch failed|network|ECONNRESET|5\d\d|Couldn't read the sheet/i.test(msg));
      await d.from('people_db_sources').update(transient
        ? { mapping: { ...src.mapping, _fails: fails }, last_error: `Retrying (attempt ${fails + 1} of 5): ${msg.slice(0, 300)}`, updated_at: new Date().toISOString() }
        : { status: 'error', last_error: msg.slice(0, 500), updated_at: new Date().toISOString() }).eq('id', src.id);
    } finally {
      await d.from('people_db_sources').update({ lease_until: null }).eq('id', src.id);
    }
  }
  return { chunks };
}

/*
 * LinkedIn connection sync: pages through each opted-in account's 1st-degree connections in Unipile and stores
 * their profile URLs, so Find people can leave out (or keep only) people an account is already connected to.
 * Accounts are synced only after an admin asks once; afterwards they re-sync daily. Connections no longer present
 * after a full pass are removed.
 */
const RELATIONS_PAGE = 1000;
type ConnSync = { account_id: string; workspace_id: string; status: string; cursor: string | null; run_id: string | null; synced_count: number };

const connUrl = (rel: Record<string, unknown>) => {
  const slug = String(rel['public_identifier'] ?? '').trim();
  if (slug) { try { return `https://www.linkedin.com/in/${decodeURIComponent(slug).toLowerCase()}`; } catch { return `https://www.linkedin.com/in/${slug.toLowerCase()}`; } }
  const m = /linkedin\.com\/in\/([^/?#\s]+)/i.exec(String(rel['public_profile_url'] ?? ''));
  return m ? `https://www.linkedin.com/in/${decodeURIComponent(m[1]!).toLowerCase()}` : null;
};

async function syncConnectionPage(s: ConnSync, call: (p: string) => Promise<Record<string, unknown>>): Promise<boolean> {
  const d = await db();
  const { data: acc } = await d.from('unipile_accounts').select('unipile_account_id,status').eq('id', s.account_id).maybeSingle();
  if (!acc) throw new Error('LinkedIn account was removed.');
  const runId = s.run_id ?? crypto.randomUUID();
  const fresh = !s.run_id;
  const qs = `account_id=${encodeURIComponent(acc.unipile_account_id)}&limit=${RELATIONS_PAGE}${s.cursor ? `&cursor=${encodeURIComponent(s.cursor)}` : ''}`;
  const r = await call(`/users/relations?${qs}`);
  const items = (r['items'] ?? []) as Record<string, unknown>[];
  const now = new Date().toISOString();
  const rows = [...new Map(items.flatMap(rel => {
    const url = connUrl(rel);
    if (!url) return [];
    const created = Number(rel['created_at']);
    return [[url, {
      account_id: s.account_id, workspace_id: s.workspace_id, linkedin_url: url.slice(0, 400), member_id: rel['member_id'] ? String(rel['member_id']) : null,
      name: [rel['first_name'], rel['last_name']].filter(Boolean).join(' ').slice(0, 200) || null, headline: rel['headline'] ? String(rel['headline']).slice(0, 300) : null,
      connected_at: Number.isFinite(created) && created > 0 ? new Date(created).toISOString() : null, last_run: runId, updated_at: now,
    }]];
  })).values()];
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await d.from('linkedin_connections').upsert(rows.slice(i, i + 500), { onConflict: 'account_id,linkedin_url' });
    if (error) throw new Error(error.message);
  }
  const next = typeof r['cursor'] === 'string' && r['cursor'] && items.length ? (r['cursor'] as string) : null;
  const count = (fresh ? 0 : s.synced_count) + rows.length;
  const patch: Record<string, unknown> = { cursor: next, run_id: runId, synced_count: count, status: next ? 'syncing' : 'done', last_error: null, updated_at: now };
  if (!next) {
    await d.from('linkedin_connections').delete().eq('account_id', s.account_id).neq('last_run', runId);
    Object.assign(patch, { run_id: null, total: count, last_synced_at: now });
  }
  const { error } = await d.from('linkedin_connection_syncs').update(patch).eq('account_id', s.account_id);
  if (error) throw new Error(error.message);
  Object.assign(s, patch);
  return !next;
}

/** Scheduled (with the people sync): re-queues daily and works through queued connection syncs for up to `budgetMs`. */
export async function runConnectionSync(budgetMs = 15000) {
  const d = await db();
  const dayAgo = new Date(Date.now() - 86400000).toISOString();
  await d.from('linkedin_connection_syncs').update({ status: 'queued', cursor: null, run_id: null }).eq('status', 'done').lt('last_synced_at', dayAgo);
  const { data } = await d.from('linkedin_connection_syncs').select('account_id,workspace_id,status,cursor,run_id,synced_count').in('status', ['queued', 'syncing']).order('updated_at');
  if (!data?.length) return { pages: 0 };
  const { loadUnipile } = await import('./unipile.server');
  const up = await loadUnipile();
  if (!up) return { pages: 0 };
  const started = Date.now();
  let pages = 0;
  for (const s of data as ConnSync[]) {
    try {
      while (Date.now() - started < budgetMs) { pages++; if (await syncConnectionPage(s, p => up.call(p))) break; }
    } catch (e) {
      await d.from('linkedin_connection_syncs').update({ status: 'error', last_error: (e as Error).message.slice(0, 500), cursor: null, run_id: null, updated_at: new Date().toISOString() }).eq('account_id', s.account_id);
    }
    if (Date.now() - started >= budgetMs) break;
  }
  return { pages };
}
