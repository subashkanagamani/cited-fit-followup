CREATE TABLE public.unipile_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  unipile_account_id text NOT NULL UNIQUE,
  name text,
  status text NOT NULL DEFAULT 'ok',
  daily_invites integer NOT NULL DEFAULT 20,
  daily_views integer NOT NULL DEFAULT 60,
  daily_messages integer NOT NULL DEFAULT 50,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.unipile_accounts TO service_role;
ALTER TABLE public.unipile_accounts ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.linkedin_campaigns
  ADD COLUMN automated boolean NOT NULL DEFAULT false,
  ADD COLUMN sender_account_id uuid;
ALTER TABLE public.linkedin_tasks
  ADD COLUMN error text,
  ADD COLUMN attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN automated boolean NOT NULL DEFAULT false,
  ADD COLUMN sender_account_id uuid;