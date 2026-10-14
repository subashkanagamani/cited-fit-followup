ALTER TABLE public.mailboxes ALTER COLUMN unipile_account_id DROP NOT NULL;
ALTER TABLE public.mailboxes ADD COLUMN IF NOT EXISTS secret_ciphertext text;
ALTER TABLE public.mailboxes ADD COLUMN IF NOT EXISTS settings jsonb NOT NULL DEFAULT '{}'::jsonb;
COMMENT ON COLUMN public.mailboxes.unipile_account_id IS 'DEPRECATED: mailboxes connect directly (Google, Microsoft, SMTP)';
REVOKE SELECT ON public.mailboxes FROM authenticated;
GRANT SELECT (id, workspace_id, user_id, provider, email, name, status, daily_limit, min_gap_minutes, signature, paused, next_send_at, sent_day, sent_today, last_error, created_at, updated_at, settings) ON public.mailboxes TO authenticated;