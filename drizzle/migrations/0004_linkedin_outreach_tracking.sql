ALTER TABLE public.contacts
  ADD COLUMN linkedin_provider_id text,
  ADD COLUMN linkedin_public_id text,
  ADD COLUMN linkedin_status text NOT NULL DEFAULT 'none',
  ADD COLUMN headline text;
CREATE INDEX contacts_li_provider_idx ON public.contacts(linkedin_provider_id);
CREATE INDEX contacts_li_public_idx ON public.contacts(linkedin_public_id);

CREATE TABLE public.linkedin_enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.linkedin_campaigns(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  sender_account_id uuid,
  status text NOT NULL DEFAULT 'active',
  connected_at timestamptz,
  replied_at timestamptz,
  owner_id uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (campaign_id, contact_id)
);
GRANT SELECT, INSERT ON public.linkedin_enrollments TO authenticated;
GRANT ALL ON public.linkedin_enrollments TO service_role;
ALTER TABLE public.linkedin_enrollments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Team can view enrollments" ON public.linkedin_enrollments FOR SELECT TO authenticated USING (true);
CREATE POLICY "Team can enroll" ON public.linkedin_enrollments FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid());
CREATE TRIGGER touch_linkedin_enrollments BEFORE UPDATE ON public.linkedin_enrollments FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();