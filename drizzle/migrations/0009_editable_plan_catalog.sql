CREATE TABLE public.saas_plan_catalog (
  key text PRIMARY KEY,
  name text NOT NULL,
  tagline text NOT NULL DEFAULT '',
  monthly_minor integer NULL,
  yearly_discount_pct integer NOT NULL DEFAULT 20 CHECK (yearly_discount_pct BETWEEN 0 AND 90),
  per_seat boolean NOT NULL DEFAULT false,
  min_seats integer NOT NULL DEFAULT 1,
  limits jsonb NOT NULL DEFAULT '{}'::jsonb,
  features text[] NOT NULL DEFAULT '{}',
  badge text NULL,
  sort_order integer NOT NULL DEFAULT 0,
  is_public boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true,
  trial_days integer NOT NULL DEFAULT 14,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid NULL
);
GRANT SELECT ON public.saas_plan_catalog TO anon, authenticated;
GRANT ALL ON public.saas_plan_catalog TO service_role;
ALTER TABLE public.saas_plan_catalog ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read active plans" ON public.saas_plan_catalog
  FOR SELECT TO anon, authenticated USING (is_active);

CREATE TABLE public.platform_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  signups_open boolean NOT NULL DEFAULT true,
  default_trial_days integer NOT NULL DEFAULT 14,
  default_plan_key text NOT NULL DEFAULT 'starter',
  announcement text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid NULL
);
GRANT SELECT ON public.platform_settings TO anon, authenticated;
GRANT ALL ON public.platform_settings TO service_role;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read platform settings" ON public.platform_settings
  FOR SELECT TO anon, authenticated USING (true);
INSERT INTO public.platform_settings (id) VALUES (1);

ALTER TABLE public.saas_workspaces
  ADD COLUMN IF NOT EXISTS limit_overrides jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS trial_ends_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS admin_note text NULL;

INSERT INTO public.saas_plan_catalog (key, name, badge, monthly_minor, per_seat, min_seats, limits, sort_order) VALUES
  ('starter', 'Solo', NULL, 199900, false, 1,
   '{"linkedin_seats":1,"email_seats":1,"campaigns":3,"imports":2000,"ai_credits":200,"intent_people":50,"newsletter_emails":2000,"sending_domains":1,"team_members":1}'::jsonb, 1),
  ('multichannel', 'Growth', 'Most popular', 399900, false, 1,
   '{"linkedin_seats":1,"email_seats":3,"imports":10000,"ai_credits":500,"intent_people":150,"newsletter_emails":10000,"sending_domains":2,"team_members":3}'::jsonb, 2),
  ('agency', 'Agency', NULL, 349900, true, 3,
   '{"linkedin_seats":1,"email_seats":3,"imports":10000,"ai_credits":500,"intent_people":150,"newsletter_emails":25000,"sending_domains":10}'::jsonb, 3),
  ('enterprise', 'Enterprise', NULL, NULL, false, 1,
   '{"linkedin_seats":100,"email_seats":300}'::jsonb, 4);

CREATE OR REPLACE FUNCTION public.workspace_plan_limit(_ws uuid, _kind text)
 RETURNS integer
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _mode text; _plan text; _overrides jsonb;
  _sub_plan text; _seats integer;
  _limits jsonb; _per_seat boolean; _min_seats integer;
  _value jsonb; _n numeric;
BEGIN
  SELECT access_mode, plan_override, limit_overrides INTO _mode, _plan, _overrides
    FROM saas_workspaces WHERE id=_ws;
  IF _mode = 'unlimited' THEN RETURN NULL; END IF;

  -- 1. A workspace override wins; an override that is null means unlimited.
  IF _overrides ? _kind THEN
    _value := _overrides -> _kind;
    IF jsonb_typeof(_value) = 'number' THEN
      RETURN least(greatest(floor((_value #>> '{}')::numeric), 0), 2147483647)::integer;
    END IF;
    RETURN NULL;
  END IF;

  -- 2. Plan: admin override, else the live subscription, else the platform default.
  SELECT plan_key, seats INTO _sub_plan, _seats
    FROM saas_subscriptions WHERE workspace_id=_ws AND status IN ('active','trialing');
  _plan := coalesce(_plan, _sub_plan);
  IF _plan IS NOT NULL THEN
    SELECT limits, per_seat, min_seats INTO _limits, _per_seat, _min_seats
      FROM saas_plan_catalog WHERE key=_plan;
  END IF;
  IF _limits IS NULL THEN
    SELECT c.limits, c.per_seat, c.min_seats INTO _limits, _per_seat, _min_seats
      FROM platform_settings s JOIN saas_plan_catalog c ON c.key = s.default_plan_key
     WHERE s.id = 1;
  END IF;
  IF _limits IS NULL THEN RETURN NULL; END IF;

  -- 3. A missing or null key means unlimited.
  _value := _limits -> _kind;
  IF _value IS NULL OR jsonb_typeof(_value) <> 'number' THEN RETURN NULL; END IF;
  _n := floor((_value #>> '{}')::numeric);
  IF _per_seat THEN
    _n := _n * greatest(coalesce(_seats, 1), coalesce(_min_seats, 1), 1);
  END IF;
  RETURN least(greatest(_n, 0), 2147483647)::integer;
END $function$;

REVOKE ALL ON FUNCTION public.workspace_plan_limit(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.workspace_plan_limit(uuid, text) TO authenticated, service_role;