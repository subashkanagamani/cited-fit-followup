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
  return parseCsv(await res.text());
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

/** Upserts people in batches; duplicate keys inside one batch keep the last row. */
export async function upsertPeople(people: PersonRecord[], sourceId: string, runId: string) {
  const d = await db();
  const unique = [...new Map(people.map(p => [p.dedupe_key, p])).values()];
  const now = new Date().toISOString();
  for (let i = 0; i < unique.length; i += 500) {
    const rows = unique.slice(i, i + 500).map(p => ({ ...p, source_id: sourceId, last_run: runId, updated_at: now }));
    const { error } = await d.from('people_db').upsert(rows, { onConflict: 'dedupe_key' });
    if (error) throw new Error(error.message);
  }
  return unique.length;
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
  const headers = (multi || !m._headers ? (await fetchSheetRows(src.sheet_id!, tab.gid, 1, 1))[0] : m._headers) ?? [];
  const runId = src.run_id ?? crypto.randomUUID();
  let rows: string[][] = [];
  let saved = 0;
  if (headers.some(h => h.trim())) {
    const from = src.cursor_row + 2; // row 1 is the header
    rows = await fetchSheetRows(src.sheet_id!, tab.gid, from, from + CHUNK - 1);
    const people = rows.map(r => toPerson(headers, r, m)).filter((p): p is PersonRecord => !!p);
    saved = await upsertPeople(people, src.id, runId);
  } else if (!multi) throw new Error('The sheet has no header row.');
  const tabDone = rows.length < CHUNK;
  const done = tabDone && tabIdx >= tabs.length - 1;
  m._rows = (m._rows ?? 0) + rows.length;
  if (tabDone && !done) m._tab = tabIdx + 1;
  const patch: Record<string, unknown> = { cursor_row: tabDone ? 0 : src.cursor_row + rows.length, imported_rows: (fresh ? 0 : src.imported_rows) + saved, run_id: runId, status: done ? 'done' : 'syncing', last_error: null, mapping: m, updated_at: new Date().toISOString() };
  if (done) {
    // People removed from the sheet since the last full sync are removed here too.
    await d.from('people_db').delete().eq('source_id', src.id).neq('last_run', runId);
    m._tab = 0;
    Object.assign(patch, { total_rows: m._rows, last_synced_at: new Date().toISOString(), cursor_row: 0, run_id: null });
  }
  const { error } = await d.from('people_db_sources').update(patch).eq('id', src.id);
  if (error) throw new Error(error.message);
  Object.assign(src, patch);
  return done;
}

/** Scheduled job: queues daily re-syncs, then works through queued sheets for up to ~20 seconds. */
export async function runPeopleSync() {
  const d = await db();
  const dayAgo = new Date(Date.now() - 86400000).toISOString();
  await d.from('people_db_sources').update({ status: 'queued', cursor_row: 0, run_id: null }).eq('kind', 'google_sheet').eq('auto_sync', true).in('status', ['done']).lt('last_synced_at', dayAgo);
  const { data } = await d.from('people_db_sources').select('*').eq('kind', 'google_sheet').in('status', ['queued', 'syncing']).order('updated_at');
  const started = Date.now();
  let chunks = 0;
  for (const src of (data ?? []) as Source[]) {
    try {
      while (Date.now() - started < 20000) { chunks++; if (await syncChunk(src)) break; }
    } catch (e) {
      await d.from('people_db_sources').update({ status: 'error', last_error: (e as Error).message.slice(0, 500), updated_at: new Date().toISOString() }).eq('id', src.id);
    }
    if (Date.now() - started >= 20000) break;
  }
  return { chunks };
}
