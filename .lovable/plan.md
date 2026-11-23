# SaaS agency-tools rollout

## Goal
Extend RevoLogic into agency → client workspace → project → campaign. Preserve existing users, memberships, leads, messages, accounts and sending history.

All 21 modules are covered across releases. A feature is complete only after its records, permissions, jobs and workflow pass checks—not merely when an integration card exists.

## Confirmed scope
- **Keep the SaaS:** preserve public signup, billing and plan entitlements; add agency tools alongside them. Do not impose internal-only SSO or unlock paid features globally.
- **Uploaded leads only:** omit prospect discovery, company/people search, lookalikes and search refill. Apply enrichment, verification and scoring only to supplied leads; providers require authorization and approved costs.
- Defaults: one client per workspace; existing direct-mailbox sending; AI replies drafted for approval; opens off for new cold-email campaigns; client portal read-only; no shared mailbox allocation until an administrator explicitly grants it.
- Existing active campaigns retain their account limits and settings. No bulk restart, automatic enrollment, mailbox purchase or real outreach during implementation checks.

## Reuse and gaps
Reuse CRM/imports, website learning, AI drafts, sequences, account pacing, domain setup, inbox, reports and admin screens. Missing foundations: projects, email inbox, agency suppression, monetary budgets and provisioning. Reply checks are not inbox sync; usage counts are not costs.

## Release 1 — client foundations and safety

### M1: users, workspaces and access
- Preserve public access and add agency staff invitations/deactivation without deleting work.
- Permit authorized staff to create client workspaces independently of their own company domain; retain verified invitation checks and tenant separation.
- Enforce Owner, Manager, Member, Viewer and Client guest permissions server-side according to the document, including export and sender-management restrictions.
- Add client details, timezone, searched/pinned workspace selection, ownership transfer and archive/restore. Archiving blocks every sending path; restoring does not silently restart campaigns.

### M2: projects and company knowledge
- Add projects within each workspace: domain analysis or the three-question no-website path, profile, competitors, reply facts, documents, booking link, CC and sender personas.
- Attach existing campaigns and mailbox assignments through additive project links; preserve their original IDs/history.
- Add managed files up to 25 MB with tenant-protected access; ground copy and reply drafts in the selected project facts and documents.

### M14 and M18: compliance and hard cost controls
- Add workspace and agency-scoped DNC for emails, LinkedIn identities and domains; enforce at import and dispatch. Never expose another SaaS customer's suppression data.
- Add legal sender information, opt-out handling and identity-verified erasure that retains only a non-contactable suppression fingerprint.
- Add provider cost rates and an immutable event ledger, daily/monthly workspace/project/campaign caps, chargeback exports and audited kill switches.
- Atomically reserve cost before every billable call, then settle actual cost or conservatively retain uncertain reservations. Missing required rates block new billable operations instead of appearing free.

**Gate:** create client/project → save facts → import → review draft; verify budget/suppression blocks and isolation.

## Release 2 — complete outreach engine

### M3–M6: campaign builder, sourcing, verification and review
- Add editable ICP briefs, geography/size/role exclusions, channel choices, project defaults with explicit overrides, approval requirements and campaign budgets.
- Extend imports to 30,000 rows using staged batches, auto-mapping, normalized deduplication and downloadable per-row outcomes; approve/remove/block and move/re-verify selected leads.
- Score uploaded companies 0–5 with reasons; flag competitor/role mismatches and retain import source/cost logs. Replenishment uses additional uploads, not discovery.
- Add provider-backed email finding/verification with verified/risky/invalid/catch-all states, freemail/role flags and pre-send freshness rules. Never present syntax checks as external verification.

### M7–M10: copy, scheduling, infrastructure and LinkedIn
- Add instruction/my-copy modes, variables/spintax, lead-specific AI lines, previews, languages, weighted variants and reply-rate comparisons; validate unresolved variables and content before dispatch.
- Add configurable follow-ups, thread-safe replies, recipient-local windows/country days, project mailbox rotation, mailbox/domain ramp limits and explanatory send-state reasons.
- Default new cold-email infrastructure to 25 sends/mailbox/day and 125/domain/day; auto-pause above 3% bounces or 0.1% complaints. Block cold sending from the client's primary domain. Existing campaigns require reviewed migration of settings.
- Connect domain/DNS, mailbox provisioning, warmup and placement/blacklist providers only after authorization; show their actual status and costs, not simulated success.
- Preserve LinkedIn visit-before-invite, account daily/weekly limits, shared campaign fairness, working windows, reply stops and uncertain-send review; integrate project/cost/suppression guards without weakening them.
- Add multichannel fallback for unusable emails while preventing duplicate simultaneous enrollment.

**Gate:** review → schedule → reserve → record delivery → stop on reply in a sandbox; live sends need approval.

## Release 3 — unified inbox and hot-lead operations

### M11–M13: inbox, AI replies and pipeline
- Normalize Gmail/Outlook/IMAP ingestion into tenant-scoped conversations and messages, linked to the correct lead, campaign, mailbox and provider thread. Keep LinkedIn alongside email with channel/campaign/status/owner/search filters.
- Add full threads, inline replies from the original sender, permitted attachments/CC, contact/history side panel, assignment and membership-filtered cross-workspace views.
- Classify hot, later, negative, OOO, referral, unsubscribe, bounce and automated replies from actual content; detect return dates with review fallback rather than unconditional fixed snoozes.
- Add grounded draft replies, manager-enabled delayed auto-replies, cancellation on new inbound/status change, and a single nudge after two working days. Unsupported or uncertain answers remain drafts.
- Add Hot/Demo/Won/Lost/Unqualified and custom pipeline stages, attributed shared notes, qualifying-reply evidence, next steps and calendar-confirmed meetings. Referrals require review before new lead enrollment.

**Gate:** inbound → inbox → stopped follow-ups → grounded draft → hot lead; verify isolation and sync latency.

## Release 4 — agency operations and integrations

### M15–M21
- **Autopilot:** campaign activity logs, uploaded-pool alerts, budget suggestions, variant retirement proposals and weekly recommendations; changes require opt-in and respect caps.
- **Analytics:** workspace/campaign funnels, first-touch versus follow-up results, agency/owner comparisons, actual costs and deliverability; branded reports, scheduled delivery and read-only client links.
- **Integrations:** workspace-authorized HubSpot first, other CRM adapters next, Slack hot-lead alerts, HMAC-signed outbound webhooks with retries/delivery history, calendar event verification and Zapier/Make/n8n interoperability.
- **Cost operations:** real provider balances where supported, low-credit alerts, markup-based monthly chargeback reports; no fabricated balances or payment activation.
- **Notifications:** hot-lead/blocked-campaign alerts, daily digests and per-user/per-workspace preferences.
- **Administration:** cross-client inventory, role-controlled provider settings, global defaults, queue/provider health, audited access changes and retention jobs.
- **Internal API/AI access:** narrowly scoped, revocable credentials, workspace authorization, quotas, idempotency, audit records and optional MCP tools. AI tools cannot bypass human approval or sending safeguards.
- Add safe workspace templates and an optional read-only client portal after access tests pass.

**Gate:** five client workspaces show isolated results and accurate costs; report, webhook and notification jobs survive retries without duplicates.

## Technical approach
- Keep TanStack Start/React and the current design system; do not replace the framework.
- Add tenant-scoped schema with restrictive RLS, grants and tenant-link guards. Reuse protected membership/admin roles.
- Use authenticated server functions, verified callback signatures and encrypted credentials.
- Persist job leases, idempotency keys, bounded batches, retry/backoff and dead-letter review. No browser-dependent scheduling.
- Cover every sender/manual reply/agent with atomic budget and dispatch reservations. Preserve workspace cache protections and add route metadata.

## External prerequisites and launch checks
- Agency invitation delivery and authorized enrichment/verification providers with approved cost rates.
- Authorized domain/DNS, provisioning, warmup and mailbox reply-sync services where required.
- CRM, Slack and calendar connections; report recipient/schedule and client branding.
- Approved consenting recipients for live delivery/reply tests. Never use customer leads as test recipients.
- Check hosted backup/retention settings and test restore.
- Test tenant/agency isolation, role permissions, concurrent caps, duplicate dispatch, callback replay, OOO, opt-out and content blocks; verify signed-in save/reopen and desktop/mobile layouts.
- Load-test 50 workspaces/1,000 mailboxes/25,000 daily emails and measure latency before claiming guarantees.

## Delivery reporting
Track each module as verified or blocked with a named prerequisite. Publication and live provider activation are separate gates; do not claim full completion with unverified integrations.