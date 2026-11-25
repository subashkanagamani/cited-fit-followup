CREATE FUNCTION public.email_reply_state_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
 IF NEW.last_inbound_at<OLD.last_inbound_at THEN NEW.last_inbound_at:=OLD.last_inbound_at; NEW.preview:=OLD.preview; END IF;
 IF NEW.last_inbound_at>OLD.last_inbound_at THEN NEW.draft:=''; NEW.draft_inbound_at:=NULL; END IF;
 IF NEW.classification IS DISTINCT FROM OLD.classification AND NEW.classification IN ('unsubscribe','bounce') THEN UPDATE public.contacts SET email_opt_in=false,do_not_contact=CASE WHEN NEW.classification='unsubscribe' THEN true ELSE do_not_contact END WHERE id=NEW.contact_id AND workspace_id=NEW.workspace_id; END IF;
 RETURN NEW; END $$;
CREATE TRIGGER email_reply_state_guard BEFORE UPDATE ON public.email_reply_threads FOR EACH ROW EXECUTE FUNCTION public.email_reply_state_guard();
CREATE FUNCTION public.email_inbound_evidence() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ DECLARE t public.email_reply_threads; recipient text; BEGIN
 IF NEW.direction<>'inbound' OR NEW.status<>'received' THEN RETURN NEW; END IF;
 SELECT * INTO t FROM public.email_reply_threads WHERE id=NEW.thread_id AND workspace_id=NEW.workspace_id;
 SELECT lower(trim(email)) INTO recipient FROM public.contacts WHERE id=t.contact_id AND workspace_id=t.workspace_id;
 IF recipient IS NULL OR lower(trim(NEW.sender_email)) IS DISTINCT FROM recipient THEN RAISE EXCEPTION 'Inbound sender does not match enrolled lead'; END IF;
 UPDATE public.email_reply_threads SET last_inbound_at=greatest(last_inbound_at,NEW.message_at),preview=CASE WHEN NEW.message_at>=last_inbound_at THEN left(NEW.body,160) ELSE preview END WHERE id=t.id;
 UPDATE public.email_sequence_enrollments SET status='replied',replied_at=greatest(coalesce(replied_at,NEW.message_at),NEW.message_at) WHERE workspace_id=t.workspace_id AND contact_id=t.contact_id AND status IN ('active','waiting_task','completed','paused','failed');
 UPDATE public.linkedin_tasks SET status='skipped',error='Email reply received — follow-up stopped' WHERE workspace_id=t.workspace_id AND contact_id=t.contact_id AND status='pending';
 RETURN NEW; END $$;
CREATE TRIGGER email_inbound_evidence AFTER INSERT ON public.email_reply_messages FOR EACH ROW EXECUTE FUNCTION public.email_inbound_evidence();