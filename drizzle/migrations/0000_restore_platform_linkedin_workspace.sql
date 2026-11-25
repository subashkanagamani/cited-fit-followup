INSERT INTO public.saas_workspaces (id, name, status, access_mode)
VALUES ('11111111-1111-4111-8111-111111111111', 'RevoLogic platform', 'active', 'unlimited')
ON CONFLICT (id) DO NOTHING;