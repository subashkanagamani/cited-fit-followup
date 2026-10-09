create type public.app_role as enum ('owner','admin','employee');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text, email text, created_at timestamptz not null default now()
);
grant select, update on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;
create policy "team reads profiles" on public.profiles for select to authenticated using (true);
create policy "self updates profile" on public.profiles for update to authenticated using (id = auth.uid());

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role app_role not null, unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
create policy "team reads roles" on public.user_roles for select to authenticated using (true);

create or replace function public.has_role(_user_id uuid, _role app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role) $$;

create or replace function public.is_manager(_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role in ('owner','admin')) $$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles(id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(new.email,'@',1)), new.email);
  if not exists (select 1 from public.user_roles where role = 'owner') then
    insert into public.user_roles(user_id, role) values (new.id, 'owner');
  else
    insert into public.user_roles(user_id, role) values (new.id, 'employee');
  end if;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create or replace function public.touch_updated_at() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end $$;

-- Generic team tables
create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null, website text, linkedin_url text, industry text, phone text,
  city text, country text, employees int, description text,
  owner_id uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  first_name text not null, last_name text, email text, mobile text, phone text,
  linkedin_url text, job_title text, city text, state text, country text, time_zone text,
  company_id uuid references public.companies(id) on delete set null,
  status text not null default 'active', lifecycle_stage text not null default 'lead',
  source text not null default 'manual', lead_score int not null default 0,
  email_opt_in boolean not null default true, whatsapp_opt_in boolean not null default true,
  tags text[] not null default '{}', custom_fields jsonb not null default '{}',
  owner_id uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.deals (
  id uuid primary key default gen_random_uuid(),
  name text not null, amount numeric not null default 0,
  stage text not null default 'lead', status text not null default 'open', probability int not null default 10,
  expected_close_date date, description text,
  contact_id uuid references public.contacts(id) on delete set null,
  company_id uuid references public.companies(id) on delete set null,
  owner_id uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null, description text, task_type text not null default 'follow_up',
  priority text not null default 'medium', status text not null default 'pending',
  due_at timestamptz, contact_id uuid references public.contacts(id) on delete set null,
  deal_id uuid references public.deals(id) on delete set null,
  assignee_id uuid default auth.uid(), owner_id uuid default auth.uid(),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.notes (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null, entity_id uuid not null, body text not null,
  owner_id uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.activities (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null, entity_id uuid not null, kind text not null, summary text not null,
  owner_id uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.contact_lists (
  id uuid primary key default gen_random_uuid(), name text not null, description text,
  contact_ids uuid[] not null default '{}',
  owner_id uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.segments (
  id uuid primary key default gen_random_uuid(), name text not null, description text,
  rules jsonb not null default '[]',
  owner_id uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.email_templates (
  id uuid primary key default gen_random_uuid(), name text not null, subject text not null default '', body text not null default '',
  owner_id uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.email_campaigns (
  id uuid primary key default gen_random_uuid(), name text not null, subject text not null default '', body text not null default '',
  audience_type text not null default 'all_contacts', list_id uuid references public.contact_lists(id) on delete set null,
  status text not null default 'draft', scheduled_at timestamptz, sent_at timestamptz,
  recipients int not null default 0, opens int not null default 0, clicks int not null default 0,
  owner_id uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.whatsapp_campaigns (
  id uuid primary key default gen_random_uuid(), name text not null, message text not null default '',
  audience_type text not null default 'all_contacts', list_id uuid references public.contact_lists(id) on delete set null,
  status text not null default 'draft', scheduled_at timestamptz, sent_at timestamptz,
  recipients int not null default 0, delivered int not null default 0, replies int not null default 0,
  owner_id uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.linkedin_campaigns (
  id uuid primary key default gen_random_uuid(), name text not null, message text not null default '',
  list_id uuid references public.contact_lists(id) on delete set null,
  status text not null default 'draft', requests_sent int not null default 0, connected int not null default 0, replies int not null default 0,
  owner_id uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.automations (
  id uuid primary key default gen_random_uuid(), name text not null, description text,
  trigger_type text not null default 'contact_created', conditions jsonb not null default '[]', actions jsonb not null default '[]',
  is_active boolean not null default false, run_count int not null default 0, last_run_at timestamptz,
  owner_id uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.custom_fields (
  id uuid primary key default gen_random_uuid(), entity_type text not null default 'contact',
  label text not null, field_key text not null, field_type text not null default 'TEXT', options text[] not null default '{}',
  owner_id uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

do $$ declare t text; begin
  foreach t in array array['companies','contacts','deals','tasks','notes','activities','contact_lists','segments','email_templates','email_campaigns','whatsapp_campaigns','linkedin_campaigns','automations','custom_fields'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "team read" on public.%I for select to authenticated using (true)', t);
    execute format('create policy "team insert" on public.%I for insert to authenticated with check (owner_id = auth.uid())', t);
    execute format('create policy "team update" on public.%I for update to authenticated using (true)', t);
    execute format('create policy "owner or manager delete" on public.%I for delete to authenticated using (owner_id = auth.uid() or public.is_manager(auth.uid()))', t);
    execute format('create trigger touch_%I before update on public.%I for each row execute function public.touch_updated_at()', t, t);
  end loop;
end $$;