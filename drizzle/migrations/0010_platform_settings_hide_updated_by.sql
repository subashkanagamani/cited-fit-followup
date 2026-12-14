REVOKE SELECT ON public.platform_settings FROM anon, authenticated;
GRANT SELECT (id, signups_open, default_trial_days, default_plan_key, announcement, updated_at)
  ON public.platform_settings TO anon, authenticated;
GRANT ALL ON public.platform_settings TO service_role;