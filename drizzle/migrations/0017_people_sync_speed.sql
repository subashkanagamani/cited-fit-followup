-- People sync speed-up: fingerprint column (skip rewriting unchanged rows), per-source lease, fewer/lighter indexes.
alter table public.people_db add column if not exists row_hash text;
alter table public.people_db_sources add column if not exists lease_until timestamptz;

-- The keywords trigram index is by far the largest and slowest to maintain; keyword filters fall back to a scan.
drop index if exists public.people_db_keywords_trgm;
-- Duplicates of other indexes (each row write paid for both).
drop index if exists public.people_db_email_idx;
drop index if exists public.people_db_employees_idx;
-- Only needed for rarely used filters/clean-up; without them, marking unchanged rows as seen is a cheap in-place update.
drop index if exists public.people_db_updated_idx;

-- Smaller GIN pending lists so no single insert has to flush a large backlog (keeps each statement well under 8 s).
do $$
declare r record;
begin
  for r in select indexname from pg_indexes where schemaname = 'public' and tablename = 'people_db' and indexdef ilike '%gin_trgm_ops%' loop
    execute format('alter index public.%I set (gin_pending_list_limit = 512)', r.indexname);
  end loop;
end $$;

-- people_db_name_trgm duplicates the older people_db_full_name_trgm (both on full_name); people_db_source_run
-- (source_id, last_run) is covered by people_db_source_idx and would make every "seen again" update touch an index.
do $$
begin
  if exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'people_db_full_name_trgm') then
    execute 'drop index if exists public.people_db_name_trgm';
  end if;
  if exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'people_db_source_idx') then
    execute 'drop index if exists public.people_db_source_run';
  end if;
end $$;
