CREATE TABLE public.visitor_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.saas_workspaces(id) ON DELETE CASCADE,
  contact_id uuid NULL,
  email text NULL,
  url text NOT NULL,
  referrer text NULL,
  user_agent text NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.visitor_events TO authenticated;
GRANT ALL ON public.visitor_events TO service_role;
ALTER TABLE public.visitor_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read workspace visitor events" ON public.visitor_events FOR SELECT TO authenticated USING (public.is_saas_workspace_member(workspace_id));
CREATE INDEX visitor_events_workspace_time ON public.visitor_events (workspace_id, occurred_at DESC);
CREATE INDEX visitor_events_contact ON public.visitor_events (contact_id) WHERE contact_id IS NOT NULL;