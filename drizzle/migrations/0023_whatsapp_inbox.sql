-- WhatsApp shared inbox (Gallabox-style): conversations with status, assignee, 24-hour window and AI/human mode;
-- internal notes; saved quick replies; richer messages (type, media, failure reason, author); fast contact lookup.

-- Messages: what kind, attached media, why it failed, which teammate sent it.
alter table public.whatsapp_messages add column if not exists kind text not null default 'text';
alter table public.whatsapp_messages add column if not exists media jsonb;
alter table public.whatsapp_messages add column if not exists error text;
alter table public.whatsapp_messages add column if not exists author_id uuid;
create index if not exists whatsapp_messages_ws_address_time_idx on public.whatsapp_messages (workspace_id, address, created_at desc);
create index if not exists whatsapp_messages_ws_failed_idx on public.whatsapp_messages (workspace_id, created_at desc) where status = 'failed';

-- One row per person per workspace.
create table if not exists public.whatsapp_conversations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.saas_workspaces(id) on delete cascade,
  address text not null,
  phone_number_id text,
  contact_id uuid references public.contacts(id) on delete set null,
  status text not null default 'open' check (status in ('open','resolved')),
  assigned_to uuid,
  mode text not null default 'ai' check (mode in ('ai','human')),
  last_inbound_at timestamptz,
  last_message_at timestamptz not null default now(),
  last_preview text,
  unread integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, address)
);
create index if not exists whatsapp_conversations_ws_time_idx on public.whatsapp_conversations (workspace_id, last_message_at desc);
alter table public.whatsapp_conversations enable row level security;
drop policy if exists "members read whatsapp conversations" on public.whatsapp_conversations;
create policy "members read whatsapp conversations" on public.whatsapp_conversations for select to authenticated using (public.is_saas_workspace_member(workspace_id));
drop policy if exists "members update whatsapp conversations" on public.whatsapp_conversations;
create policy "members update whatsapp conversations" on public.whatsapp_conversations for update to authenticated using (public.is_saas_workspace_member(workspace_id)) with check (public.is_saas_workspace_member(workspace_id));
revoke all on public.whatsapp_conversations from anon;
grant select, update (status, assigned_to, mode, unread, updated_at) on public.whatsapp_conversations to authenticated;
grant all on public.whatsapp_conversations to service_role;

-- Keep the conversation row current from the message log (any writer: webhook, broadcasts, replies, auto-replies).
create or replace function public.whatsapp_conversation_touch()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'note' then return null; end if;
  insert into public.whatsapp_conversations as c (workspace_id, address, phone_number_id, contact_id, last_inbound_at, last_message_at, last_preview, unread, status, mode)
  values (new.workspace_id, new.address, new.phone_number_id, new.contact_id,
          case when new.direction = 'inbound' then new.created_at end, new.created_at, left(new.body, 200),
          case when new.direction = 'inbound' then 1 else 0 end, 'open', 'ai')
  on conflict (workspace_id, address) do update set
    phone_number_id = coalesce(excluded.phone_number_id, c.phone_number_id),
    contact_id = coalesce(c.contact_id, excluded.contact_id),
    last_inbound_at = case when new.direction = 'inbound' then greatest(coalesce(c.last_inbound_at, new.created_at), new.created_at) else c.last_inbound_at end,
    last_message_at = greatest(c.last_message_at, new.created_at),
    last_preview = case when new.created_at >= c.last_message_at then left(new.body, 200) else c.last_preview end,
    unread = case when new.direction = 'inbound' then c.unread + 1 else c.unread end,
    -- A new message from the person reopens a resolved chat.
    status = case when new.direction = 'inbound' then 'open' else c.status end,
    updated_at = now();
  return null;
end $$;
revoke all on function public.whatsapp_conversation_touch() from public, anon, authenticated;
drop trigger if exists zz_whatsapp_conversation_touch on public.whatsapp_messages;
create trigger zz_whatsapp_conversation_touch after insert on public.whatsapp_messages for each row execute function public.whatsapp_conversation_touch();

-- Backfill conversations from existing messages.
insert into public.whatsapp_conversations (workspace_id, address, phone_number_id, contact_id, last_inbound_at, last_message_at, last_preview, unread, status)
select m.workspace_id, m.address,
  (array_agg(m.phone_number_id order by m.created_at desc))[1],
  (array_agg(m.contact_id order by m.created_at desc) filter (where m.contact_id is not null))[1],
  max(m.created_at) filter (where m.direction = 'inbound'),
  max(m.created_at),
  left((array_agg(m.body order by m.created_at desc))[1], 200),
  0, 'open'
from public.whatsapp_messages m
group by m.workspace_id, m.address
on conflict (workspace_id, address) do nothing;

-- Internal notes on a conversation (never sent to the person).
create table if not exists public.whatsapp_notes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.saas_workspaces(id) on delete cascade,
  address text not null,
  author_id uuid not null default auth.uid(),
  body text not null check (length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index if not exists whatsapp_notes_ws_address_idx on public.whatsapp_notes (workspace_id, address, created_at);
alter table public.whatsapp_notes enable row level security;
drop policy if exists "members read whatsapp notes" on public.whatsapp_notes;
create policy "members read whatsapp notes" on public.whatsapp_notes for select to authenticated using (public.is_saas_workspace_member(workspace_id));
drop policy if exists "members add own whatsapp notes" on public.whatsapp_notes;
create policy "members add own whatsapp notes" on public.whatsapp_notes for insert to authenticated with check (public.is_saas_workspace_member(workspace_id) and author_id = auth.uid());
drop policy if exists "authors delete own whatsapp notes" on public.whatsapp_notes;
create policy "authors delete own whatsapp notes" on public.whatsapp_notes for delete to authenticated using (public.is_saas_workspace_member(workspace_id) and author_id = auth.uid());
revoke all on public.whatsapp_notes from anon;
grant select, insert, delete on public.whatsapp_notes to authenticated;
grant all on public.whatsapp_notes to service_role;

-- Saved replies the team inserts from the composer ("/" shortcut).
create table if not exists public.whatsapp_quick_replies (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.saas_workspaces(id) on delete cascade,
  shortcut text not null check (length(shortcut) between 1 and 40),
  body text not null check (length(body) between 1 and 4000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (workspace_id, shortcut)
);
alter table public.whatsapp_quick_replies enable row level security;
drop policy if exists "members manage whatsapp quick replies" on public.whatsapp_quick_replies;
create policy "members manage whatsapp quick replies" on public.whatsapp_quick_replies for all to authenticated using (public.is_saas_workspace_member(workspace_id)) with check (public.is_saas_workspace_member(workspace_id));
revoke all on public.whatsapp_quick_replies from anon;
grant select, insert, update, delete on public.whatsapp_quick_replies to authenticated;
grant all on public.whatsapp_quick_replies to service_role;

-- Find the contact for a WhatsApp number without reading every contact: exact digits, else the same last 10 digits
-- (numbers saved without the country code).
create index if not exists contacts_ws_phone_last10_idx on public.contacts (workspace_id, right(regexp_replace(coalesce(nullif(mobile, ''), phone, ''), '\D', '', 'g'), 10));
create or replace function public.whatsapp_find_contact(_workspace uuid, _digits text)
returns uuid language sql stable security definer set search_path = public as $$
  select c.id from public.contacts c
  where c.workspace_id = _workspace
    and length(_digits) >= 8
    and right(regexp_replace(coalesce(nullif(c.mobile, ''), c.phone, ''), '\D', '', 'g'), 10) = right(_digits, 10)
  order by (regexp_replace(coalesce(nullif(c.mobile, ''), c.phone, ''), '\D', '', 'g') = _digits) desc, c.created_at
  limit 1;
$$;
revoke all on function public.whatsapp_find_contact(uuid, text) from public, anon, authenticated;
grant execute on function public.whatsapp_find_contact(uuid, text) to service_role;

-- Customer-table convention (same as the chat_* tables): workspace guard on the new WhatsApp inbox tables.
create trigger aa_workspace_guard before insert or delete or update on public.whatsapp_conversations for each row execute function public.workspace_guard();
create trigger aa_workspace_guard before insert or delete or update on public.whatsapp_notes for each row execute function public.workspace_guard();
create trigger aa_workspace_guard before insert or delete or update on public.whatsapp_quick_replies for each row execute function public.workspace_guard();
