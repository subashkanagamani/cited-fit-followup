
CREATE OR REPLACE FUNCTION public.current_workspace_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT workspace_id FROM public.saas_workspace_members WHERE user_id = auth.uid() ORDER BY created_at DESC LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.workspace_of_user(_user uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT workspace_id FROM public.saas_workspace_members WHERE user_id = _user ORDER BY created_at DESC LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.workspace_role(_workspace uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT role FROM public.saas_workspace_members WHERE workspace_id = _workspace AND user_id = auth.uid()
$$;

CREATE OR REPLACE FUNCTION public.is_manager(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.saas_workspace_members m
    WHERE m.user_id = _user_id AND m.role IN ('owner','admin') AND m.workspace_id = public.workspace_of_user(_user_id))
$$;

CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.saas_workspace_members WHERE user_id = auth.uid()
    AND workspace_id = '11111111-1111-4111-8111-111111111111' AND role IN ('owner','admin'))
$$;

-- Workspace column on every customer table (existing rows land in the original workspace)
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['activities','automations','campaign_recipients','companies','contact_lists','contacts','custom_fields','deals','email_campaigns','email_templates','lead_finder_results','lead_finder_searches','linkedin_campaigns','linkedin_enrollments','linkedin_posts','linkedin_tasks','notes','outreach_account_access','outreach_action_events','outreach_alerts','outreach_conversations','outreach_exclusions','outreach_privacy_requests','outreach_score_rules','outreach_searches','outreach_settings','outreach_templates','segments','tasks','whatsapp_campaigns','unipile_accounts','linkedin_accounts'] LOOP
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN workspace_id uuid NOT NULL DEFAULT ''11111111-1111-4111-8111-111111111111'' REFERENCES public.saas_workspaces(id)', t);
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN workspace_id SET DEFAULT public.current_workspace_id()', t);
    EXECUTE format('CREATE INDEX ON public.%I (workspace_id)', t);
  END LOOP;
END $$;

ALTER TABLE public.outreach_settings ALTER COLUMN id SET DEFAULT gen_random_uuid()::text;
CREATE UNIQUE INDEX outreach_settings_workspace_key ON public.outreach_settings(workspace_id);

-- Guard: derive workspace from linked records, forbid cross-workspace links and non-member writes
CREATE OR REPLACE FUNCTION public.workspace_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE j jsonb; ws uuid; pws uuid; k text; t text; r record;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF auth.uid() IS NOT NULL AND NOT public.is_saas_workspace_member(OLD.workspace_id) THEN
      RAISE EXCEPTION 'Not allowed in this workspace';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.workspace_id IS DISTINCT FROM OLD.workspace_id THEN RAISE EXCEPTION 'Records cannot move between workspaces'; END IF;
    IF auth.uid() IS NOT NULL AND NOT public.is_saas_workspace_member(OLD.workspace_id) THEN
      RAISE EXCEPTION 'Not allowed in this workspace';
    END IF;
  END IF;
  j := to_jsonb(NEW);
  ws := NEW.workspace_id;
  FOR r IN SELECT * FROM (VALUES ('contact_id','contacts'),('company_id','companies'),('deal_id','deals'),('list_id','contact_lists'),
      ('search_id','lead_finder_searches'),('account_id','unipile_accounts'),('campaign_id','linkedin_campaigns'),
      ('task_id','linkedin_tasks'),('source_campaign_id','linkedin_campaigns')) v(k, t) LOOP
    k := r.k; t := r.t;
    CONTINUE WHEN NOT (j ? k) OR j->>k IS NULL;
    IF TG_TABLE_NAME = 'linkedin_posts' AND k = 'account_id' THEN t := 'linkedin_accounts'; END IF;
    IF TG_TABLE_NAME = 'campaign_recipients' AND k = 'campaign_id' THEN
      t := CASE WHEN j->>'channel' = 'whatsapp' THEN 'whatsapp_campaigns' ELSE 'email_campaigns' END;
    END IF;
    EXECUTE format('SELECT workspace_id FROM public.%I WHERE id = $1', t) INTO pws USING (j->>k)::uuid;
    CONTINUE WHEN pws IS NULL;
    IF TG_OP = 'INSERT' AND (ws IS NULL OR ws = public.current_workspace_id() OR auth.uid() IS NULL) AND ws IS DISTINCT FROM pws AND auth.uid() IS NULL THEN
      ws := pws;
    END IF;
    IF ws IS NULL THEN ws := pws; ELSIF ws <> pws THEN RAISE EXCEPTION 'Linked record belongs to another workspace'; END IF;
  END LOOP;
  IF ws IS NULL AND auth.uid() IS NOT NULL THEN ws := public.current_workspace_id(); END IF;
  IF ws IS NULL AND (j ? 'user_id') AND j->>'user_id' IS NOT NULL THEN ws := public.workspace_of_user((j->>'user_id')::uuid); END IF;
  IF ws IS NULL AND (j ? 'owner_id') AND j->>'owner_id' IS NOT NULL THEN ws := public.workspace_of_user((j->>'owner_id')::uuid); END IF;
  IF ws IS NULL THEN RAISE EXCEPTION 'Workspace required'; END IF;
  IF auth.uid() IS NOT NULL AND NOT public.is_saas_workspace_member(ws) THEN RAISE EXCEPTION 'Not allowed in this workspace'; END IF;
  IF TG_TABLE_NAME = 'outreach_account_access' AND NOT EXISTS (
      SELECT 1 FROM public.saas_workspace_members WHERE workspace_id = ws AND user_id = (j->>'user_id')::uuid) THEN
    RAISE EXCEPTION 'Teammate is not in this workspace';
  END IF;
  NEW.workspace_id := ws;
  RETURN NEW;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['activities','automations','campaign_recipients','companies','contact_lists','contacts','custom_fields','deals','email_campaigns','email_templates','lead_finder_results','lead_finder_searches','linkedin_campaigns','linkedin_enrollments','linkedin_posts','linkedin_tasks','notes','outreach_account_access','outreach_action_events','outreach_alerts','outreach_conversations','outreach_exclusions','outreach_privacy_requests','outreach_score_rules','outreach_searches','outreach_settings','outreach_templates','segments','tasks','whatsapp_campaigns','unipile_accounts','linkedin_accounts'] LOOP
    EXECUTE format('CREATE TRIGGER aa_workspace_guard BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.workspace_guard()', t);
    EXECUTE format('CREATE POLICY "workspace isolation" ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (public.is_saas_workspace_member(workspace_id)) WITH CHECK (public.is_saas_workspace_member(workspace_id))', t);
  END LOOP;
END $$;

-- Automations only run rules from the record's workspace
CREATE OR REPLACE FUNCTION public.run_automations(_trigger text, _contact_id uuid, _deal_id uuid, _owner uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
declare a record; ws uuid;
begin
  if _deal_id is not null then select workspace_id into ws from public.deals where id = _deal_id;
  else select workspace_id into ws from public.contacts where id = _contact_id; end if;
  if ws is null then return; end if;
  for a in select * from public.automations where is_active and trigger_type = _trigger and workspace_id = ws loop
    if a.action_type = 'create_task' then
      insert into public.tasks(title, contact_id, deal_id, owner_id, assignee_id, due_at, workspace_id)
      values (coalesce(nullif(a.action_value,''), a.name), _contact_id, _deal_id, coalesce(_owner, a.owner_id), coalesce(_owner, a.owner_id), now() + interval '1 day', ws);
    elsif a.action_type = 'add_tag' and _contact_id is not null and a.action_value <> '' then
      update public.contacts set tags = array(select distinct unnest(tags || array[a.action_value])) where id = _contact_id;
    elsif a.action_type = 'set_lifecycle' and _contact_id is not null and a.action_value <> '' then
      update public.contacts set lifecycle_stage = a.action_value where id = _contact_id;
    end if;
    update public.automations set run_count = run_count + 1, last_run_at = now() where id = a.id;
    insert into public.activities(entity_type, entity_id, kind, summary, owner_id, workspace_id)
    values (case when _deal_id is not null then 'deal' else 'contact' end, coalesce(_deal_id,_contact_id), 'automation', 'Automation ran: ' || a.name, a.owner_id, ws);
  end loop;
end $$;

-- Profiles only visible to teammates
DROP POLICY IF EXISTS "team reads profiles" ON public.profiles;
CREATE POLICY "teammates read profiles" ON public.profiles FOR SELECT TO authenticated
  USING (id = auth.uid() OR EXISTS (SELECT 1 FROM public.saas_workspace_members m WHERE m.user_id = profiles.id AND public.is_saas_workspace_member(m.workspace_id)));

-- Invitations
CREATE TABLE public.saas_workspace_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.saas_workspaces(id) ON DELETE CASCADE,
  email text NOT NULL,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('admin','member')),
  token text NOT NULL UNIQUE DEFAULT encode(extensions.gen_random_bytes(24), 'hex'),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','revoked')),
  invited_by uuid,
  accepted_by uuid,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.saas_workspace_invites TO authenticated;
GRANT ALL ON public.saas_workspace_invites TO service_role;
ALTER TABLE public.saas_workspace_invites ENABLE ROW LEVEL SECURITY;
CREATE POLICY "managers read invites" ON public.saas_workspace_invites FOR SELECT TO authenticated
  USING (public.workspace_role(workspace_id) IN ('owner','admin'));

CREATE OR REPLACE FUNCTION public.create_personal_workspace(_user uuid, _name text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ws uuid;
BEGIN
  INSERT INTO public.saas_workspaces(name, status) VALUES (coalesce(nullif(trim(_name),''), 'My workspace'), 'active') RETURNING id INTO ws;
  INSERT INTO public.saas_workspace_members(workspace_id, user_id, role) VALUES (ws, _user, 'owner');
  INSERT INTO public.saas_subscriptions(workspace_id) VALUES (ws);
  INSERT INTO public.outreach_settings(id, workspace_id) VALUES (ws::text, ws);
  RETURN ws;
END $$;
REVOKE ALL ON FUNCTION public.create_personal_workspace(uuid, text) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE inv public.saas_workspace_invites; nm text;
BEGIN
  nm := coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(new.email,'@',1));
  INSERT INTO public.profiles(id, full_name, email) VALUES (new.id, nm, new.email);
  SELECT * INTO inv FROM public.saas_workspace_invites
    WHERE token = new.raw_user_meta_data->>'invite_token' AND status = 'pending' AND expires_at > now()
      AND lower(email) = lower(new.email) FOR UPDATE;
  IF inv.id IS NOT NULL THEN
    INSERT INTO public.saas_workspace_members(workspace_id, user_id, role) VALUES (inv.workspace_id, new.id, inv.role);
    UPDATE public.saas_workspace_invites SET status = 'accepted', accepted_by = new.id WHERE id = inv.id;
  ELSE
    PERFORM public.create_personal_workspace(new.id, nm || '''s workspace');
  END IF;
  RETURN new;
END $$;

CREATE OR REPLACE FUNCTION public.create_workspace_invite(_email text, _role text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ws uuid := public.current_workspace_id(); tok text;
BEGIN
  IF ws IS NULL OR public.workspace_role(ws) NOT IN ('owner','admin') THEN RAISE EXCEPTION 'Only an owner or admin can invite'; END IF;
  IF _role NOT IN ('admin','member') THEN RAISE EXCEPTION 'Choose admin or member'; END IF;
  IF _role = 'admin' AND public.workspace_role(ws) <> 'owner' THEN RAISE EXCEPTION 'Only the owner can invite admins'; END IF;
  IF coalesce(_email,'') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'Enter a valid email'; END IF;
  IF EXISTS (SELECT 1 FROM public.saas_workspace_members m JOIN public.profiles p ON p.id = m.user_id
      WHERE m.workspace_id = ws AND lower(p.email) = lower(_email)) THEN RAISE EXCEPTION 'Already a member'; END IF;
  UPDATE public.saas_workspace_invites SET status = 'revoked' WHERE workspace_id = ws AND lower(email) = lower(_email) AND status = 'pending';
  INSERT INTO public.saas_workspace_invites(workspace_id, email, role, invited_by) VALUES (ws, lower(trim(_email)), _role, auth.uid()) RETURNING token INTO tok;
  RETURN tok;
END $$;

CREATE OR REPLACE FUNCTION public.revoke_workspace_invite(_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.saas_workspace_invites SET status = 'revoked'
   WHERE id = _id AND status = 'pending' AND public.workspace_role(workspace_id) IN ('owner','admin');
  IF NOT FOUND THEN RAISE EXCEPTION 'Invite not found'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.get_workspace_invite(_token text)
RETURNS TABLE(workspace_name text, email text, role text, status text, expired boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT w.name, i.email, i.role, i.status, i.expires_at <= now()
  FROM public.saas_workspace_invites i JOIN public.saas_workspaces w ON w.id = i.workspace_id WHERE i.token = _token
$$;

CREATE OR REPLACE FUNCTION public.accept_workspace_invite(_token text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE inv public.saas_workspace_invites; em text; old uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
  SELECT email INTO em FROM auth.users WHERE id = auth.uid();
  SELECT * INTO inv FROM public.saas_workspace_invites WHERE token = _token FOR UPDATE;
  IF inv.id IS NULL OR inv.status <> 'pending' OR inv.expires_at <= now() THEN RAISE EXCEPTION 'This invite is no longer valid'; END IF;
  IF lower(inv.email) <> lower(em) THEN RAISE EXCEPTION 'This invite was sent to a different email'; END IF;
  IF EXISTS (SELECT 1 FROM public.saas_workspace_members m WHERE m.user_id = auth.uid() AND m.role = 'owner'
      AND EXISTS (SELECT 1 FROM public.saas_workspace_members o WHERE o.workspace_id = m.workspace_id AND o.user_id <> auth.uid())) THEN
    RAISE EXCEPTION 'You own a workspace with teammates; remove them before joining another workspace';
  END IF;
  FOR old IN SELECT workspace_id FROM public.saas_workspace_members WHERE user_id = auth.uid() LOOP
    DELETE FROM public.saas_workspace_members WHERE workspace_id = old AND user_id = auth.uid();
    IF NOT EXISTS (SELECT 1 FROM public.saas_workspace_members WHERE workspace_id = old) THEN
      UPDATE public.saas_workspaces SET status = 'suspended' WHERE id = old;
    END IF;
  END LOOP;
  INSERT INTO public.saas_workspace_members(workspace_id, user_id, role) VALUES (inv.workspace_id, auth.uid(), inv.role);
  UPDATE public.saas_workspace_invites SET status = 'accepted', accepted_by = auth.uid() WHERE id = inv.id;
  RETURN inv.workspace_id;
END $$;

CREATE OR REPLACE FUNCTION public.set_workspace_member_role(_user uuid, _role text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ws uuid := public.current_workspace_id();
BEGIN
  IF public.workspace_role(ws) <> 'owner' THEN RAISE EXCEPTION 'Only the owner can change roles'; END IF;
  IF _role NOT IN ('admin','member') OR _user = auth.uid() THEN RAISE EXCEPTION 'Choose admin or member for a teammate'; END IF;
  UPDATE public.saas_workspace_members SET role = _role WHERE workspace_id = ws AND user_id = _user AND role <> 'owner';
  IF NOT FOUND THEN RAISE EXCEPTION 'Teammate not found'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.remove_workspace_member(_user uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ws uuid := public.current_workspace_id(); target text;
BEGIN
  IF public.workspace_role(ws) NOT IN ('owner','admin') THEN RAISE EXCEPTION 'Only an owner or admin can remove teammates'; END IF;
  SELECT role INTO target FROM public.saas_workspace_members WHERE workspace_id = ws AND user_id = _user;
  IF target IS NULL OR target = 'owner' OR _user = auth.uid() THEN RAISE EXCEPTION 'This teammate cannot be removed'; END IF;
  IF target = 'admin' AND public.workspace_role(ws) <> 'owner' THEN RAISE EXCEPTION 'Only the owner can remove admins'; END IF;
  DELETE FROM public.saas_workspace_members WHERE workspace_id = ws AND user_id = _user;
  DELETE FROM public.outreach_account_access WHERE user_id = _user AND workspace_id = ws;
  PERFORM public.create_personal_workspace(_user, 'My workspace');
END $$;

REVOKE ALL ON FUNCTION public.create_workspace_invite(text,text), public.revoke_workspace_invite(uuid), public.accept_workspace_invite(text),
  public.set_workspace_member_role(uuid,text), public.remove_workspace_member(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.create_workspace_invite(text,text), public.revoke_workspace_invite(uuid), public.accept_workspace_invite(text),
  public.set_workspace_member_role(uuid,text), public.remove_workspace_member(uuid), public.current_workspace_id(), public.workspace_role(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_workspace_invite(text) TO anon, authenticated;
