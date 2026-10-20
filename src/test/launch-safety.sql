-- Isolated fixtures never commit and cannot be picked up by the live runner.
BEGIN;
SET LOCAL ROLE service_role;
DO $$
DECLARE ws uuid:=gen_random_uuid(); other_ws uuid:=gen_random_uuid(); mailbox uuid:=gen_random_uuid(); contact uuid:=gen_random_uuid(); other_contact uuid:=gen_random_uuid(); campaign uuid:=gen_random_uuid(); second_campaign uuid:=gen_random_uuid(); recipient uuid:=gen_random_uuid(); linkedin_one uuid:=gen_random_uuid(); linkedin_two uuid:=gen_random_uuid();
BEGIN
 INSERT INTO public.saas_workspaces(id,name,status) VALUES(ws,'Rollback safety test','active'),(other_ws,'Rollback isolation test','active');
 INSERT INTO public.contacts(id,workspace_id,first_name,email) VALUES(contact,ws,'Test','rollback@example.invalid'),(other_contact,other_ws,'Test','rollback@example.invalid');
 INSERT INTO public.email_campaigns(id,workspace_id,name) VALUES(campaign,ws,'Rollback marketing'),(second_campaign,ws,'Rollback queued');
 INSERT INTO public.campaign_recipients(id,workspace_id,campaign_id,contact_id,channel,address,status,unsubscribe_token_hash) VALUES(recipient,ws,campaign,contact,'email','rollback@example.invalid','sent',repeat('a',64));
 INSERT INTO public.campaign_recipients(workspace_id,campaign_id,contact_id,channel,address) VALUES(ws,second_campaign,contact,'email','rollback@example.invalid');
 IF public.unsubscribe_marketing_recipient(repeat('b',64)) THEN RAISE EXCEPTION 'Forged token accepted'; END IF;
 IF NOT public.unsubscribe_marketing_recipient(repeat('a',64)) THEN RAISE EXCEPTION 'Valid unsubscribe failed'; END IF;
 IF (SELECT email_opt_in FROM public.contacts WHERE id=contact) THEN RAISE EXCEPTION 'Consent not withdrawn'; END IF;
 IF NOT (SELECT email_opt_in FROM public.contacts WHERE id=other_contact) THEN RAISE EXCEPTION 'Unsubscribe crossed workspaces'; END IF;
 IF (SELECT status FROM public.campaign_recipients WHERE campaign_id=second_campaign)<>'skipped' THEN RAISE EXCEPTION 'Queued email not suppressed'; END IF;
 PERFORM public.unsubscribe_marketing_recipient(repeat('a',64));
 IF (SELECT count(*) FROM public.email_delivery_events WHERE recipient_id=recipient)<>1 THEN RAISE EXCEPTION 'Unsubscribe was not idempotent'; END IF;
 INSERT INTO public.mailboxes(id,workspace_id,user_id,unipile_account_id,email,daily_limit) VALUES(mailbox,ws,gen_random_uuid(),gen_random_uuid()::text,'rollback@example.invalid',1);
 IF NOT public.reserve_mailbox_send(mailbox,ws) THEN RAISE EXCEPTION 'First mailbox slot denied'; END IF;
 UPDATE public.mailboxes SET next_send_at=now()-interval '1 minute' WHERE id=mailbox;
 IF public.reserve_mailbox_send(mailbox,ws) THEN RAISE EXCEPTION 'Mailbox daily cap exceeded'; END IF;
 IF public.reserve_mailbox_send(mailbox,other_ws) THEN RAISE EXCEPTION 'Mailbox crossed workspace'; END IF;
 IF (SELECT sent_today FROM public.mailboxes WHERE id=mailbox)<>1 THEN RAISE EXCEPTION 'Mailbox counter incorrect'; END IF;
 INSERT INTO public.linkedin_campaigns(id,workspace_id,name,status) VALUES(linkedin_one,ws,'Rollback old queue','sent'),(linkedin_two,ws,'Rollback new queue','sent');
 INSERT INTO public.linkedin_tasks(workspace_id,campaign_id,contact_id,step_order,action,automated,due_at) SELECT ws,linkedin_one,NULL,1,'view_profile',true,now()-interval '1 day' FROM generate_series(1,1100);
 INSERT INTO public.linkedin_tasks(workspace_id,campaign_id,contact_id,step_order,action,automated) VALUES(ws,linkedin_two,NULL,1,'send_message',true);
 IF NOT EXISTS(SELECT 1 FROM public.fair_linkedin_candidates() WHERE campaign_id=linkedin_two) THEN RAISE EXCEPTION 'New campaign starved behind old backlog'; END IF;
END $$;
ROLLBACK;