/*
 * Health of scheduled jobs. Every job run goes through trackJob(), which records success/failure in job_health
 * (record_job_run RPC). Platform administrators get an in-app alert when a job fails 3 times in a row or stops
 * completing (watchdog), and a "recovered" note when it works again. Alerts repeat at most every 6 hours per job.
 * /api/public/health reads the same table for an external uptime monitor; the sidebar's sending status reads
 * sending_health().
 */
import { supabaseAdmin } from '@/integrations/supabase/client.server';

const FAILURES_BEFORE_ALERT = 3;
const REALERT_MS = 6 * 3600_000;

/** How often each job is scheduled (minutes). A job is "stale" after max(15, 3 x this) minutes without success. */
export const JOB_EVERY: Record<string, number> = {
  'linkedin-runner': 1,
  'email-sequences': 1,
  'scheduled-campaigns': 1,
  'channel-steps': 1,
  'lead-research': 1,
  'people-sync': 1,
  'connection-sync': 1,
  'chat-sync': 1,
  'linkedin-acceptances': 60,
  'workspace-reports': 1440,
};
export const staleAfterMinutes = (every: number) => Math.max(15, every * 3);

type JobRow = { name: string; consecutive_failures: number; alerted_at: string | null; last_ok_at: string | null; last_error: string | null; expected_every_minutes: number };

const message = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 1000);

/** Runs a job and records the outcome. Re-throws the job's error after recording, so callers behave as before. */
export async function trackJob<T>(name: string, run: () => Promise<T>): Promise<T> {
  const started = Date.now();
  let result: T | undefined, failure: unknown = null;
  try { result = await run(); } catch (e) { failure = e; }
  await recordRun(name, failure === null, failure === null ? null : message(failure), Date.now() - started, failure === null ? summarize(result) : null).catch(e => console.error('job_health write failed', name, message(e)));
  if (failure !== null) throw failure;
  return result as T;
}

/** Like trackJob for sub-steps whose errors the caller reports instead of throwing. */
export async function trackJobSoft<T>(name: string, run: () => Promise<T>): Promise<T | { error: string }> {
  try { return await trackJob(name, run); } catch (e) { return { error: message(e).slice(0, 300) }; }
}

function summarize(v: unknown) {
  try { const s = JSON.stringify(v ?? null); return s.length > 2000 ? { truncated: s.slice(0, 2000) } : JSON.parse(s); } catch { return null; }
}

async function recordRun(name: string, ok: boolean, error: string | null, durationMs: number, result: unknown) {
  const db = supabaseAdmin;
  const { data, error: rpcError } = await db.rpc('record_job_run', { _name: name, _ok: ok, _error: error ?? '', _duration_ms: durationMs, _result: (result ?? null) as never, _every: JOB_EVERY[name] ?? 1 });
  if (rpcError) throw rpcError;
  const row = (Array.isArray(data) ? data[0] : data) as JobRow | null;
  if (!row) return;
  const alertedRecently = row.alerted_at && Date.now() - Date.parse(row.alerted_at) < REALERT_MS;
  if (!ok && row.consecutive_failures >= FAILURES_BEFORE_ALERT && !alertedRecently) {
    await alertAdmins(`job:${name}`, `${label(name)} is failing`, `It has failed ${row.consecutive_failures} times in a row. Last error: ${error ?? 'unknown'}`);
    await db.from('job_health').update({ alerted_at: new Date().toISOString() }).eq('name', name);
  } else if (ok && row.alerted_at) {
    await alertAdmins(`job:${name}:ok`, `${label(name)} recovered`, 'It is running normally again.');
    await db.from('job_health').update({ alerted_at: null }).eq('name', name);
  }
}

/** Alerts for jobs that stopped completing at all (scheduler stopped, crash before recording, endless timeout). */
export async function checkStaleJobs() {
  const db = supabaseAdmin;
  const { data, error } = await db.from('job_health').select('name,consecutive_failures,alerted_at,last_ok_at,last_error,expected_every_minutes');
  if (error) throw error;
  const stale: string[] = [];
  for (const j of (data ?? []) as JobRow[]) {
    const limit = staleAfterMinutes(j.expected_every_minutes || JOB_EVERY[j.name] || 1) * 60_000;
    if (j.last_ok_at && Date.now() - Date.parse(j.last_ok_at) < limit) continue;
    stale.push(j.name);
    if (j.alerted_at && Date.now() - Date.parse(j.alerted_at) < REALERT_MS) continue;
    const since = j.last_ok_at ? new Date(j.last_ok_at).toUTCString() : 'it was set up';
    await alertAdmins(`stale:${j.name}`, `${label(j.name)} has stopped`, `No successful run since ${since}.${j.last_error ? ` Last error: ${j.last_error}` : ''}`);
    await db.from('job_health').update({ alerted_at: new Date().toISOString() }).eq('name', j.name);
  }
  return { stale };
}

const LABELS: Record<string, string> = {
  'linkedin-runner': 'LinkedIn sending', 'email-sequences': 'Email sequences', 'scheduled-campaigns': 'Scheduled campaigns',
  'channel-steps': 'Email/WhatsApp sequence steps', 'lead-research': 'AI lead research', 'people-sync': 'People database sync',
  'connection-sync': 'LinkedIn connection sync', 'chat-sync': 'Website chat knowledge sync', 'linkedin-acceptances': 'LinkedIn acceptance sync',
  'workspace-reports': 'Workspace reports',
};
export const label = (name: string) => LABELS[name] ?? name;

/** In-app notification to every platform administrator, in each workspace they belong to. */
async function alertAdmins(key: string, title: string, text: string) {
  const db = supabaseAdmin;
  const { data: admins } = await db.from('platform_administrators').select('user_id');
  const ids = (admins ?? []).map(a => a.user_id);
  if (!ids.length) { console.error('System alert (no platform administrators):', title, text); return; }
  const { data: memberships } = await db.from('saas_workspace_members').select('workspace_id,user_id').in('user_id', ids);
  const stamp = new Date().toISOString().slice(0, 16);
  const rows = (memberships ?? []).map(m => ({ workspace_id: m.workspace_id, target_user_id: m.user_id, kind: 'system_alert', event_key: `${key}:${m.user_id}:${stamp}`, title, message: text.slice(0, 900) }));
  if (rows.length) { const { error } = await db.from('workspace_notifications').insert(rows); if (error) console.error('System alert insert failed', error.message); }
  console.error('System alert:', title, text);
}
