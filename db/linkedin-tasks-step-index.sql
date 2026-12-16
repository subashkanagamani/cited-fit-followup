-- The runner's task picker (fair_linkedin_candidates) checks each pending task's earlier steps for the same
-- lead in the same campaign. Without an index on (campaign_id, contact_id) those checks scan the whole table
-- once per pending task; with ~3,800 pending tasks the query passed the 8 s API timeout and the runner sent nothing.
create index if not exists linkedin_tasks_campaign_contact_step_idx
  on public.linkedin_tasks (campaign_id, contact_id, step_order) include (status, done_at);
-- Pending-task lookups by sender (picker, run-out estimates, invite pauses).
create index if not exists linkedin_tasks_sender_pending_idx
  on public.linkedin_tasks (sender_account_id, action, due_at) where status = 'pending';
analyze public.linkedin_tasks;
