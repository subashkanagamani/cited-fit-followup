create table public.integrations (
  provider text primary key,
  config jsonb not null default '{}',
  secret_ciphertext text,
  status text not null default 'connected',
  updated_by uuid,
  updated_at timestamptz not null default now()
);
grant all on public.integrations to service_role;
alter table public.integrations enable row level security;

create table public.linkedin_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  member_sub text not null,
  name text, email text, picture text,
  token_ciphertext text not null,
  scopes text,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, member_sub)
);
grant all on public.linkedin_accounts to service_role;
alter table public.linkedin_accounts enable row level security;

create table public.oauth_states (
  state text primary key,
  user_id uuid not null,
  return_to text,
  created_at timestamptz not null default now()
);
grant all on public.oauth_states to service_role;
alter table public.oauth_states enable row level security;

create table public.campaign_recipients (
  id uuid primary key default gen_random_uuid(),
  channel text not null,
  campaign_id uuid not null,
  contact_id uuid,
  address text not null,
  status text not null default 'queued',
  provider_message_id text,
  error text,
  sent_at timestamptz,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index on public.campaign_recipients(campaign_id);
create index on public.campaign_recipients(provider_message_id);
grant select on public.campaign_recipients to authenticated;
grant all on public.campaign_recipients to service_role;
alter table public.campaign_recipients enable row level security;
create policy "team reads recipients" on public.campaign_recipients for select to authenticated using (true);

alter table public.whatsapp_campaigns add column template_name text not null default '', add column template_language text not null default 'en_US', add column failed int not null default 0;
alter table public.email_campaigns add column failed int not null default 0, add column from_name text not null default '';

create table public.linkedin_posts (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  body text not null,
  status text not null default 'draft',
  provider_post_id text,
  error text,
  published_at timestamptz,
  owner_id uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.linkedin_posts to authenticated;
grant all on public.linkedin_posts to service_role;
alter table public.linkedin_posts enable row level security;
create policy "team read" on public.linkedin_posts for select to authenticated using (true);
create policy "own insert" on public.linkedin_posts for insert to authenticated with check (owner_id = auth.uid());
create policy "own update" on public.linkedin_posts for update to authenticated using (owner_id = auth.uid());
create policy "own delete" on public.linkedin_posts for delete to authenticated using (owner_id = auth.uid() or public.is_manager(auth.uid()));

alter table public.linkedin_campaigns
  add column steps text[] not null default '{view_profile,send_invitation,send_message}',
  add column step_gap_days int not null default 2;

create table public.linkedin_tasks (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.linkedin_campaigns(id) on delete cascade,
  contact_id uuid references public.contacts(id) on delete cascade,
  step_order int not null,
  action text not null,
  message text not null default '',
  status text not null default 'pending',
  due_at timestamptz not null default now(),
  done_at timestamptz,
  owner_id uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.linkedin_tasks to authenticated;
grant all on public.linkedin_tasks to service_role;
alter table public.linkedin_tasks enable row level security;
create policy "team read" on public.linkedin_tasks for select to authenticated using (true);
create policy "team insert" on public.linkedin_tasks for insert to authenticated with check (owner_id = auth.uid());
create policy "team update" on public.linkedin_tasks for update to authenticated using (true);
create policy "manager delete" on public.linkedin_tasks for delete to authenticated using (owner_id = auth.uid() or public.is_manager(auth.uid()));
create trigger touch_linkedin_tasks before update on public.linkedin_tasks for each row execute function public.touch_updated_at();
create trigger touch_linkedin_posts before update on public.linkedin_posts for each row execute function public.touch_updated_at();