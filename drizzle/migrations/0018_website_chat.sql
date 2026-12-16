-- Website chat (AI chatbot for customers' websites): settings, knowledge, conversations.
-- Workspace members read and manage their own rows (RLS); the public widget only talks to server routes that use
-- the service role, so visitors never touch these tables directly.

create extension if not exists vector;

-- One chatbot per workspace.
create table if not exists public.chat_widgets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null unique,
  public_key text not null unique default replace(gen_random_uuid()::text, '-', ''),
  enabled boolean not null default false,
  bot_name text not null default 'Assistant',
  company_name text,
  greeting text not null default 'Hi there! How can I help you today?',
  suggestions text[] not null default '{}',
  color text not null default '#7c3aed',
  position text not null default 'right' check (position in ('right', 'left')),
  tone text not null default 'friendly' check (tone in ('friendly', 'professional', 'concise', 'enthusiastic')),
  instructions text not null default '',
  capture_mode text not null default 'when_interested' check (capture_mode in ('before_chat', 'when_interested', 'never')),
  lead_fields text[] not null default '{name,email,company}',
  qualify jsonb not null default '[]'::jsonb,           -- [{key, question}] asked naturally during the chat
  booking_url text,
  booking_rule text not null default 'qualified' check (booking_rule in ('qualified', 'interested', 'off')),
  handoff_enabled boolean not null default true,
  handoff_hours jsonb not null default '{"tz":"Asia/Kolkata","days":[1,2,3,4,5],"start":9,"end":18}'::jsonb,
  offline_message text not null default 'Our team is offline right now. Leave your email and we''ll get back to you.',
  allowed_domains text[] not null default '{}',
  show_branding boolean not null default true,
  monthly_ai_cap integer not null default 3000 check (monthly_ai_cap between 0 and 1000000),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Knowledge the bot answers from: a website crawl, single pages, text snippets, Q&A pairs or uploaded documents.
create table if not exists public.chat_sources (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  kind text not null check (kind in ('website', 'page', 'text', 'qa', 'file')),
  title text not null,
  url text,
  body text,                                            -- text / Q&A / file content
  status text not null default 'queued' check (status in ('queued', 'syncing', 'ready', 'error')),
  settings jsonb not null default '{}'::jsonb,          -- website: {max_pages, include, exclude, queue, done}
  pages integer not null default 0,
  chunks integer not null default 0,
  last_error text,
  last_synced_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists chat_sources_ws_idx on public.chat_sources (workspace_id);

create table if not exists public.chat_chunks (
  id bigint generated always as identity primary key,
  workspace_id uuid not null,
  source_id uuid not null references public.chat_sources(id) on delete cascade,
  url text,
  title text,
  content text not null,
  embedding vector(1536),
  fts tsvector generated always as (to_tsvector('simple', coalesce(title, '') || ' ' || content)) stored,
  created_at timestamptz not null default now()
);
create index if not exists chat_chunks_ws_idx on public.chat_chunks (workspace_id);
create index if not exists chat_chunks_source_idx on public.chat_chunks (source_id);
create index if not exists chat_chunks_fts_idx on public.chat_chunks using gin (fts);
create index if not exists chat_chunks_vec_idx on public.chat_chunks using hnsw (embedding vector_cosine_ops);

create table if not exists public.chat_conversations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  widget_id uuid not null references public.chat_widgets(id) on delete cascade,
  visitor_id text not null,
  token_hash text not null,                             -- sha256 of the visitor's secret for this conversation
  status text not null default 'bot' check (status in ('bot', 'waiting', 'human', 'closed')),
  assigned_to uuid,
  contact_id uuid references public.contacts(id) on delete set null,
  lead jsonb not null default '{}'::jsonb,              -- collected details and qualification answers
  qualified boolean,
  page_url text,
  referrer text,
  utm jsonb not null default '{}'::jsonb,
  user_agent text,
  ip_hash text,
  meeting_offered_at timestamptz,
  last_message_at timestamptz not null default now(),
  team_unread integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists chat_conversations_ws_idx on public.chat_conversations (workspace_id, last_message_at desc);
create index if not exists chat_conversations_ip_idx on public.chat_conversations (ip_hash, created_at);

create table if not exists public.chat_messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.chat_conversations(id) on delete cascade,
  workspace_id uuid not null,
  role text not null check (role in ('visitor', 'bot', 'agent', 'system')),
  content text not null,
  meta jsonb not null default '{}'::jsonb,              -- sources, booking button, lead form, author name
  author_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists chat_messages_conv_idx on public.chat_messages (conversation_id, id);
create index if not exists chat_messages_ws_month_idx on public.chat_messages (workspace_id, created_at) where role = 'bot';

-- Row level security: workspace members only. Visitors never use these tables directly.
alter table public.chat_widgets enable row level security;
alter table public.chat_sources enable row level security;
alter table public.chat_chunks enable row level security;
alter table public.chat_conversations enable row level security;
alter table public.chat_messages enable row level security;

create policy "members read chat widget" on public.chat_widgets for select to authenticated using (public.is_saas_workspace_member(workspace_id));
create policy "members manage chat widget" on public.chat_widgets for all to authenticated using (public.is_saas_workspace_member(workspace_id)) with check (public.is_saas_workspace_member(workspace_id));
create policy "members read chat sources" on public.chat_sources for select to authenticated using (public.is_saas_workspace_member(workspace_id));
create policy "members read chat conversations" on public.chat_conversations for select to authenticated using (public.is_saas_workspace_member(workspace_id));
create policy "members update chat conversations" on public.chat_conversations for update to authenticated using (public.is_saas_workspace_member(workspace_id)) with check (public.is_saas_workspace_member(workspace_id));
create policy "members read chat messages" on public.chat_messages for select to authenticated using (public.is_saas_workspace_member(workspace_id));
-- chat_sources writes, chat_chunks and message inserts go through server functions (service role) only.

-- Hybrid knowledge search: meaning (vector) + keywords (full text), merged by reciprocal rank.
create or replace function public.chat_match_chunks(p_workspace uuid, p_embedding vector(1536), p_query text, p_k integer default 6)
returns table (id bigint, url text, title text, content text, score double precision)
language sql stable set search_path = public as $$
  with v as (
    select c.id, row_number() over (order by c.embedding <=> p_embedding) as r
    from chat_chunks c where c.workspace_id = p_workspace and c.embedding is not null and p_embedding is not null
    order by c.embedding <=> p_embedding limit 20
  ), k as (
    select c.id, row_number() over (order by ts_rank(c.fts, qq.q) desc) as r
    from chat_chunks c, (
      -- any meaningful word of the question, prefix-matched ("cost" finds "costs")
      select to_tsquery('simple', string_agg(quote_literal(w) || ':*', ' | ')) as q
      from regexp_split_to_table(lower(coalesce(p_query, '')), '[^[:alnum:]]+') w
      where length(w) > 2 and w not in ('the','and','you','your','are','for','with','what','how','does','can','this','that','have','about','from','who','why','when','where','which','there','their','will','would','could','should','our','any','not','but','get')
    ) qq
    where c.workspace_id = p_workspace and qq.q is not null and c.fts @@ qq.q
    order by ts_rank(c.fts, qq.q) desc limit 20
  ), m as (
    select coalesce(v.id, k.id) as id, coalesce(1.0 / (60 + v.r), 0) + coalesce(1.0 / (60 + k.r), 0) as score
    from v full outer join k on v.id = k.id
  )
  select c.id, c.url, c.title, c.content, m.score from m join chat_chunks c on c.id = m.id
  order by m.score desc limit greatest(1, least(p_k, 12));
$$;
revoke all on function public.chat_match_chunks(uuid, vector, text, integer) from public, anon, authenticated;
grant execute on function public.chat_match_chunks(uuid, vector, text, integer) to service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- Additions to db/website-chat.sql (same migration).

-- Explicit table access: signed-in members get only what the policies above allow; visitors get nothing.
revoke all on public.chat_widgets, public.chat_sources, public.chat_chunks, public.chat_conversations, public.chat_messages from anon, authenticated;
grant select, insert, update, delete on public.chat_widgets to authenticated;
grant select on public.chat_sources to authenticated;
grant select, update on public.chat_conversations to authenticated;
grant select on public.chat_messages to authenticated;
grant all on public.chat_widgets, public.chat_sources, public.chat_chunks, public.chat_conversations, public.chat_messages to service_role;

-- Same workspace guard as the other customer tables.
create trigger aa_workspace_guard before insert or delete or update on public.chat_widgets for each row execute function public.workspace_guard();
create trigger aa_workspace_guard before insert or delete or update on public.chat_sources for each row execute function public.workspace_guard();
create trigger aa_workspace_guard before insert or delete or update on public.chat_chunks for each row execute function public.workspace_guard();
create trigger aa_workspace_guard before insert or delete or update on public.chat_conversations for each row execute function public.workspace_guard();
create trigger aa_workspace_guard before insert or delete or update on public.chat_messages for each row execute function public.workspace_guard();

-- Notifications may now be of kind 'website_chat' (contacts.source and activities.kind have no constraint).
alter table public.workspace_notifications drop constraint workspace_notifications_kind_check;
alter table public.workspace_notifications add constraint workspace_notifications_kind_check check (kind = any (array['hot_lead'::text, 'blocked_campaign'::text, 'website_chat'::text]));
