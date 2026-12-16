-- Snapshot of the live LinkedIn queue schema (read-only export)
-- Taken: 2026-12-16 12:57:43 UTC
-- No secret literals were found in these definitions, so nothing was redacted.

-- ============================================================
-- 1) Functions (pg_get_functiondef)
-- ============================================================

CREATE OR REPLACE FUNCTION public.fair_linkedin_candidates(_campaign uuid DEFAULT NULL::uuid)
 RETURNS SETOF linkedin_tasks
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
 WHERE t.status='pending' AND t.automated AND t.due_at<=now() AND c.status='sent' AND w.status='active' AND NOT w.agency_paused AND w.archived_at IS NULL AND (c.project_id IS NULL OR EXISTS(SELECT 1 FROM public.client_projects p WHERE p.id=c.project_id AND p.workspace_id=c.workspace_id AND p.status NOT IN ('archived','failed'))) AND (_campaign IS NULL OR t.campaign_id=_campaign)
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
$function$
;

CREATE OR REPLACE FUNCTION public.acquire_linkedin_lease(_token uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ DECLARE n integer; BEGIN INSERT INTO public.linkedin_runner_leases(name,token,expires_at) VALUES('runner',_token,now()+interval '5 minutes') ON CONFLICT(name) DO UPDATE SET token=excluded.token,expires_at=excluded.expires_at WHERE linkedin_runner_leases.expires_at < now(); GET DIAGNOSTICS n=ROW_COUNT; RETURN n=1; END $function$
;

-- ============================================================
-- 2) Tables and indexes
-- ============================================================

CREATE TABLE public.linkedin_tasks (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  campaign_id uuid NOT NULL,
  contact_id uuid,
  step_order integer NOT NULL,
  action text NOT NULL,
  message text DEFAULT ''::text NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  due_at timestamp with time zone DEFAULT now() NOT NULL,
  done_at timestamp with time zone,
  owner_id uuid DEFAULT auth.uid(),
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  error text,
  attempts integer DEFAULT 0 NOT NULL,
  automated boolean DEFAULT false NOT NULL,
  sender_account_id uuid,
  delay_days integer DEFAULT 0 NOT NULL,
  condition text DEFAULT 'always'::text NOT NULL,
  profile_viewed_at timestamp with time zone,
  branch_true integer,
  branch_false integer,
  alternate_message text DEFAULT ''::text NOT NULL,
  variant text DEFAULT 'A'::text NOT NULL,
  provider_result_id text,
  workspace_id uuid DEFAULT current_workspace_id() NOT NULL,
  provider_chat_id text
);

CREATE INDEX linkedin_task_chat ON public.linkedin_tasks USING btree (provider_chat_id) WHERE (provider_chat_id IS NOT NULL);
CREATE INDEX linkedin_tasks_campaign_contact_step_idx ON public.linkedin_tasks USING btree (campaign_id, contact_id, step_order) INCLUDE (status, done_at);
CREATE UNIQUE INDEX linkedin_tasks_pkey ON public.linkedin_tasks USING btree (id);
CREATE INDEX linkedin_tasks_sender_pending_idx ON public.linkedin_tasks USING btree (sender_account_id, action, due_at) WHERE (status = 'pending'::text);
CREATE INDEX linkedin_tasks_workspace_id_idx ON public.linkedin_tasks USING btree (workspace_id);

CREATE TABLE public.linkedin_campaigns (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  name text NOT NULL,
  message text DEFAULT ''::text NOT NULL,
  list_id uuid,
  status text DEFAULT 'draft'::text NOT NULL,
  requests_sent integer DEFAULT 0 NOT NULL,
  connected integer DEFAULT 0 NOT NULL,
  replies integer DEFAULT 0 NOT NULL,
  owner_id uuid DEFAULT auth.uid(),
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  steps text[] DEFAULT '{view_profile,send_invitation,send_message}'::text[] NOT NULL,
  step_gap_days integer DEFAULT 2 NOT NULL,
  automated boolean DEFAULT false NOT NULL,
  sender_account_id uuid,
  timezone text DEFAULT 'UTC'::text NOT NULL,
  work_days integer[] DEFAULT '{1,2,3,4,5}'::integer[] NOT NULL,
  start_hour integer DEFAULT 9 NOT NULL,
  end_hour integer DEFAULT 17 NOT NULL,
  stop_on_reply boolean DEFAULT true NOT NULL,
  skip_duplicates boolean DEFAULT true NOT NULL,
  scheduled_start timestamp with time zone,
  requires_approval boolean DEFAULT false NOT NULL,
  approval_status text DEFAULT 'not_required'::text NOT NULL,
  approved_by uuid,
  goal text DEFAULT 'reply'::text NOT NULL,
  experiment_enabled boolean DEFAULT false NOT NULL,
  workspace_id uuid DEFAULT current_workspace_id() NOT NULL,
  lead_filters jsonb DEFAULT '{"team_duplicates": true}'::jsonb NOT NULL,
  project_id uuid,
  ai_brief jsonb DEFAULT '{}'::jsonb NOT NULL
);

CREATE UNIQUE INDEX linkedin_campaigns_pkey ON public.linkedin_campaigns USING btree (id);
CREATE INDEX linkedin_campaigns_workspace_id_idx ON public.linkedin_campaigns USING btree (workspace_id);

CREATE TABLE public.linkedin_enrollments (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  campaign_id uuid NOT NULL,
  contact_id uuid NOT NULL,
  sender_account_id uuid,
  status text DEFAULT 'active'::text NOT NULL,
  connected_at timestamp with time zone,
  replied_at timestamp with time zone,
  owner_id uuid DEFAULT auth.uid(),
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  variant text DEFAULT 'A'::text NOT NULL,
  outcome text DEFAULT 'unqualified'::text NOT NULL,
  workspace_id uuid DEFAULT current_workspace_id() NOT NULL
);

CREATE UNIQUE INDEX linkedin_enrollments_campaign_id_contact_id_key ON public.linkedin_enrollments USING btree (campaign_id, contact_id);
CREATE UNIQUE INDEX linkedin_enrollments_pkey ON public.linkedin_enrollments USING btree (id);
CREATE INDEX linkedin_enrollments_workspace_id_idx ON public.linkedin_enrollments USING btree (workspace_id);

CREATE TABLE public.unipile_accounts (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  unipile_account_id text NOT NULL,
  name text,
  status text DEFAULT 'ok'::text NOT NULL,
  daily_invites integer DEFAULT 20 NOT NULL,
  daily_views integer DEFAULT 60 NOT NULL,
  daily_messages integer DEFAULT 50 NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  paused boolean DEFAULT false NOT NULL,
  min_interval_minutes integer DEFAULT 2 NOT NULL,
  next_action_at timestamp with time zone,
  last_error text,
  last_checked_at timestamp with time zone,
  vacation_start date,
  vacation_end date,
  ramp_started_at date DEFAULT CURRENT_DATE,
  ramp_days integer DEFAULT 14 NOT NULL,
  workspace_id uuid DEFAULT current_workspace_id() NOT NULL,
  weekly_invites integer DEFAULT 100 NOT NULL,
  invites_paused_until timestamp with time zone,
  invites_pause_reason text
);

CREATE UNIQUE INDEX unipile_accounts_pkey ON public.unipile_accounts USING btree (id);
CREATE UNIQUE INDEX unipile_accounts_unipile_account_id_key ON public.unipile_accounts USING btree (unipile_account_id);
CREATE INDEX unipile_accounts_workspace_id_idx ON public.unipile_accounts USING btree (workspace_id);

CREATE TABLE public.outreach_action_events (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  account_id uuid,
  contact_id uuid,
  campaign_id uuid,
  task_id uuid,
  kind text NOT NULL,
  status text DEFAULT 'reserved'::text NOT NULL,
  provider_id text,
  error text,
  owner_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  workspace_id uuid DEFAULT current_workspace_id() NOT NULL
);

CREATE UNIQUE INDEX outreach_action_events_pkey ON public.outreach_action_events USING btree (id);
CREATE INDEX outreach_action_events_workspace_id_idx ON public.outreach_action_events USING btree (workspace_id);

CREATE TABLE public.saas_workspaces (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  name text DEFAULT 'RevoLogic workspace'::text NOT NULL,
  status text DEFAULT 'setup'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  access_mode text DEFAULT 'plan'::text NOT NULL,
  plan_override text,
  company_domain text,
  agency_id uuid,
  client_details jsonb DEFAULT '{}'::jsonb NOT NULL,
  archived_at timestamp with time zone,
  agency_paused boolean DEFAULT false NOT NULL,
  limit_overrides jsonb DEFAULT '{}'::jsonb NOT NULL,
  trial_ends_at timestamp with time zone,
  admin_note text
);

CREATE UNIQUE INDEX saas_company_domain_unique ON public.saas_workspaces USING btree (company_domain) WHERE (company_domain IS NOT NULL);
CREATE UNIQUE INDEX saas_workspaces_pkey ON public.saas_workspaces USING btree (id);

CREATE TABLE public.client_projects (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  workspace_id uuid DEFAULT current_workspace_id() NOT NULL,
  name text NOT NULL,
  website text DEFAULT ''::text NOT NULL,
  status text DEFAULT 'draft'::text NOT NULL,
  profile jsonb DEFAULT '{}'::jsonb NOT NULL,
  competitors text[] DEFAULT '{}'::text[] NOT NULL,
  booking_url text DEFAULT ''::text NOT NULL,
  reply_cc text[] DEFAULT '{}'::text[] NOT NULL,
  personas jsonb DEFAULT '[]'::jsonb NOT NULL,
  defaults jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_by uuid DEFAULT auth.uid() NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  offering_sources jsonb DEFAULT '[]'::jsonb NOT NULL,
  offering_learned_at timestamp with time zone
);

CREATE UNIQUE INDEX client_projects_id_workspace_id_key ON public.client_projects USING btree (id, workspace_id);
CREATE UNIQUE INDEX client_projects_pkey ON public.client_projects USING btree (id);
CREATE INDEX client_projects_workspace ON public.client_projects USING btree (workspace_id, status);

-- ============================================================
-- 3) Counts at snapshot time
-- ============================================================
-- Row counts:
--   linkedin_tasks: 5898
--   linkedin_campaigns: 9
--   linkedin_enrollments: 1966
--   unipile_accounts: 3
--   outreach_action_events: 1489
--   saas_workspaces: 4
--   client_projects: 0
--
-- linkedin_tasks by status:
--   pending: 3845
--   done: 2021
--   skipped: 25
--   failed: 7
--
-- linkedin_tasks by action:
--   view_profile: 3932
--   send_invitation: 1966
--
-- Number of unipile_accounts: 3
