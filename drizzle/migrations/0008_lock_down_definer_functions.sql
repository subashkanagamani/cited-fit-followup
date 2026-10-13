DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig, p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
           WHERE n.nspname='public' AND p.prosecdef AND p.prokind='f' LOOP
    IF r.proname <> 'get_workspace_invite' THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', r.sig);
    END IF;
    IF r.proname IN ('contacts_automation_trg','deals_automation_trg','handle_new_user','outreach_approval_trg','outreach_audit_trg','outreach_contact_merge_guard','outreach_mark_dispatching','outreach_suppression_trg','validate_linkedin_sender','workspace_guard','acquire_linkedin_lease','create_personal_workspace','run_automations','workspace_of_user') THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM authenticated', r.sig);
    ELSIF r.proname <> 'get_workspace_invite' THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', r.sig);
    END IF;
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END $$;
ALTER FUNCTION public.outreach_alert_update_guard() SET search_path = public;
ALTER FUNCTION public.outreach_enrollment_history_guard() SET search_path = public;