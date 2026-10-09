ALTER TABLE public.linkedin_campaigns ADD COLUMN timezone text NOT NULL DEFAULT 'UTC', ADD COLUMN work_days integer[] NOT NULL DEFAULT '{1,2,3,4,5}', ADD COLUMN start_hour integer NOT NULL DEFAULT 9, ADD COLUMN end_hour integer NOT NULL DEFAULT 17, ADD COLUMN stop_on_reply boolean NOT NULL DEFAULT true, ADD COLUMN skip_duplicates boolean NOT NULL DEFAULT true, ADD COLUMN scheduled_start timestamptz;
ALTER TABLE public.linkedin_tasks ADD COLUMN delay_days integer NOT NULL DEFAULT 0, ADD COLUMN condition text NOT NULL DEFAULT 'always', ADD COLUMN profile_viewed_at timestamptz;
ALTER TABLE public.unipile_accounts ADD COLUMN paused boolean NOT NULL DEFAULT false, ADD COLUMN min_interval_minutes integer NOT NULL DEFAULT 10, ADD COLUMN next_action_at timestamptz, ADD COLUMN last_error text, ADD COLUMN last_checked_at timestamptz;
CREATE TABLE public.linkedin_runner_leases (name text PRIMARY KEY, token uuid NOT NULL, expires_at timestamptz NOT NULL);
GRANT ALL ON public.linkedin_runner_leases TO service_role;
ALTER TABLE public.linkedin_runner_leases ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.acquire_linkedin_lease(_token uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE n integer; BEGIN INSERT INTO public.linkedin_runner_leases(name,token,expires_at) VALUES('runner',_token,now()+interval '5 minutes') ON CONFLICT(name) DO UPDATE SET token=excluded.token,expires_at=excluded.expires_at WHERE linkedin_runner_leases.expires_at < now(); GET DIAGNOSTICS n=ROW_COUNT; RETURN n=1; END $$;
REVOKE ALL ON FUNCTION public.acquire_linkedin_lease(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.acquire_linkedin_lease(uuid) TO service_role;
GRANT UPDATE ON public.linkedin_enrollments TO authenticated;
CREATE POLICY "Team can update enrollments" ON public.linkedin_enrollments FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE FUNCTION public.launch_linkedin_campaign(_campaign uuid, _sender uuid DEFAULT NULL) RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$ DECLARE c public.linkedin_campaigns; cid uuid; raw text; s jsonb; idx integer; added integer:=0; base timestamptz; BEGIN
 SELECT * INTO c FROM public.linkedin_campaigns WHERE id=_campaign FOR UPDATE;
 IF c.id IS NULL THEN RAISE EXCEPTION 'Campaign not found'; END IF;
 IF c.status <> 'draft' THEN RAISE EXCEPTION 'This campaign has already been launched'; END IF;
 IF cardinality(c.steps)=0 THEN RAISE EXCEPTION 'Add sequence steps first'; END IF;
 IF c.automated AND _sender IS NULL THEN RAISE EXCEPTION 'Choose a connected LinkedIn account'; END IF;
 base:=greatest(now(),coalesce(c.scheduled_start,now()));
 FOR cid IN SELECT ct.id FROM public.contacts ct JOIN public.contact_lists l ON ct.id=ANY(l.contact_ids) WHERE l.id=c.list_id AND ct.status='active' AND ct.linkedin_url ~* 'linkedin\.com/in/' AND (NOT c.skip_duplicates OR NOT EXISTS(SELECT 1 FROM public.linkedin_enrollments e WHERE e.contact_id=ct.id AND e.campaign_id<>c.id AND e.status IN ('active','connected','paused'))) LOOP
 INSERT INTO public.linkedin_enrollments(campaign_id,contact_id,sender_account_id,owner_id) VALUES(c.id,cid,_sender,auth.uid()) ON CONFLICT(campaign_id,contact_id) DO NOTHING;
 idx:=0;
 FOREACH raw IN ARRAY c.steps LOOP
 idx:=idx+1; s:=raw::jsonb;
 IF s->>'a' NOT IN ('view_profile','send_invitation','send_invitation_plain','send_message','withdraw_invitation') THEN RAISE EXCEPTION 'Unsupported sequence action'; END IF;
 INSERT INTO public.linkedin_tasks(campaign_id,contact_id,step_order,action,message,due_at,automated,sender_account_id,owner_id,delay_days,condition) VALUES(c.id,cid,idx,s->>'a',coalesce(s->>'m',''),base+CASE WHEN idx=1 THEN make_interval(days=>greatest(0,least(60,coalesce((s->>'d')::integer,0)))) ELSE interval '0' END,c.automated,_sender,auth.uid(),greatest(0,least(60,coalesce((s->>'d')::integer,0))),coalesce(s->>'condition','always'));
 END LOOP; added:=added+1;
 END LOOP;
 IF added=0 THEN RAISE EXCEPTION 'No eligible leads: add active contacts with LinkedIn profile links to the selected list'; END IF;
 UPDATE public.linkedin_campaigns SET status='sent',sender_account_id=_sender WHERE id=c.id;
 RETURN added;
 END $$;
REVOKE ALL ON FUNCTION public.launch_linkedin_campaign(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.launch_linkedin_campaign(uuid,uuid) TO authenticated;
CREATE FUNCTION public.update_linkedin_sequence(_campaign uuid, _steps text[]) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$ DECLARE c public.linkedin_campaigns; s jsonb; i integer:=0; BEGIN SELECT * INTO c FROM public.linkedin_campaigns WHERE id=_campaign FOR UPDATE; IF c.id IS NULL THEN RAISE EXCEPTION 'Campaign not found'; END IF; IF c.status<>'draft' AND cardinality(_steps)<>cardinality(c.steps) THEN RAISE EXCEPTION 'Duplicate a launched campaign to change the number of steps'; END IF; FOREACH s IN ARRAY ARRAY(SELECT value::jsonb FROM unnest(_steps) value) LOOP i:=i+1; IF c.status<>'draft' AND s->>'a' <> (c.steps[i]::jsonb)->>'a' THEN RAISE EXCEPTION 'Duplicate a launched campaign to change step actions'; END IF; UPDATE public.linkedin_tasks SET message=coalesce(s->>'m',''),delay_days=greatest(0,least(60,coalesce((s->>'d')::integer,0))),condition=coalesce(s->>'condition','always') WHERE campaign_id=_campaign AND step_order=i AND status IN ('pending','paused'); END LOOP; UPDATE public.linkedin_campaigns SET steps=_steps WHERE id=_campaign; END $$;
REVOKE ALL ON FUNCTION public.update_linkedin_sequence(uuid,text[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.update_linkedin_sequence(uuid,text[]) TO authenticated;