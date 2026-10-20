ALTER TABLE public.linkedin_tasks ADD COLUMN provider_chat_id text;
CREATE INDEX linkedin_task_chat ON public.linkedin_tasks(provider_chat_id) WHERE provider_chat_id IS NOT NULL;
CREATE OR REPLACE FUNCTION public.fair_linkedin_candidates(_campaign uuid DEFAULT NULL) RETURNS SETOF public.linkedin_tasks LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
WITH eligible AS (
 SELECT t.*, row_number() OVER(PARTITION BY t.campaign_id,t.action ORDER BY t.due_at,t.id) AS lane_position,
 (SELECT max(d.done_at) FROM public.linkedin_tasks d WHERE d.campaign_id=t.campaign_id AND d.status='done' AND d.action=t.action) AS last_served
 FROM public.linkedin_tasks t JOIN public.linkedin_campaigns c ON c.id=t.campaign_id JOIN public.saas_workspaces w ON w.id=t.workspace_id
 WHERE t.status='pending' AND t.automated AND t.due_at<=now() AND c.status='sent' AND w.status='active' AND (_campaign IS NULL OR t.campaign_id=_campaign)
 AND NOT EXISTS(SELECT 1 FROM public.linkedin_tasks p WHERE p.campaign_id=t.campaign_id AND p.contact_id=t.contact_id AND p.step_order<t.step_order AND p.status NOT IN('done','skipped','not_taken'))
), chosen AS (SELECT id FROM eligible WHERE lane_position<=20 ORDER BY lane_position,last_served NULLS FIRST,due_at,id LIMIT 1000)
SELECT t.* FROM chosen c JOIN public.linkedin_tasks t ON t.id=c.id ORDER BY (SELECT lane_position FROM eligible e WHERE e.id=t.id),(SELECT last_served FROM eligible e WHERE e.id=t.id) NULLS FIRST,t.due_at,t.id;
$$;
REVOKE ALL ON FUNCTION public.fair_linkedin_candidates(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fair_linkedin_candidates(uuid) TO service_role;