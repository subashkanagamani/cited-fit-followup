ALTER TABLE public.saas_workspaces ADD COLUMN IF NOT EXISTS access_mode text NOT NULL DEFAULT 'plan' CHECK (access_mode IN ('plan','unlimited'));
ALTER TABLE public.saas_workspaces ADD COLUMN IF NOT EXISTS plan_override text CHECK (plan_override IS NULL OR plan_override IN ('starter','multichannel','agency','enterprise'));

CREATE OR REPLACE FUNCTION public.workspace_plan_limit(_ws uuid, _kind text) RETURNS integer LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE _mode text; _plan text;
BEGIN
  SELECT access_mode, plan_override INTO _mode, _plan FROM saas_workspaces WHERE id=_ws;
  IF _mode = 'unlimited' THEN RETURN NULL; END IF;
  IF _plan IS NULL THEN SELECT plan_key INTO _plan FROM saas_subscriptions WHERE workspace_id=_ws AND status IN ('active','trialing'); END IF;
  _plan := coalesce(_plan,'starter');
  IF _plan='enterprise' THEN RETURN NULL; END IF;
  RETURN CASE _kind
    WHEN 'campaigns' THEN CASE _plan WHEN 'starter' THEN 1 WHEN 'multichannel' THEN 3 ELSE 6 END
    WHEN 'imports' THEN CASE _plan WHEN 'starter' THEN 1000 WHEN 'multichannel' THEN 5000 ELSE 10000 END
    ELSE NULL END;
END $$;
REVOKE ALL ON FUNCTION public.workspace_plan_limit(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.workspace_plan_limit(uuid,text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.enforce_plan_limits() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _limit integer; _used integer;
BEGIN
  IF NEW.workspace_id IS NULL THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME='contacts' THEN
    _limit := workspace_plan_limit(NEW.workspace_id,'imports');
    IF _limit IS NULL THEN RETURN NEW; END IF;
    SELECT coalesce(sum(quantity),0) INTO _used FROM saas_usage_events WHERE workspace_id=NEW.workspace_id AND meter='imports' AND created_at >= date_trunc('month', now());
    IF _used >= _limit THEN RAISE EXCEPTION 'Your plan allows % imported leads per month. Upgrade your plan to import more.', _limit; END IF;
  ELSE
    _limit := workspace_plan_limit(NEW.workspace_id,'campaigns');
    IF _limit IS NULL THEN RETURN NEW; END IF;
    SELECT (SELECT count(*) FROM linkedin_campaigns WHERE workspace_id=NEW.workspace_id AND status NOT IN ('completed','archived','cancelled','stopped'))
         + (SELECT count(*) FROM email_campaigns WHERE workspace_id=NEW.workspace_id AND status NOT IN ('sent','completed','archived','cancelled'))
         + (SELECT count(*) FROM whatsapp_campaigns WHERE workspace_id=NEW.workspace_id AND status NOT IN ('sent','completed','archived','cancelled')) INTO _used;
    IF _used >= _limit THEN RAISE EXCEPTION 'Your plan allows % active campaigns. Finish or archive one, or upgrade your plan.', _limit; END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.enforce_plan_limits() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS enforce_import_limit ON public.contacts;
CREATE TRIGGER enforce_import_limit BEFORE INSERT ON public.contacts FOR EACH ROW WHEN (NEW.source IN ('import','linkedin')) EXECUTE FUNCTION public.enforce_plan_limits();
DROP TRIGGER IF EXISTS enforce_campaign_limit ON public.linkedin_campaigns;
CREATE TRIGGER enforce_campaign_limit BEFORE INSERT ON public.linkedin_campaigns FOR EACH ROW EXECUTE FUNCTION public.enforce_plan_limits();
DROP TRIGGER IF EXISTS enforce_campaign_limit ON public.email_campaigns;
CREATE TRIGGER enforce_campaign_limit BEFORE INSERT ON public.email_campaigns FOR EACH ROW EXECUTE FUNCTION public.enforce_plan_limits();
DROP TRIGGER IF EXISTS enforce_campaign_limit ON public.whatsapp_campaigns;
CREATE TRIGGER enforce_campaign_limit BEFORE INSERT ON public.whatsapp_campaigns FOR EACH ROW EXECUTE FUNCTION public.enforce_plan_limits();

-- Existing workspaces keep working as before
UPDATE public.saas_workspaces SET access_mode='unlimited';