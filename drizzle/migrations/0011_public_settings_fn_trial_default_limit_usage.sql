-- 1. platform_settings: no direct reads for anon/authenticated
DROP POLICY IF EXISTS "Anyone can read platform settings" ON public.platform_settings;
REVOKE ALL ON public.platform_settings FROM anon, authenticated;
GRANT ALL ON public.platform_settings TO service_role;

CREATE OR REPLACE FUNCTION public.get_public_platform_settings()
RETURNS TABLE(signups_open boolean, announcement text, default_trial_days integer, default_plan_key text)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT s.signups_open, s.announcement, s.default_trial_days, s.default_plan_key
    FROM public.platform_settings s WHERE s.id = 1
$$;
REVOKE ALL ON FUNCTION public.get_public_platform_settings() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_platform_settings() TO anon, authenticated;

-- 2. Default trial end on new workspaces
CREATE OR REPLACE FUNCTION public.set_default_workspace_trial()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE _days integer;
BEGIN
  IF NEW.trial_ends_at IS NULL THEN
    SELECT default_trial_days INTO _days FROM public.platform_settings WHERE id = 1;
    IF _days IS NOT NULL AND _days > 0 THEN
      NEW.trial_ends_at := now() + make_interval(days => _days);
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.set_default_workspace_trial() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS saas_workspaces_default_trial ON public.saas_workspaces;
CREATE TRIGGER saas_workspaces_default_trial
  BEFORE INSERT ON public.saas_workspaces
  FOR EACH ROW EXECUTE FUNCTION public.set_default_workspace_trial();

-- 3. Usage next to plan limits
CREATE OR REPLACE FUNCTION public.workspace_limit_usage(_ws uuid)
RETURNS TABLE(kind text, used integer, max_allowed integer)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT (
       EXISTS (SELECT 1 FROM public.saas_workspace_members m WHERE m.workspace_id = _ws AND m.user_id = auth.uid())
       OR public.is_platform_admin()
     ) THEN
    RAISE EXCEPTION 'You do not have access to this workspace.' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT u.kind, least(u.used, 2147483647)::integer, public.workspace_plan_limit(_ws, u.kind)
  FROM (
    SELECT 1 AS ord, 'linkedin_seats'::text AS kind,
           (SELECT count(*) FROM public.unipile_accounts a WHERE a.workspace_id = _ws)::bigint AS used
    UNION ALL
    SELECT 2, 'email_seats',
           (SELECT count(*) FROM public.mailboxes b WHERE b.workspace_id = _ws)::bigint
    UNION ALL
    SELECT 3, 'campaigns',
           ((SELECT count(*) FROM public.linkedin_campaigns c WHERE c.workspace_id = _ws AND c.status NOT IN ('completed','archived','cancelled','stopped'))
          + (SELECT count(*) FROM public.email_campaigns c WHERE c.workspace_id = _ws AND c.status NOT IN ('sent','completed','archived','cancelled'))
          + (SELECT count(*) FROM public.whatsapp_campaigns c WHERE c.workspace_id = _ws AND c.status NOT IN ('sent','completed','archived','cancelled')))::bigint
    UNION ALL
    SELECT 4, 'imports',
           (SELECT coalesce(sum(e.quantity), 0) FROM public.saas_usage_events e
             WHERE e.workspace_id = _ws AND e.meter = 'imports' AND e.created_at >= date_trunc('month', now()))::bigint
    UNION ALL
    SELECT 5, 'team_members',
           (SELECT count(*) FROM public.saas_workspace_members m WHERE m.workspace_id = _ws)::bigint
    UNION ALL
    SELECT 6, 'sending_domains',
           (SELECT coalesce(sum(CASE
                      WHEN jsonb_typeof(i.config -> 'domains') = 'array' THEN jsonb_array_length(i.config -> 'domains')
                      WHEN nullif(i.config ->> 'domain', '') IS NOT NULL THEN 1
                      ELSE 0 END), 0)
              FROM public.integrations i WHERE i.workspace_id = _ws AND i.provider = 'resend')::bigint
  ) u
  ORDER BY u.ord;
END $$;
REVOKE ALL ON FUNCTION public.workspace_limit_usage(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.workspace_limit_usage(uuid) TO authenticated;