ALTER TABLE public.linkedin_campaigns ADD COLUMN IF NOT EXISTS ai_brief jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE public.reply_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL DEFAULT public.current_workspace_id() REFERENCES public.saas_workspaces(id),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  owner_id uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reply_templates_workspace_id_idx ON public.reply_templates (workspace_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.reply_templates TO authenticated;
GRANT ALL ON public.reply_templates TO service_role;
ALTER TABLE public.reply_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "reply_templates_read" ON public.reply_templates FOR SELECT TO authenticated USING (public.is_saas_workspace_member(workspace_id));
CREATE POLICY "reply_templates_insert" ON public.reply_templates FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid());
CREATE POLICY "reply_templates_update" ON public.reply_templates FOR UPDATE TO authenticated USING (public.is_saas_workspace_member(workspace_id));
CREATE POLICY "reply_templates_delete" ON public.reply_templates FOR DELETE TO authenticated USING (owner_id = auth.uid() OR public.is_manager(auth.uid()));
CREATE POLICY "workspace isolation" ON public.reply_templates AS RESTRICTIVE FOR ALL TO authenticated USING (public.is_saas_workspace_member(workspace_id)) WITH CHECK (public.is_saas_workspace_member(workspace_id));
CREATE POLICY "active_workspace_only" ON public.reply_templates AS RESTRICTIVE FOR ALL TO authenticated USING (workspace_id = public.current_workspace_id()) WITH CHECK (workspace_id = public.current_workspace_id());
CREATE TRIGGER aa_workspace_guard BEFORE INSERT OR DELETE OR UPDATE ON public.reply_templates FOR EACH ROW EXECUTE FUNCTION public.workspace_guard();