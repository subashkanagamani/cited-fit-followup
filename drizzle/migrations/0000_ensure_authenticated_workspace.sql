CREATE OR REPLACE FUNCTION public.ensure_current_workspace()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  caller uuid := auth.uid();
  ws uuid;
  account_email text;
  metadata jsonb;
  display_name text;
  inv public.saas_workspace_invites;
BEGIN
  IF caller IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(caller::text, 0));
  SELECT workspace_id INTO ws FROM public.saas_workspace_members WHERE user_id = caller ORDER BY created_at DESC LIMIT 1;
  IF ws IS NOT NULL THEN RETURN ws; END IF;
  SELECT email, raw_user_meta_data INTO account_email, metadata FROM auth.users WHERE id = caller;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account not found'; END IF;
  display_name := coalesce(nullif(metadata->>'full_name',''), nullif(metadata->>'name',''), split_part(account_email,'@',1), 'My');
  INSERT INTO public.profiles(id, full_name, email) VALUES (caller, display_name, account_email) ON CONFLICT (id) DO NOTHING;
  SELECT * INTO inv FROM public.saas_workspace_invites
    WHERE token = metadata->>'invite_token' AND status = 'pending' AND expires_at > now()
      AND lower(email) = lower(account_email) FOR UPDATE;
  IF inv.id IS NOT NULL THEN
    INSERT INTO public.saas_workspace_members(workspace_id, user_id, role) VALUES (inv.workspace_id, caller, inv.role);
    UPDATE public.saas_workspace_invites SET status = 'accepted', accepted_by = caller WHERE id = inv.id;
    RETURN inv.workspace_id;
  END IF;
  RETURN public.create_personal_workspace(caller, display_name || '''s workspace');
END
$function$;
REVOKE ALL ON FUNCTION public.ensure_current_workspace() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ensure_current_workspace() TO authenticated;
COMMENT ON FUNCTION public.ensure_current_workspace() IS 'Idempotent caller-only signup provisioning when auth lifecycle triggers are unavailable; existing invite memberships are preserved.';