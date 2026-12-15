-- People database search v2: Apollo-style include/exclude filters, LinkedIn connection exclusion, facets.
-- Everything here is used only by server functions through the service role; nothing is exposed to browsers.

create extension if not exists pg_trgm;

-- 1st-degree connections of each connected LinkedIn (Unipile) account, synced from Unipile.
create table if not exists public.linkedin_connections (
  account_id uuid not null references public.unipile_accounts(id) on delete cascade,
  workspace_id uuid not null,
  linkedin_url text not null,            -- https://www.linkedin.com/in/<slug>, lower case (same form as people_db.linkedin_url)
  member_id text,
  name text,
  headline text,
  connected_at timestamptz,
  last_run uuid,
  updated_at timestamptz not null default now(),
  primary key (account_id, linkedin_url)
);
create index if not exists linkedin_connections_url_idx on public.linkedin_connections (linkedin_url);
create index if not exists linkedin_connections_ws_idx on public.linkedin_connections (workspace_id);
alter table public.linkedin_connections enable row level security;

create table if not exists public.linkedin_connection_syncs (
  account_id uuid primary key references public.unipile_accounts(id) on delete cascade,
  workspace_id uuid not null,
  status text not null default 'queued',  -- queued | syncing | done | error
  cursor text,
  run_id uuid,
  synced_count integer not null default 0,
  total integer,
  last_synced_at timestamptz,
  last_error text,
  updated_at timestamptz not null default now()
);
alter table public.linkedin_connection_syncs enable row level security;

-- Trigram indexes so "contains" filters stay fast at millions of rows.
create index if not exists people_db_title_trgm on public.people_db using gin (title gin_trgm_ops);
create index if not exists people_db_company_trgm on public.people_db using gin (company_name gin_trgm_ops);
create index if not exists people_db_domain_trgm on public.people_db using gin (company_domain gin_trgm_ops);
create index if not exists people_db_name_trgm on public.people_db using gin (full_name gin_trgm_ops);
create index if not exists people_db_industry_trgm on public.people_db using gin (industry gin_trgm_ops);
create index if not exists people_db_keywords_trgm on public.people_db using gin (keywords gin_trgm_ops);
create index if not exists people_db_city_trgm on public.people_db using gin (city gin_trgm_ops);
create index if not exists people_db_state_trgm on public.people_db using gin (state gin_trgm_ops);
create index if not exists people_db_country_trgm on public.people_db using gin (country gin_trgm_ops);
create index if not exists people_db_seniority_trgm on public.people_db using gin (seniority gin_trgm_ops);
create index if not exists people_db_department_trgm on public.people_db using gin (department gin_trgm_ops);
create index if not exists people_db_linkedin_idx on public.people_db (linkedin_url);
create index if not exists people_db_email_idx on public.people_db (email);
create index if not exists people_db_employees_idx on public.people_db (employees);
create index if not exists people_db_source_idx on public.people_db (source_id);
create index if not exists people_db_updated_idx on public.people_db (updated_at);

-- "(col1 ilike '%v1%' or col2 ilike '%v1%' or ...)" for a JSON array of values; null when the array is empty.
create or replace function public.people_db_like(cols text[], vals jsonb)
returns text language sql immutable set search_path = public as $$
  select case when count(*) = 0 then null else '(' || string_agg(format('p.%I ilike %L', c, '%' || replace(replace(replace(v, '\', '\\'), '%', '\%'), '_', '\_') || '%'), ' or ') || ')' end
  from jsonb_array_elements_text(case when jsonb_typeof(vals) = 'array' then vals else '[]'::jsonb end) v, unnest(cols) c
  where btrim(v) <> ''
$$;

-- LinkedIn slug from any profile URL, for matching people against prospects.
create or replace function public.linkedin_slug(u text)
returns text language sql immutable set search_path = public as $$
  select lower(substring(u from '/in/([^/?#]+)'))
$$;

/*
  Search the people database. p_filters keys (all optional):
    q, names[], titles[], titles_not[], seniority[], seniority_not[], departments[], departments_not[], locations[], locations_not[],
    companies[], companies_not[], industries[], industries_not[], keywords[], keywords_not[], email_status[],
    employees_min, employees_max, email ('has'|'missing'), phone ('has'|'missing'), linkedin ('has'|'missing'),
    custom[{key, op: contains|not_contains|has|empty, value}], sources[uuid], updated_days,
    not_connected_to[uuid account ids], connected_to[uuid account ids], not_prospect (bool)
  Returns {"rows": [...], "total": n, "capped": bool}. The count stops at 10,000 to stay fast.
*/
create or replace function public.search_people_db(p_filters jsonb, p_workspace uuid, p_limit integer default 25, p_offset integer default 0, p_sort text default 'default')
returns jsonb language plpgsql stable set search_path = public as $$
declare
  f jsonb := coalesce(p_filters, '{}'::jsonb);
  w text[] := array['true'];
  c text;
  item jsonb;
  key text;
  val text;
  pat text;
  where_sql text;
  order_sql text;
  v_rows jsonb;
  v_total integer;
begin
  -- include filters: any of the values matches
  w := w || people_db_like(array['full_name','title','company_name','email','company_domain'], case when coalesce(f->>'q','') <> '' then jsonb_build_array(f->>'q') else '[]'::jsonb end);
  w := w || people_db_like(array['full_name'], f->'names');
  w := w || people_db_like(array['title'], f->'titles');
  w := w || people_db_like(array['seniority'], f->'seniority');
  w := w || people_db_like(array['department'], f->'departments');
  w := w || people_db_like(array['city','state','country'], f->'locations');
  w := w || people_db_like(array['company_name','company_domain'], f->'companies');
  w := w || people_db_like(array['industry'], f->'industries');
  w := w || people_db_like(array['keywords','industry','title'], f->'keywords');
  w := w || people_db_like(array['email_status'], f->'email_status');
  -- exclude filters: none of the values matches (empty fields count as "not matching")
  foreach c in array array[
    people_db_like(array['title'], f->'titles_not'), people_db_like(array['seniority'], f->'seniority_not'),
    people_db_like(array['department'], f->'departments_not'), people_db_like(array['city','state','country'], f->'locations_not'),
    people_db_like(array['company_name','company_domain'], f->'companies_not'), people_db_like(array['industry'], f->'industries_not'),
    people_db_like(array['keywords','industry','title'], f->'keywords_not')]
  loop
    if c is not null then w := w || ('not coalesce(' || c || ', false)'); end if;
  end loop;

  if f ? 'employees_min' and jsonb_typeof(f->'employees_min') = 'number' then w := w || format('p.employees >= %s', (f->>'employees_min')::bigint); end if;
  if f ? 'employees_max' and jsonb_typeof(f->'employees_max') = 'number' then w := w || format('p.employees <= %s', (f->>'employees_max')::bigint); end if;

  foreach c in array array['email','phone','linkedin'] loop
    key := case c when 'linkedin' then 'linkedin_url' else c end;
    if f->>c = 'has' then w := w || format('p.%I is not null', key);
    elsif f->>c = 'missing' then w := w || format('p.%I is null', key); end if;
  end loop;

  for item in select * from jsonb_array_elements(case when jsonb_typeof(f->'custom') = 'array' then f->'custom' else '[]'::jsonb end) loop
    key := item->>'key';
    continue when key is null or key !~ '^[a-z0-9_]{1,60}$';
    val := coalesce(item->>'value', '');
    pat := '%' || replace(replace(replace(val, '\', '\\'), '%', '\%'), '_', '\_') || '%';
    case coalesce(item->>'op', 'contains')
      when 'contains' then w := w || case when val = '' then format('coalesce(p.extra->>%L, '''') <> ''''', key) else format('(p.extra->>%L) ilike %L', key, pat) end;
      when 'not_contains' then w := w || format('coalesce(p.extra->>%L, '''') not ilike %L', key, pat);
      when 'has' then w := w || format('coalesce(p.extra->>%L, '''') <> ''''', key);
      when 'empty' then w := w || format('coalesce(p.extra->>%L, '''') = ''''', key);
      else null;
    end case;
  end loop;

  if jsonb_typeof(f->'sources') = 'array' and jsonb_array_length(f->'sources') > 0 then
    w := w || format('p.source_id = any(%L::uuid[])', array(select jsonb_array_elements_text(f->'sources')));
  end if;
  if jsonb_typeof(f->'updated_days') = 'number' then
    w := w || format('p.updated_at >= now() - make_interval(days => %s)', (f->>'updated_days')::int);
  end if;

  -- LinkedIn relationship filters (accounts must belong to p_workspace)
  if jsonb_typeof(f->'not_connected_to') = 'array' and jsonb_array_length(f->'not_connected_to') > 0 then
    w := w || format('not exists (select 1 from linkedin_connections lc where lc.linkedin_url = p.linkedin_url and lc.workspace_id = %L and lc.account_id = any(%L::uuid[]))',
      p_workspace, array(select jsonb_array_elements_text(f->'not_connected_to')));
  end if;
  if jsonb_typeof(f->'connected_to') = 'array' and jsonb_array_length(f->'connected_to') > 0 then
    w := w || format('exists (select 1 from linkedin_connections lc where lc.linkedin_url = p.linkedin_url and lc.workspace_id = %L and lc.account_id = any(%L::uuid[]))',
      p_workspace, array(select jsonb_array_elements_text(f->'connected_to')));
  end if;
  if coalesce((f->>'not_prospect')::boolean, false) then
    w := w || format('not exists (select 1 from contacts ct where ct.workspace_id = %L and p.email is not null and lower(ct.email) = p.email)', p_workspace);
    w := w || format('not exists (select 1 from contacts ct where ct.workspace_id = %L and p.linkedin_url is not null and linkedin_slug(ct.linkedin_url) = linkedin_slug(p.linkedin_url))', p_workspace);
  end if;

  select string_agg(x, ' and ') into where_sql from unnest(w) x where x is not null;
  order_sql := case p_sort
    when 'name' then 'p.full_name asc nulls last, p.id'
    when 'company' then 'p.company_name asc nulls last, p.id'
    when 'employees_desc' then 'p.employees desc nulls last, p.id'
    when 'employees_asc' then 'p.employees asc nulls last, p.id'
    when 'recent' then 'p.updated_at desc, p.id'
    else 'p.id' end;

  execute format('select coalesce(jsonb_agg(to_jsonb(r)), ''[]''::jsonb) from (
      select p.id, p.full_name, p.first_name, p.last_name, p.title, p.seniority, p.department, p.email, p.email_status, p.phone, p.linkedin_url,
             p.company_name, p.company_domain, p.company_linkedin, p.industry, p.employees, p.city, p.state, p.country, p.keywords, p.extra, p.updated_at
      from people_db p where %s order by %s limit %s offset %s) r', where_sql, order_sql, greatest(1, least(p_limit, 200)), greatest(0, p_offset))
    into v_rows;
  execute format('select count(*) from (select 1 from people_db p where %s limit 10001) s', where_sql) into v_total;
  return jsonb_build_object('rows', v_rows, 'total', least(v_total, 10000), 'capped', v_total > 10000);
end $$;

-- Most common values of a field, for filter suggestions. Comma-separated values (e.g. "C-Suite, Engineering") are split.
create or replace function public.people_db_facets(p_field text, p_limit integer default 40)
returns table(value text, n bigint) language plpgsql stable set search_path = public as $$
begin
  if p_field not in ('seniority','department','industry','country','state','city','email_status') then
    raise exception 'Unknown field';
  end if;
  return query execute format(
    'select v, count(*) from (select btrim(unnest(string_to_array(%I, '',''))) v from people_db where %I is not null) s where v <> '''' group by v order by count(*) desc limit %s',
    p_field, p_field, greatest(1, least(p_limit, 200)));
end $$;

revoke all on function public.search_people_db(jsonb, uuid, integer, integer, text) from public, anon, authenticated;
revoke all on function public.people_db_facets(text, integer) from public, anon, authenticated;
revoke all on function public.people_db_like(text[], jsonb) from public, anon, authenticated;
grant execute on function public.search_people_db(jsonb, uuid, integer, integer, text) to service_role;
grant execute on function public.people_db_facets(text, integer) to service_role;
grant execute on function public.people_db_like(text[], jsonb) to service_role;
