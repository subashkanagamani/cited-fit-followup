ALTER TABLE public.email_campaigns ADD COLUMN IF NOT EXISTS design jsonb;
ALTER TABLE public.email_templates ADD COLUMN IF NOT EXISTS design jsonb;