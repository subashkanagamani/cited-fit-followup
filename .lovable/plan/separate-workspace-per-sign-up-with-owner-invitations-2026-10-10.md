# Separate workspace per sign-up, with owner invitations

## What changes for users
- Every new sign-up gets its own empty workspace and becomes its Owner.
- Nobody sees another workspace's contacts, campaigns, inbox, lists, deals, settings or billing.
- Owners/admins invite teammates by email from Settings → Team. The invitee signs up or signs in through the invite link and joins that workspace (as Admin or Member), instead of getting a new one.
- Owners can change teammate roles, remove teammates and cancel pending invites.
- Existing accounts stay together in the current workspace (first account remains Owner).

## Steps
1. **Workspace on every record**: add a workspace link to all customer tables (contacts, companies, deals, tasks, lists, segments, notes, activities, campaigns, enrollments, sequence tasks, inbox, lead finder, templates, custom fields, automations, exclusions, scoring, privacy requests, outreach settings, LinkedIn/email/WhatsApp senders). Backfill existing rows to the current workspace; new rows get the active workspace automatically.
2. **Sign-up flow**: on new account, create workspace + Owner membership + blank workspace settings + unassigned billing record — unless the user is accepting an invite.
3. **Invitations**: invite table (email, role, token, expiry, status). Server-side create/revoke/accept with checks that the inviter is Owner/Admin and the accepting email matches. Invite email sent through the app's email sending; copyable invite link as fallback.
4. **Access rules**: replace every "owner/manager" rule with workspace-membership rules; roles become per-workspace (Owner/Admin/Member). Remove reliance on the old global role list for permissions.
5. **Backend jobs and RPCs**: LinkedIn runner, campaign launch/enroll, merge, scoring, automations, webhooks and lead finder all scoped to the record's workspace; connected LinkedIn accounts belong to a workspace.
6. **UI**: workspace name in header from the real membership; Settings → Team tab (members, roles, invites); `/invite/$token` accept page; onboarding shown to each new workspace owner.
7. **Verification**: two test accounts in separate workspaces confirm no cross-visibility; invite flow joins the right workspace; forged workspace IDs are rejected; role escalation blocked. Then remove test data.

## Technical notes
- `workspace_id uuid not null default public.current_workspace_id()` added additively (nullable → backfill → NOT NULL), legacy workspace `1111…`.
- `current_workspace_id()` SECURITY DEFINER reads the user's membership (single workspace per user for now; workspace switcher later).
- Policies: `is_saas_workspace_member(workspace_id)` for read, plus role helper `workspace_role(ws)` for manage/delete.
- `handle_new_user` extended: if a pending invite exists for the email it is not auto-joined; joining happens only via token accept.
- `outreach_settings` and `integrations` become per-workspace rows; platform LinkedIn credentials stay shared.
- Update `SAAS_ARCHITECTURE.md` gates and `AGENTS.md` rule to reflect that workspace creation is now enabled.
