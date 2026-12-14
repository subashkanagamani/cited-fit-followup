CREATE OR REPLACE FUNCTION public.create_workspace_invite(_email text, _role text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE ws uuid := public.current_workspace_id(); tok text; _limit integer; _used integer;
BEGIN
  IF ws IS NULL OR public.workspace_role(ws) NOT IN ('owner','admin') THEN RAISE EXCEPTION 'Only an owner or admin can invite'; END IF;
  IF _role NOT IN ('admin','member') THEN RAISE EXCEPTION 'Choose admin or member'; END IF;
  IF _role = 'admin' AND public.workspace_role(ws) <> 'owner' THEN RAISE EXCEPTION 'Only the owner can invite admins'; END IF;
  IF coalesce(_email,'') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'Enter a valid email'; END IF;
  IF EXISTS (SELECT 1 FROM public.saas_workspace_members m JOIN public.profiles p ON p.id = m.user_id
      WHERE m.workspace_id = ws AND lower(p.email) = lower(_email)) THEN RAISE EXCEPTION 'Already a member'; END IF;

  -- Plan allowance: teammates plus open invitations (an open invitation to this
  -- same address is replaced below, so it is not counted twice).
  _limit := public.workspace_plan_limit(ws, 'team_members');
  IF _limit IS NOT NULL THEN
    SELECT (SELECT count(*) FROM public.saas_workspace_members m WHERE m.workspace_id = ws)
         + (SELECT count(*) FROM public.saas_workspace_invites i
             WHERE i.workspace_id = ws AND i.status = 'pending' AND i.expires_at > now()
               AND lower(i.email) <> lower(trim(_email)))
      INTO _used;
    IF _used >= _limit THEN
      RAISE EXCEPTION 'Your plan includes % teammates. Upgrade in Settings → Billing & usage, or remove someone first.', _limit;
    END IF;
  END IF;

  UPDATE public.saas_workspace_invites SET status = 'revoked' WHERE workspace_id = ws AND lower(email) = lower(_email) AND status = 'pending';
  INSERT INTO public.saas_workspace_invites(workspace_id, email, role, invited_by) VALUES (ws, lower(trim(_email)), _role, auth.uid()) RETURNING token INTO tok;
  RETURN tok;
END $function$;