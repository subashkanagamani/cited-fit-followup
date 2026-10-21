CREATE OR REPLACE FUNCTION public.fair_linkedin_candidates(_campaign uuid DEFAULT NULL) RETURNS SETOF public.linkedin_tasks LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
WITH available AS (
 SELECT t.*, coalesce((SELECT max(e.created_at) FROM public.outreach_action_events e WHERE e.account_id=t.sender_account_id AND e.campaign_id=t.campaign_id AND e.status IN ('reserved','sent','uncertain')), '-infinity'::timestamptz) AS campaign_turn,
 CASE WHEN t.action IN ('send_message','send_email','send_whatsapp') THEN 0
 WHEN (CASE WHEN t.action='view_profile' THEN 'view' ELSE 'invite' END) = (SELECT e.kind FROM public.outreach_action_events e WHERE e.account_id=t.sender_account_id AND e.status IN ('reserved','sent','uncertain') ORDER BY e.created_at DESC LIMIT 1) THEN 2 ELSE 1 END AS action_priority
 FROM public.linkedin_tasks t
 JOIN public.linkedin_campaigns c ON c.id=t.campaign_id
 JOIN public.saas_workspaces w ON w.id=t.workspace_id
 JOIN public.unipile_accounts a ON a.id=t.sender_account_id
 JOIN public.linkedin_enrollments n ON n.campaign_id=t.campaign_id AND n.contact_id=t.contact_id
 CROSS JOIN LATERAL (SELECT now() AT TIME ZONE c.timezone AS local_now) clock
 WHERE t.status='pending' AND t.automated AND t.due_at<=now() AND c.status='sent' AND w.status='active' AND (_campaign IS NULL OR t.campaign_id=_campaign)
 AND (NOT c.requires_approval OR c.approval_status='approved')
 AND (c.scheduled_start IS NULL OR c.scheduled_start<=now())
 AND extract(dow FROM clock.local_now)::integer=ANY(c.work_days) AND extract(hour FROM clock.local_now)>=c.start_hour AND extract(hour FROM clock.local_now)<c.end_hour
 AND NOT a.paused AND a.status='ok' AND (a.next_action_at IS NULL OR a.next_action_at<=now())
 AND NOT (a.vacation_start IS NOT NULL AND current_date BETWEEN a.vacation_start AND coalesce(a.vacation_end,a.vacation_start))
 AND n.status NOT IN ('stopped','paused') AND NOT (c.stop_on_reply AND n.replied_at IS NOT NULL)
 AND NOT EXISTS(SELECT 1 FROM public.linkedin_tasks p WHERE p.campaign_id=t.campaign_id AND p.contact_id=t.contact_id AND p.step_order<t.step_order AND p.status NOT IN ('done','skipped','not_taken'))
 AND (t.action='view_profile' AND t.condition<>'always' AND (n.connected_at IS NOT NULL OR n.replied_at IS NOT NULL)
 OR NOT EXISTS(SELECT 1 FROM public.linkedin_tasks p WHERE p.campaign_id=t.campaign_id AND p.contact_id=t.contact_id AND p.step_order=t.step_order-1 AND p.done_at + make_interval(days=>t.delay_days)>now()))
 AND (t.action<>'send_message' OR n.connected_at IS NOT NULL)
 AND (t.action NOT IN ('send_invitation','send_invitation_plain') OR NOT EXISTS(SELECT 1 FROM public.outreach_action_events e WHERE e.account_id=a.id AND e.contact_id=t.contact_id AND e.kind='view' AND e.status='sent' AND e.created_at>now()-interval '2 minutes'))
), eligible AS (
 SELECT available.*, row_number() OVER(PARTITION BY sender_account_id,campaign_id,action ORDER BY due_at,id) AS lane_position FROM available
), chosen AS (
 SELECT id,campaign_turn,action_priority,lane_position,due_at FROM eligible WHERE lane_position<=20 ORDER BY lane_position,campaign_turn,action_priority,due_at,id LIMIT 1000
)
SELECT t.* FROM chosen c JOIN public.linkedin_tasks t ON t.id=c.id ORDER BY c.lane_position,c.campaign_turn,c.action_priority,c.due_at,t.id;
$$;
REVOKE ALL ON FUNCTION public.fair_linkedin_candidates(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fair_linkedin_candidates(uuid) TO service_role;