-- LinkedIn queue that scales with the number of customers.
--
-- Before: every minute fair_linkedin_candidates read every pending task of every workspace and checked each one's
-- earlier steps, so its cost grew with total platform volume (16 Dec 2026: ~3,800 pending tasks -> 7 s -> cancelled
-- by the 8 s API timeout -> nothing sent for 8 hours).
--
-- After: each pending task carries ready_at, the moment its earlier steps allow it to run (null = an earlier step is
-- still open). Triggers keep it current whenever a task or enrollment changes. The picker walks only the distinct
-- (account, campaign, action) lanes and reads at most 20 ready tasks per lane from an index, so a run costs the same
-- whether the platform has 4,000 or 4,000,000 pending tasks. Every original check is still applied to the rows it
-- returns, so ready_at only narrows what is read; it never lets a task through that the old rules would block.

alter table public.linkedin_tasks add column if not exists ready_at timestamptz;

-- Recompute ready_at for a set of (campaign, lead) pairs: all their pending steps, in one set-based statement.
create or replace function public.linkedin_task_ready_refresh(_campaigns uuid[], _contacts uuid[])
returns void language sql security definer set search_path = public as $$
  update public.linkedin_tasks q set ready_at = r.ready
  from (
    select t.id,
      case
        -- Same conditions the picker checks per lead; a task that cannot run is never read again until one changes.
        when n.id is null or n.status in ('stopped','paused') then null
        when exists (select 1 from public.linkedin_tasks p where p.campaign_id = t.campaign_id and p.contact_id = t.contact_id and p.step_order < t.step_order and p.status not in ('done','skipped','not_taken')) then null
        when t.action = 'send_message' and n.connected_at is null then null
        when t.action = 'view_profile' and t.condition <> 'always' and (n.connected_at is not null or n.replied_at is not null) then t.due_at
        else greatest(t.due_at, coalesce((select max(p.done_at + make_interval(days => t.delay_days)) from public.linkedin_tasks p where p.campaign_id = t.campaign_id and p.contact_id = t.contact_id and p.step_order = t.step_order - 1), t.due_at))
      end as ready
    from (select distinct c, k from unnest(_campaigns, _contacts) as u(c, k) where k is not null) pair
    join public.linkedin_tasks t on t.campaign_id = pair.c and t.contact_id = pair.k and t.status = 'pending'
    left join public.linkedin_enrollments n on n.campaign_id = t.campaign_id and n.contact_id = t.contact_id
  ) r
  where q.id = r.id and q.ready_at is distinct from r.ready;
$$;
revoke all on function public.linkedin_task_ready_refresh(uuid[], uuid[]) from public, anon, authenticated;
grant execute on function public.linkedin_task_ready_refresh(uuid[], uuid[]) to service_role;

-- Statement-level triggers with transition tables: one refresh per statement, however many rows it touched
-- (a 1,000-lead launch or a bulk requeue costs one set-based update, not one per row).
create or replace function public.linkedin_tasks_ready_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
declare c uuid[]; k uuid[];
begin
  if tg_op = 'INSERT' then
    select array_agg(campaign_id), array_agg(contact_id) into c, k from (select distinct campaign_id, contact_id from ready_new where contact_id is not null) x;
  elsif tg_op = 'DELETE' then
    select array_agg(campaign_id), array_agg(contact_id) into c, k from (select distinct campaign_id, contact_id from ready_old where contact_id is not null) x;
  else
    -- Only rows whose readiness inputs changed; the refresh's own ready_at writes change none, so this never loops.
    select array_agg(campaign_id), array_agg(contact_id) into c, k from (
      select n.campaign_id, n.contact_id from ready_new n join ready_old o on o.id = n.id
        where (o.status, o.done_at, o.due_at, o.delay_days, o.step_order, o.campaign_id, o.contact_id, o.action, o.condition)
          is distinct from (n.status, n.done_at, n.due_at, n.delay_days, n.step_order, n.campaign_id, n.contact_id, n.action, n.condition)
      union
      select o.campaign_id, o.contact_id from ready_new n join ready_old o on o.id = n.id
        where (o.campaign_id, o.contact_id) is distinct from (n.campaign_id, n.contact_id)
    ) x where contact_id is not null;
  end if;
  if c is not null then perform public.linkedin_task_ready_refresh(c, k); end if;
  return null;
end $$;
revoke all on function public.linkedin_tasks_ready_trigger() from public, anon, authenticated;

drop trigger if exists zz_linkedin_tasks_ready on public.linkedin_tasks;
drop trigger if exists zz_linkedin_tasks_ready_ins on public.linkedin_tasks;
drop trigger if exists zz_linkedin_tasks_ready_upd on public.linkedin_tasks;
drop trigger if exists zz_linkedin_tasks_ready_del on public.linkedin_tasks;
create trigger zz_linkedin_tasks_ready_ins after insert on public.linkedin_tasks referencing new table as ready_new
  for each statement execute function public.linkedin_tasks_ready_trigger();
create trigger zz_linkedin_tasks_ready_upd after update on public.linkedin_tasks referencing old table as ready_old new table as ready_new
  for each statement execute function public.linkedin_tasks_ready_trigger();
create trigger zz_linkedin_tasks_ready_del after delete on public.linkedin_tasks referencing old table as ready_old
  for each statement execute function public.linkedin_tasks_ready_trigger();

create or replace function public.linkedin_enrollments_ready_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
declare c uuid[]; k uuid[];
begin
  if tg_op = 'INSERT' then
    select array_agg(campaign_id), array_agg(contact_id) into c, k from enr_new;
  elsif tg_op = 'DELETE' then
    select array_agg(campaign_id), array_agg(contact_id) into c, k from enr_old;
  else
    select array_agg(n.campaign_id), array_agg(n.contact_id) into c, k from enr_new n join enr_old o on o.id = n.id
      where (o.status, o.connected_at is null, o.replied_at is null, o.campaign_id, o.contact_id) is distinct from (n.status, n.connected_at is null, n.replied_at is null, n.campaign_id, n.contact_id);
  end if;
  if c is not null then perform public.linkedin_task_ready_refresh(c, k); end if;
  return null;
end $$;
revoke all on function public.linkedin_enrollments_ready_trigger() from public, anon, authenticated;

drop trigger if exists zz_linkedin_enrollments_ready on public.linkedin_enrollments;
drop trigger if exists zz_linkedin_enrollments_ready_ins on public.linkedin_enrollments;
drop trigger if exists zz_linkedin_enrollments_ready_upd on public.linkedin_enrollments;
drop trigger if exists zz_linkedin_enrollments_ready_del on public.linkedin_enrollments;
create trigger zz_linkedin_enrollments_ready_ins after insert on public.linkedin_enrollments referencing new table as enr_new
  for each statement execute function public.linkedin_enrollments_ready_trigger();
create trigger zz_linkedin_enrollments_ready_upd after update on public.linkedin_enrollments referencing old table as enr_old new table as enr_new
  for each statement execute function public.linkedin_enrollments_ready_trigger();
create trigger zz_linkedin_enrollments_ready_del after delete on public.linkedin_enrollments referencing old table as enr_old
  for each statement execute function public.linkedin_enrollments_ready_trigger();

-- Backfill every pending task once (same rule, via the refresh function).
select public.linkedin_task_ready_refresh(array_agg(campaign_id), array_agg(contact_id))
from (select distinct campaign_id, contact_id from public.linkedin_tasks where status = 'pending' and contact_id is not null) x;

-- Indexes the picker and the runner read through.
create index if not exists linkedin_tasks_ready_lane_idx on public.linkedin_tasks (sender_account_id, campaign_id, action, ready_at, id)
  where status = 'pending' and automated and ready_at is not null;
create index if not exists linkedin_tasks_ready_account_idx on public.linkedin_tasks (sender_account_id, ready_at)
  where status = 'pending' and automated and ready_at is not null;
create index if not exists linkedin_tasks_contact_idx on public.linkedin_tasks (contact_id);
drop index if exists public.linkedin_tasks_sender_pending_idx; -- superseded by linkedin_tasks_ready_lane_idx
create index if not exists outreach_action_events_account_time_idx on public.outreach_action_events (account_id, created_at desc) include (kind, status);
create index if not exists outreach_action_events_account_campaign_time_idx on public.outreach_action_events (account_id, campaign_id, created_at desc) include (status);
create index if not exists outreach_action_events_account_contact_time_idx on public.outreach_action_events (account_id, contact_id, created_at desc) include (kind, status);

-- Same signature and the same rules as before; only how rows are found changed.
create or replace function public.fair_linkedin_candidates(_campaign uuid default null)
returns setof public.linkedin_tasks language sql stable security definer set search_path = public as $$
with recursive acc as (
  -- Accounts due now (status, pause, holiday, spacing), least recently active first, like the runner orders them.
  -- At most 100 per run: one run acts for up to 25 accounts, and accounts that could not act are moved back by the
  -- runner, so the window rotates instead of growing with the number of customers.
  select a.id from public.unipile_accounts a
  cross join lateral (select max(e.created_at) as last_at from (select e.created_at from public.outreach_action_events e where e.account_id = a.id and e.status in ('reserved','sent','uncertain') order by e.created_at desc limit 1) e) h
  where not a.paused and a.status = 'ok' and (a.next_action_at is null or a.next_action_at <= now())
    and not (a.vacation_start is not null and current_date between a.vacation_start and coalesce(a.vacation_end, a.vacation_start))
    and (h.last_at is null or h.last_at + make_interval(mins => greatest(a.min_interval_minutes, 0)) <= now())
    and exists (select 1 from public.linkedin_tasks t where t.sender_account_id = a.id and t.status = 'pending' and t.automated and t.ready_at <= now()
                and (_campaign is null or t.campaign_id = _campaign))
  order by h.last_at nulls first, a.id
  limit 100
), lane as (
  -- Distinct (account, campaign, action) lanes with any ready-tracked task, by skipping through the index.
  select f.sender_account_id, f.campaign_id, f.action from acc cross join lateral (
    select t.sender_account_id, t.campaign_id, t.action from public.linkedin_tasks t
    where t.sender_account_id = acc.id and t.status = 'pending' and t.automated and t.ready_at is not null
    order by t.campaign_id, t.action limit 1) f
  union all
  select x.sender_account_id, x.campaign_id, x.action from lane l cross join lateral (
    select t.sender_account_id, t.campaign_id, t.action from public.linkedin_tasks t
    where t.sender_account_id = l.sender_account_id and t.status = 'pending' and t.automated and t.ready_at is not null
      and (t.campaign_id, t.action) > (l.campaign_id, l.action)
    order by t.campaign_id, t.action limit 1) x
), open_lane as (
  select l.sender_account_id, l.campaign_id, l.action, c.workspace_id
  from lane l
  join public.linkedin_campaigns c on c.id = l.campaign_id
  join public.saas_workspaces w on w.id = c.workspace_id
  cross join lateral (select now() at time zone c.timezone as local_now) clock
  where (_campaign is null or l.campaign_id = _campaign)
    and c.status = 'sent' and w.status = 'active' and not w.agency_paused and w.archived_at is null
    and (c.project_id is null or exists (select 1 from public.client_projects p where p.id = c.project_id and p.workspace_id = c.workspace_id and p.status not in ('archived','failed')))
    and (not c.requires_approval or c.approval_status = 'approved')
    and (c.scheduled_start is null or c.scheduled_start <= now())
    and extract(dow from clock.local_now)::integer = any(c.work_days) and extract(hour from clock.local_now) >= c.start_hour and extract(hour from clock.local_now) < c.end_hour
), picked as (
  select p.id, p.sender_account_id, p.campaign_id, p.action, p.due_at,
    row_number() over (partition by p.sender_account_id, p.campaign_id, p.action order by p.due_at, p.id) as lane_position
  from open_lane ol cross join lateral (
    select t.id, t.sender_account_id, t.campaign_id, t.action, t.due_at
    from public.linkedin_tasks t
    join public.linkedin_campaigns c on c.id = t.campaign_id
    join public.linkedin_enrollments n on n.campaign_id = t.campaign_id and n.contact_id = t.contact_id
    where t.sender_account_id = ol.sender_account_id and t.campaign_id = ol.campaign_id and t.action = ol.action
      and t.status = 'pending' and t.automated and t.ready_at is not null and t.ready_at <= now() and t.due_at <= now()
      and t.workspace_id = ol.workspace_id
      and n.status not in ('stopped','paused') and not (c.stop_on_reply and n.replied_at is not null)
      -- The original rules, re-checked on every returned row (ready_at only narrows what is read).
      and not exists (select 1 from public.linkedin_tasks p where p.campaign_id = t.campaign_id and p.contact_id = t.contact_id and p.step_order < t.step_order and p.status not in ('done','skipped','not_taken'))
      and (t.action = 'view_profile' and t.condition <> 'always' and (n.connected_at is not null or n.replied_at is not null)
        or not exists (select 1 from public.linkedin_tasks p where p.campaign_id = t.campaign_id and p.contact_id = t.contact_id and p.step_order = t.step_order - 1 and p.done_at + make_interval(days => t.delay_days) > now()))
      and (t.action <> 'send_message' or n.connected_at is not null)
      and (t.action not in ('send_invitation','send_invitation_plain') or not exists (select 1 from public.outreach_action_events e where e.account_id = t.sender_account_id and e.contact_id = t.contact_id and e.kind = 'view' and e.status = 'sent' and e.created_at > now() - interval '2 minutes'))
    order by t.ready_at, t.id
    limit 20) p
), ranked as (
  select p.id, p.lane_position, p.due_at,
    coalesce((select e.created_at from public.outreach_action_events e where e.account_id = p.sender_account_id and e.campaign_id = p.campaign_id and e.status in ('reserved','sent','uncertain') order by e.created_at desc limit 1), '-infinity'::timestamptz) as campaign_turn,
    case when p.action in ('send_message','send_email','send_whatsapp') then 0
      when (case when p.action = 'view_profile' then 'view' else 'invite' end) = (select e.kind from public.outreach_action_events e where e.account_id = p.sender_account_id and e.status in ('reserved','sent','uncertain') order by e.created_at desc limit 1) then 2
      else 1 end as action_priority
  from picked p
), chosen as (
  select * from ranked order by lane_position, campaign_turn, action_priority, due_at, id limit 1000
)
select t.* from chosen c join public.linkedin_tasks t on t.id = c.id
order by c.lane_position, c.campaign_turn, c.action_priority, c.due_at, t.id;
$$;
revoke all on function public.fair_linkedin_candidates(uuid) from public, anon, authenticated;
grant execute on function public.fair_linkedin_candidates(uuid) to service_role;

analyze public.linkedin_tasks;
analyze public.outreach_action_events;
