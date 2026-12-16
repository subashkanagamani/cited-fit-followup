-- Health of every scheduled job (LinkedIn runner, email sequences, people sync, reports, ...).
-- Each run records success or failure; the app turns repeated failures, or a job that stopped running, into alerts
-- for platform administrators, an honest "Sending delayed" status for workspaces, and /api/public/health for an
-- external uptime monitor.

create table if not exists public.job_health (
  name text primary key,
  expected_every_minutes integer not null default 1,
  last_started_at timestamptz,
  last_ok_at timestamptz,
  last_error text,
  last_error_at timestamptz,
  consecutive_failures integer not null default 0,
  last_duration_ms integer,
  last_result jsonb,
  alerted_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.job_health enable row level security;
revoke all on public.job_health from public, anon, authenticated;
grant all on public.job_health to service_role;
grant select on public.job_health to authenticated;
drop policy if exists "Platform administrators read job health" on public.job_health;
create policy "Platform administrators read job health" on public.job_health for select to authenticated using (public.is_platform_admin());

-- One atomic write per run. Returns the row after the update so the caller can decide whether to alert.
create or replace function public.record_job_run(_name text, _ok boolean, _error text, _duration_ms integer, _result jsonb, _every integer default 1)
returns public.job_health language sql security definer set search_path = public as $$
  insert into public.job_health as j (name, expected_every_minutes, last_started_at, last_ok_at, last_error, last_error_at, consecutive_failures, last_duration_ms, last_result, updated_at)
  values (_name, greatest(1, _every), now() - make_interval(secs => coalesce(_duration_ms, 0) / 1000.0),
          case when _ok then now() end, case when _ok then null else left(_error, 1000) end, case when _ok then null else now() end,
          case when _ok then 0 else 1 end, _duration_ms, _result, now())
  on conflict (name) do update set
    expected_every_minutes = greatest(1, _every),
    last_started_at = excluded.last_started_at,
    last_ok_at = case when _ok then now() else j.last_ok_at end,
    last_error = case when _ok then j.last_error else left(_error, 1000) end,
    last_error_at = case when _ok then j.last_error_at else now() end,
    consecutive_failures = case when _ok then 0 else j.consecutive_failures + 1 end,
    last_duration_ms = _duration_ms,
    last_result = _result,
    updated_at = now()
  returning j.*;
$$;
revoke all on function public.record_job_run(text, boolean, text, integer, jsonb, integer) from public, anon, authenticated;
grant execute on function public.record_job_run(text, boolean, text, integer, jsonb, integer) to service_role;

-- What any signed-in user may know: whether LinkedIn sending is currently running normally. No error text.
create or replace function public.sending_health()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'runner_ok', coalesce(j.consecutive_failures < 3 and j.last_ok_at > now() - interval '10 minutes', true),
    'last_ok_at', j.last_ok_at)
  from (select 1) one left join public.job_health j on j.name = 'linkedin-runner';
$$;
revoke all on function public.sending_health() from public, anon;
grant execute on function public.sending_health() to authenticated, service_role;

-- System alerts reach platform administrators through the existing notification list.
alter table public.workspace_notifications drop constraint if exists workspace_notifications_kind_check;
alter table public.workspace_notifications add constraint workspace_notifications_kind_check
  check (kind = any (array['hot_lead'::text, 'blocked_campaign'::text, 'website_chat'::text, 'system_alert'::text]));
