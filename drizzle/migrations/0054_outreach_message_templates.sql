CREATE TABLE public.outreach_message_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL DEFAULT public.current_workspace_id() REFERENCES public.saas_workspaces(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL DEFAULT auth.uid(),
  channel text NOT NULL CHECK (channel IN ('send_invitation','send_message','send_email','send_whatsapp')),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 20000),
  variant_b text CHECK (variant_b IS NULL OR char_length(variant_b) <= 20000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX outreach_message_templates_ws_channel_idx ON public.outreach_message_templates(workspace_id, channel, created_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.outreach_message_templates TO authenticated;
GRANT ALL ON public.outreach_message_templates TO service_role;
ALTER TABLE public.outreach_message_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY active_workspace_only ON public.outreach_message_templates AS RESTRICTIVE FOR ALL TO authenticated
  USING (workspace_id = public.current_workspace_id() AND public.is_saas_workspace_member(workspace_id))
  WITH CHECK (workspace_id = public.current_workspace_id() AND public.is_saas_workspace_member(workspace_id));
CREATE POLICY msg_templates_read ON public.outreach_message_templates FOR SELECT TO authenticated USING (true);
CREATE POLICY msg_templates_insert ON public.outreach_message_templates FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid());
CREATE POLICY msg_templates_update ON public.outreach_message_templates FOR UPDATE TO authenticated USING (owner_id = auth.uid() OR public.is_manager(auth.uid())) WITH CHECK (owner_id = auth.uid() OR public.is_manager(auth.uid()));
CREATE POLICY msg_templates_delete ON public.outreach_message_templates FOR DELETE TO authenticated USING (owner_id = auth.uid() OR public.is_manager(auth.uid()));
CREATE TRIGGER aa_workspace_guard BEFORE INSERT OR DELETE OR UPDATE ON public.outreach_message_templates FOR EACH ROW EXECUTE FUNCTION public.workspace_guard();