CREATE TABLE public.mailboxes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  user_id uuid NOT NULL,
  provider text NOT NULL DEFAULT 'MAIL',
  unipile_account_id text NOT NULL UNIQUE,
  email text NOT NULL DEFAULT '',
  name text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'ok',
  daily_limit int NOT NULL DEFAULT 40 CHECK (daily_limit BETWEEN 1 AND 500),
  min_gap_minutes int NOT NULL DEFAULT 3 CHECK (min_gap_minutes BETWEEN 1 AND 120),
  signature text NOT NULL DEFAULT '',
  paused boolean NOT NULL DEFAULT false,
  next_send_at timestamptz,
  sent_day date,
  sent_today int NOT NULL DEFAULT 0,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.mailboxes TO authenticated;
GRANT ALL ON public.mailboxes TO service_role;
ALTER TABLE public.mailboxes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "workspace isolation" ON public.mailboxes AS RESTRICTIVE FOR ALL TO authenticated USING (public.is_saas_workspace_member(workspace_id)) WITH CHECK (public.is_saas_workspace_member(workspace_id));
CREATE POLICY "team read" ON public.mailboxes FOR SELECT TO authenticated USING (public.is_saas_workspace_member(workspace_id));
CREATE TRIGGER aa_workspace_guard BEFORE INSERT OR UPDATE OR DELETE ON public.mailboxes FOR EACH ROW EXECUTE FUNCTION public.workspace_guard();

CREATE TABLE public.email_sequences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL DEFAULT public.current_workspace_id(),
  owner_id uuid NOT NULL DEFAULT auth.uid(),
  name text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  steps jsonb NOT NULL DEFAULT '[]'::jsonb,
  settings jsonb NOT NULL DEFAULT '{"start_hour":9,"end_hour":18,"days":[1,2,3,4,5],"tz":"Asia/Kolkata","stop_on_reply":true,"thread":true}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.email_sequences TO authenticated;
GRANT ALL ON public.email_sequences TO service_role;
ALTER TABLE public.email_sequences ENABLE ROW LEVEL SECURITY;
CREATE POLICY "workspace isolation" ON public.email_sequences AS RESTRICTIVE FOR ALL TO authenticated USING (public.is_saas_workspace_member(workspace_id)) WITH CHECK (public.is_saas_workspace_member(workspace_id));
CREATE POLICY "team read" ON public.email_sequences FOR SELECT TO authenticated USING (public.is_saas_workspace_member(workspace_id));
CREATE POLICY "team insert" ON public.email_sequences FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid());
CREATE POLICY "team update" ON public.email_sequences FOR UPDATE TO authenticated USING (public.is_saas_workspace_member(workspace_id));
CREATE POLICY "owner or manager delete" ON public.email_sequences FOR DELETE TO authenticated USING (owner_id = auth.uid() OR public.is_manager(auth.uid()));
CREATE TRIGGER aa_workspace_guard BEFORE INSERT OR UPDATE OR DELETE ON public.email_sequences FOR EACH ROW EXECUTE FUNCTION public.workspace_guard();

CREATE TABLE public.email_sequence_enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  sequence_id uuid NOT NULL REFERENCES public.email_sequences(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  mailbox_id uuid NOT NULL REFERENCES public.mailboxes(id) ON DELETE CASCADE,
  enrolled_by uuid NOT NULL,
  status text NOT NULL DEFAULT 'active',
  current_step int NOT NULL DEFAULT 0,
  next_due_at timestamptz NOT NULL DEFAULT now(),
  task_id uuid,
  thread_ref text,
  last_sent_at timestamptz,
  replied_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sequence_id, contact_id)
);
CREATE INDEX ON public.email_sequence_enrollments (status, next_due_at);
GRANT SELECT ON public.email_sequence_enrollments TO authenticated;
GRANT ALL ON public.email_sequence_enrollments TO service_role;
ALTER TABLE public.email_sequence_enrollments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "workspace isolation" ON public.email_sequence_enrollments AS RESTRICTIVE FOR ALL TO authenticated USING (public.is_saas_workspace_member(workspace_id)) WITH CHECK (public.is_saas_workspace_member(workspace_id));
CREATE POLICY "team read" ON public.email_sequence_enrollments FOR SELECT TO authenticated USING (public.is_saas_workspace_member(workspace_id));
CREATE TRIGGER aa_workspace_guard BEFORE INSERT OR UPDATE OR DELETE ON public.email_sequence_enrollments FOR EACH ROW EXECUTE FUNCTION public.workspace_guard();

CREATE TABLE public.email_sequence_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  enrollment_id uuid NOT NULL REFERENCES public.email_sequence_enrollments(id) ON DELETE CASCADE,
  sequence_id uuid NOT NULL,
  contact_id uuid,
  step int NOT NULL,
  kind text NOT NULL,
  status text NOT NULL,
  subject text,
  provider_ref text,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.email_sequence_messages TO authenticated;
GRANT ALL ON public.email_sequence_messages TO service_role;
ALTER TABLE public.email_sequence_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "workspace isolation" ON public.email_sequence_messages AS RESTRICTIVE FOR ALL TO authenticated USING (public.is_saas_workspace_member(workspace_id)) WITH CHECK (public.is_saas_workspace_member(workspace_id));
CREATE POLICY "team read" ON public.email_sequence_messages FOR SELECT TO authenticated USING (public.is_saas_workspace_member(workspace_id));