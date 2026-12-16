-- Optional accent colour for the website chat (launcher, send and booking buttons); null = same as the main colour.
alter table public.chat_widgets add column if not exists accent_color text check (accent_color is null or accent_color ~* '^#[0-9a-f]{6}$');
