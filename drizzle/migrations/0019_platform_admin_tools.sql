CREATE TABLE public.platform_audit_log (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_id uuid NOT NULL, action text NOT NULL, target_type text NOT NULL, target_id text, details jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.platform_audit_log TO service_role;
ALTER TABLE public.platform_audit_log ENABLE ROW LEVEL SECURITY;
CREATE INDEX platform_audit_log_created_idx ON public.platform_audit_log(created_at DESC);
CREATE TABLE public.platform_workspace_notes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES public.saas_workspaces(id) ON DELETE CASCADE, author_id uuid NOT NULL, body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000), created_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.platform_workspace_notes TO service_role;
ALTER TABLE public.platform_workspace_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_inquiries ADD COLUMN status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved'));