CREATE TABLE public.lead_finder_searches (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 name text NOT NULL,
 offering text NOT NULL DEFAULT '',
 industries text NOT NULL DEFAULT '',
 company_size text NOT NULL DEFAULT '',
 locations text NOT NULL DEFAULT '',
 titles text NOT NULL DEFAULT '',
 keywords text NOT NULL DEFAULT '',
 exclusions text NOT NULL DEFAULT '',
 plan jsonb,
 status text NOT NULL DEFAULT 'draft',
 last_error text,
 owner_id uuid DEFAULT auth.uid(),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.lead_finder_results (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 search_id uuid NOT NULL REFERENCES public.lead_finder_searches(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK (kind IN ('company','person')),
 name text NOT NULL,
 first_name text, last_name text, headline text, company text, industry text, location text,
 linkedin_url text, public_id text, provider_id text, picture text,
 fit_score integer NOT NULL DEFAULT 0,
 reason text NOT NULL DEFAULT '',
 added_contact_id uuid,
 owner_id uuid DEFAULT auth.uid(),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (search_id, kind, linkedin_url)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lead_finder_searches TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lead_finder_results TO authenticated;
GRANT ALL ON public.lead_finder_searches TO service_role;
GRANT ALL ON public.lead_finder_results TO service_role;
ALTER TABLE public.lead_finder_searches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_finder_results ENABLE ROW LEVEL SECURITY;
CREATE POLICY "team reads searches" ON public.lead_finder_searches FOR SELECT TO authenticated USING (true);
CREATE POLICY "create own searches" ON public.lead_finder_searches FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid());
CREATE POLICY "edit own searches" ON public.lead_finder_searches FOR UPDATE TO authenticated USING (owner_id = auth.uid() OR public.is_manager(auth.uid()));
CREATE POLICY "delete own searches" ON public.lead_finder_searches FOR DELETE TO authenticated USING (owner_id = auth.uid() OR public.is_manager(auth.uid()));
CREATE POLICY "team reads results" ON public.lead_finder_results FOR SELECT TO authenticated USING (true);
CREATE POLICY "create own results" ON public.lead_finder_results FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid());
CREATE POLICY "edit own results" ON public.lead_finder_results FOR UPDATE TO authenticated USING (owner_id = auth.uid() OR public.is_manager(auth.uid()));
CREATE POLICY "delete own results" ON public.lead_finder_results FOR DELETE TO authenticated USING (owner_id = auth.uid() OR public.is_manager(auth.uid()));
CREATE TRIGGER touch_lead_finder_searches BEFORE UPDATE ON public.lead_finder_searches FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();