ALTER TABLE public.campaign_recipients ADD COLUMN unsubscribe_token_hash text;
CREATE UNIQUE INDEX campaign_unsubscribe_token ON public.campaign_recipients(unsubscribe_token_hash) WHERE unsubscribe_token_hash IS NOT NULL;
CREATE OR REPLACE FUNCTION public.unsubscribe_marketing_recipient(_hash text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.campaign_recipients;
BEGIN
 SELECT * INTO r FROM public.campaign_recipients WHERE unsubscribe_token_hash=_hash AND channel='email';
 IF NOT FOUND THEN RETURN false; END IF;
 UPDATE public.contacts SET email_opt_in=false WHERE workspace_id=r.workspace_id AND (id=r.contact_id OR lower(trim(email))=lower(trim(r.address)));
 UPDATE public.campaign_recipients SET status='skipped',error='Unsubscribed',updated_at=now() WHERE workspace_id=r.workspace_id AND channel='email' AND lower(trim(address))=lower(trim(r.address)) AND status='queued';
 INSERT INTO public.email_delivery_events(id,workspace_id,recipient_id,kind,occurred_at) VALUES('unsubscribe:'||r.id::text,r.workspace_id,r.id,'email.unsubscribed',now()) ON CONFLICT DO NOTHING;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.unsubscribe_marketing_recipient(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.unsubscribe_marketing_recipient(text) TO service_role;
CREATE OR REPLACE FUNCTION public.reserve_mailbox_send(_mailbox uuid,_workspace uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE m public.mailboxes; n integer; today date := (now() AT TIME ZONE 'UTC')::date;
BEGIN
 SELECT * INTO m FROM public.mailboxes WHERE id=_mailbox AND workspace_id=_workspace FOR UPDATE;
 IF NOT FOUND OR m.paused OR m.status<>'ok' OR m.next_send_at>now() OR NOT EXISTS(SELECT 1 FROM public.saas_workspaces WHERE id=_workspace AND status='active') THEN RETURN false; END IF;
 n:=CASE WHEN m.sent_day=today THEN m.sent_today ELSE 0 END;
 IF n>=m.daily_limit THEN RETURN false; END IF;
 UPDATE public.mailboxes SET sent_day=today,sent_today=n+1,next_send_at=now()+make_interval(mins=>m.min_gap_minutes),updated_at=now() WHERE id=m.id;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.reserve_mailbox_send(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_mailbox_send(uuid,uuid) TO service_role;
CREATE TABLE public.people_search_history(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace_id uuid NOT NULL DEFAULT public.current_workspace_id(),user_id uuid NOT NULL DEFAULT auth.uid(),account_id uuid NOT NULL,config jsonb NOT NULL,label text NOT NULL,result_count integer,created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT,INSERT,DELETE ON public.people_search_history TO authenticated;
GRANT ALL ON public.people_search_history TO service_role;
ALTER TABLE public.people_search_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_search_history ON public.people_search_history FOR ALL TO authenticated USING(user_id=auth.uid() AND workspace_id=public.current_workspace_id() AND public.is_saas_workspace_member(workspace_id)) WITH CHECK(user_id=auth.uid() AND workspace_id=public.current_workspace_id() AND public.is_saas_workspace_member(workspace_id));
CREATE TRIGGER aa_workspace_guard BEFORE INSERT OR UPDATE OR DELETE ON public.people_search_history FOR EACH ROW EXECUTE FUNCTION public.workspace_guard();