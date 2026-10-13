ALTER TABLE public.unipile_accounts ALTER COLUMN ramp_days SET DEFAULT 14, ALTER COLUMN ramp_started_at SET DEFAULT current_date;
ALTER TABLE public.unipile_accounts DISABLE TRIGGER outreach_account_audit;
UPDATE public.unipile_accounts SET ramp_days=14, ramp_started_at=current_date WHERE ramp_days=0 OR ramp_started_at IS NULL;
UPDATE public.unipile_accounts SET daily_invites=least(daily_invites,25), daily_messages=least(daily_messages,60), daily_views=least(daily_views,80), min_interval_minutes=greatest(min_interval_minutes,5);
ALTER TABLE public.unipile_accounts ENABLE TRIGGER outreach_account_audit;
CREATE OR REPLACE FUNCTION public.outreach_reserve_action(_account uuid, _kind text, _contact uuid DEFAULT NULL::uuid, _campaign uuid DEFAULT NULL::uuid, _task uuid DEFAULT NULL::uuid)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$ DECLARE a public.unipile_accounts; n integer; w integer; tot integer; cap integer; eid uuid; factor numeric:=1; BEGIN
SELECT * INTO a FROM public.unipile_accounts WHERE id=_account FOR UPDATE;
IF a.id IS NULL OR a.paused OR a.status<>'ok' THEN RAISE EXCEPTION 'Account paused or disconnected'; END IF;
IF a.next_action_at>now() AND NOT (_task IS NOT NULL AND _kind<>'view' AND EXISTS(SELECT 1 FROM public.outreach_action_events WHERE task_id=_task AND account_id=_account AND kind='view' AND status='sent' AND created_at>now()-interval '2 minutes')) THEN RAISE EXCEPTION 'Account spacing: wait before the next action'; END IF;
IF a.vacation_start IS NOT NULL AND current_date BETWEEN a.vacation_start AND coalesce(a.vacation_end,a.vacation_start) THEN RAISE EXCEPTION 'Account vacation pause'; END IF;
IF _contact IS NOT NULL AND NOT public.outreach_contact_allowed(_contact) THEN RAISE EXCEPTION 'Contact suppressed'; END IF;
IF a.ramp_days>0 AND a.ramp_started_at IS NOT NULL THEN factor:=least(1,greatest(0.25,(current_date-a.ramp_started_at+1)::numeric/a.ramp_days)); END IF;
IF extract(isodow from now() AT TIME ZONE 'Asia/Kolkata')>=6 THEN factor:=factor*0.5; END IF;
cap:=greatest(1,floor(CASE WHEN _kind='invite' THEN a.daily_invites WHEN _kind='view' THEN a.daily_views ELSE a.daily_messages END*factor));
SELECT count(*) INTO n FROM public.outreach_action_events WHERE account_id=_account AND kind=_kind AND created_at>=date_trunc('day',now()) AND status IN ('reserved','sent','uncertain');
IF n>=cap THEN RAISE EXCEPTION 'Daily account budget reached'; END IF;
IF _kind='invite' THEN SELECT count(*) INTO w FROM public.outreach_action_events WHERE account_id=_account AND kind='invite' AND created_at>=now()-interval '7 days' AND status IN ('reserved','sent','uncertain');
 IF w>=100 THEN RAISE EXCEPTION 'Weekly invitation budget reached'; END IF; END IF;
SELECT count(*) INTO tot FROM public.outreach_action_events WHERE account_id=_account AND created_at>=date_trunc('day',now()) AND status IN ('reserved','sent','uncertain');
IF tot>=150 THEN RAISE EXCEPTION 'Daily total action budget reached'; END IF;
INSERT INTO public.outreach_action_events(account_id,contact_id,campaign_id,task_id,kind,owner_id) VALUES(_account,_contact,_campaign,_task,_kind,a.user_id) RETURNING id INTO eid;
UPDATE public.unipile_accounts SET next_action_at=now()+make_interval(secs=>(a.min_interval_minutes*60*(0.7+random()))) WHERE id=a.id;
RETURN eid; END $function$;