-- lovable-cron-fallback-reviewed: LinkedIn actions are time-based (working hours, spacing between actions); runner needs a regular tick.
DO $$
DECLARE tok text;
BEGIN
  SELECT config->>'token' INTO tok FROM public.integrations WHERE provider='runner' AND workspace_id='11111111-1111-4111-8111-111111111111';
  IF tok IS NULL THEN
    tok := encode(extensions.gen_random_bytes(32),'hex');
    INSERT INTO public.integrations(provider, workspace_id, config, status)
    VALUES ('runner','11111111-1111-4111-8111-111111111111', jsonb_build_object('token', tok), 'connected')
    ON CONFLICT (provider, workspace_id) DO UPDATE SET config = EXCLUDED.config;
  END IF;
  PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname='linkedin-runner';
  PERFORM cron.schedule('linkedin-runner', '*/5 * * * *', format($c$select net.http_post(url:='https://outreach.consultwithprofessionals.com/api/public/hooks/linkedin-runner', headers:=jsonb_build_object('Authorization','Bearer %s','Content-Type','application/json'), body:='{}'::jsonb, timeout_milliseconds:=60000)$c$, tok));
END $$;