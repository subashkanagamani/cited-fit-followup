ALTER TABLE public.integrations ADD COLUMN workspace_id uuid REFERENCES public.saas_workspaces(id);
UPDATE public.integrations SET workspace_id = '11111111-1111-4111-8111-111111111111' WHERE workspace_id IS NULL;
ALTER TABLE public.integrations ALTER COLUMN workspace_id SET NOT NULL;
ALTER TABLE public.integrations DROP CONSTRAINT integrations_pkey;
ALTER TABLE public.integrations ADD PRIMARY KEY (provider, workspace_id);
COMMENT ON COLUMN public.integrations.workspace_id IS 'Owning workspace. Platform-managed providers (unipile, runner) live on the legacy workspace 11111111-1111-4111-8111-111111111111.';