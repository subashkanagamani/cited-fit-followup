// People database sync: reads a public Google Sheet in row ranges through the CSV export (no API key), maps the
// columns, and upserts people by LinkedIn URL / email / name+company. Runs from the people-sync scheduled job.
import { parseCsv, toPerson, type Mapping, type PersonRecord } from './people-db';

export const CHUNK = 5000;
/* eslint-disable @typescript-eslint/no-explicit-any */
type Db = { from: (t: string) => any };
/* eslint-enable @typescript-eslint/no-explicit-any */

export type Source = {
  id: string; name: string; kind: 'google_sheet' | 'upload'; sheet_id: string | null; gid: string; mapping: Mapping & { _headers?: string[] };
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

/** Processes the next chunk of one sheet source. Returns true when the whole sheet has been read. */
async function syncChunk(src: Source): Promise<boolean> {
  const d = await db();
  const headers = src.mapping._headers ?? (await fetchSheetRows(src.sheet_id!, src.gid, 1, 1))[0] ?? [];
  if (!headers.length) throw new Error('The sheet has no header row.');
  const runId = src.run_id ?? crypto.randomUUID();
  const from = src.cursor_row + 2; // row 1 is the header
  const rows = await fetchSheetRows(src.sheet_id!, src.gid, from, from + CHUNK - 1);
  const people = rows.map(r => toPerson(headers, r, src.mapping)).filter((p): p is PersonRecord => !!p);
  const saved = await upsertPeople(people, src.id, runId);
  const done = rows.length < CHUNK;
  const patch: Record<string, unknown> = { cursor_row: src.cursor_row + rows.length, imported_rows: (src.cursor_row === 0 ? 0 : src.imported_rows) + saved, run_id: runId, status: done ? 'done' : 'syncing', last_error: null, updated_at: new Date().toISOString() };
  if (done) {
    // People removed from the sheet since the last full sync are removed here too.
    await d.from('people_db').delete().eq('source_id', src.id).neq('last_run', runId);
    Object.assign(patch, { total_rows: src.cursor_row + rows.length, last_synced_at: new Date().toISOString(), cursor_row: 0, run_id: null });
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
