CREATE FUNCTION public.list_agency_staff(_agency uuid) RETURNS TABLE(user_id uuid, role text, email text, client_count integer) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$ BEGIN IF NOT public.agency_manager(_agency) THEN RAISE EXCEPTION 'Agency manager access required'; END IF; RETURN QUERY SELECT m.user_id, m.role, u.email::text, (SELECT count(*)::int FROM public.saas_workspace_members wm JOIN public.saas_workspaces w ON w.id=wm.workspace_id WHERE wm.user_id=m.user_id AND w.agency_id=_agency) FROM public.agency_members m LEFT JOIN auth.users u ON u.id=m.user_id WHERE m.agency_id=_agency ORDER BY m.role, u.email; END $$;
REVOKE ALL ON FUNCTION public.list_agency_staff(uuid) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.list_agency_staff(uuid) TO authenticated;

CREATE FUNCTION public.offboard_agency_member(_agency uuid, _user uuid, _transfer_to uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE caller uuid:=auth.uid(); target_role text; caller_role text; ws record; moved integer:=0; BEGIN
IF caller IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
PERFORM pg_advisory_xact_lock(hashtext('agency:'||_agency::text));
SELECT role INTO caller_role FROM public.agency_members WHERE agency_id=_agency AND user_id=caller;
IF caller_role IS NULL OR caller_role NOT IN ('owner','admin') THEN RAISE EXCEPTION 'Agency manager access required'; END IF;
IF _user=caller THEN RAISE EXCEPTION 'You cannot offboard yourself'; END IF;
SELECT role INTO target_role FROM public.agency_members WHERE agency_id=_agency AND user_id=_user;
IF target_role IS NULL THEN RAISE EXCEPTION 'Staff member not found'; END IF;
IF target_role='owner' AND caller_role<>'owner' THEN RAISE EXCEPTION 'Only an owner can offboard an owner'; END IF;
IF target_role='owner' AND (SELECT count(*) FROM public.agency_members WHERE agency_id=_agency AND role='owner')<2 THEN RAISE EXCEPTION 'Keep at least one agency owner'; END IF;
IF _transfer_to IS NULL OR _transfer_to=_user OR NOT EXISTS(SELECT 1 FROM public.agency_members WHERE agency_id=_agency AND user_id=_transfer_to AND role IN ('owner','admin')) THEN RAISE EXCEPTION 'Choose another agency owner or admin to receive client ownership'; END IF;
FOR ws IN SELECT wm.workspace_id, wm.role FROM public.saas_workspace_members wm JOIN public.saas_workspaces w ON w.id=wm.workspace_id WHERE wm.user_id=_user AND w.agency_id=_agency FOR UPDATE OF wm LOOP
  IF ws.role='owner' THEN
    INSERT INTO public.saas_workspace_members(workspace_id,user_id,role) VALUES(ws.workspace_id,_transfer_to,'owner') ON CONFLICT(workspace_id,user_id) DO UPDATE SET role='owner';
    moved:=moved+1;
  END IF;
  DELETE FROM public.saas_workspace_members WHERE workspace_id=ws.workspace_id AND user_id=_user;
  DELETE FROM public.user_workspace_preferences WHERE user_id=_user AND workspace_id=ws.workspace_id;
END LOOP;
UPDATE public.agency_invites SET status='revoked' WHERE agency_id=_agency AND invited_by=_user AND status='pending';
DELETE FROM public.agency_members WHERE agency_id=_agency AND user_id=_user;
INSERT INTO public.platform_audit_log(actor_id,action,target_type,target_id,details) VALUES(caller,'agency.staff_offboarded','user',_user::text,jsonb_build_object('agency_id',_agency,'transfer_to',_transfer_to,'ownership_transferred',moved));
RETURN moved; END $$;
REVOKE ALL ON FUNCTION public.offboard_agency_member(uuid,uuid,uuid) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.offboard_agency_member(uuid,uuid,uuid) TO authenticated;