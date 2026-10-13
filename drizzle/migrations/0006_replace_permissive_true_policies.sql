DO $$
DECLARE p record; expr text;
BEGIN
  FOR p IN SELECT tablename, policyname, cmd, qual, with_check FROM pg_policies
           WHERE schemaname='public' AND permissive='PERMISSIVE' AND (qual='true' OR with_check='true') LOOP
    expr := CASE WHEN p.tablename='user_roles' THEN '(auth.uid() = user_id)'
                 ELSE '(public.is_saas_workspace_member(workspace_id))' END;
    IF p.qual='true' THEN
      EXECUTE format('ALTER POLICY %I ON public.%I USING %s', p.policyname, p.tablename, expr);
    END IF;
    IF p.with_check='true' THEN
      EXECUTE format('ALTER POLICY %I ON public.%I WITH CHECK %s', p.policyname, p.tablename, expr);
    END IF;
  END LOOP;
END $$;