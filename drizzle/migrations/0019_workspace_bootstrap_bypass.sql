CREATE OR REPLACE FUNCTION public.create_personal_workspace(_user uuid, _name text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ws uuid;
BEGIN
  INSERT INTO public.saas_workspaces(name, status) VALUES (coalesce(nullif(trim(_name),''), 'My workspace'), 'active') RETURNING id INTO ws;
  INSERT INTO public.saas_workspace_members(workspace_id, user_id, role) VALUES (ws, _user, 'owner');
  INSERT INTO public.saas_subscriptions(workspace_id) VALUES (ws);
  PERFORM set_config('app.workspace_bootstrap', ws::text, true);
  INSERT INTO public.outreach_settings(id, workspace_id) VALUES (ws::text, ws);
  PERFORM set_config('app.workspace_bootstrap', '', true);
  RETURN ws;
END $$;
REVOKE ALL ON FUNCTION public.create_personal_workspace(uuid, text) FROM public, anon, authenticated;

DROP TRIGGER aa_workspace_guard ON public.outreach_settings;
CREATE TRIGGER aa_workspace_guard BEFORE UPDATE OR DELETE ON public.outreach_settings
  FOR EACH ROW EXECUTE FUNCTION public.workspace_guard();
CREATE TRIGGER aa_workspace_guard_insert BEFORE INSERT ON public.outreach_settings
  FOR EACH ROW WHEN (current_setting('app.workspace_bootstrap', true) IS DISTINCT FROM NEW.workspace_id::text)
  EXECUTE FUNCTION public.workspace_guard();
