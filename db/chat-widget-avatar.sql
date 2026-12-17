-- Website chat: a custom picture for the assistant, and opening the chat by itself after N seconds on the page.
alter table public.chat_widgets add column if not exists avatar_url text
  check (avatar_url is null or (length(avatar_url) < 300000 and (avatar_url ~ '^https://' or avatar_url ~ '^data:image/(png|jpeg|webp);base64,')));
alter table public.chat_widgets add column if not exists auto_open_seconds integer not null default 5
  check (auto_open_seconds between 0 and 120);
