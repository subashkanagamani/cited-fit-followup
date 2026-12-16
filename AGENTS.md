<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->


## Architecture
- Uploaded-lead AI outreach reuses CRM import and caller-owned saved drafts; approved per-recipient content is embedded in paused email/draft LinkedIn sequence steps and resolved fail-closed by existing runners, so generation cannot send or leak another lead's message.
- Read src/AGENTS.md before changing files under src; it holds the existing CRM architecture rules.
- Signup creates a profile only; authenticated onboarding atomically claims a normalized company domain and creates a workspace, while duplicate claims require verified email-matched invitations. Existing memberships remain intact.
- Persist active workspace selection through a membership-validated RPC; cancel queries and clear protected caches on switch to avoid stale tenant data.
- Email callbacks verify Svix signatures and deduplicate event IDs; suppress bounced/complained contacts before further sends.
- Platform administrators use a separate service-managed role table; verify its role server-side before privileged operations.
- Public pages share navigation and metadata helpers; pricing uses the existing minor-unit catalog.
- Marketing emails include recipient-bound hashed unsubscribe tokens; public GET confirms and POST withdraws workspace-scoped consent to prevent link scanners opting users out.
- Mailbox slots reserve atomically in a service-only RPC before dispatch; missing reply verification pauses follow-ups to prevent unsafe sends.
- LinkedIn runner: each run gives every due LinkedIn account its own queue and one action (accounts in parallel, least-recent first, 20 s budget); spacing and limits are per account, never per workspace. LinkedIn due candidates filter sending readiness before lane limits; persisted per-account campaign turns mix actions with message priority within each turn. Chat-linked or unambiguous outbound evidence (a sent message, else an accepted connection request) alone earns reply credit; a reply stops the lead in every workspace LinkedIn campaign that stops on reply.
- Search history stores caller-owned filters in the active workspace; reports count distinct recipient events and preserve selected metrics on save.
- Agency association never grants workspace access; client creation uses the existing plan/onboarding primitives, and project links use composite workspace foreign keys to prevent cross-tenant assignments.
- Project knowledge is approved workspace-scoped data; draft generation resolves it server-side and project selection cannot override recipient consent or activate campaigns.
- Project files stay in private workspace/project paths and are parsed client-side into reviewable text, so document libraries never enter the server runtime.
- Estimated-cost reservations and control edits share a workspace lock; missing rates fail closed under configured caps, and mailbox project assignments cannot bypass sequence budgets.
- Agency invitations verify the recipient email and both inviter roles before granting only the explicitly invited client; association alone never grants client membership.
- Email inbox sync reads enrolled provider threads only; actual sender-matched replies stop follow-ups, drafts use approved project facts, and manual sends atomically reserve costs/caps and reject stale or uncertain dispatches to avoid duplicate or cross-tenant outreach.
- Campaign review is explicitly opted in, revisioned and fingerprinted; runners and database dispatch guards reject pending or changed copy without starting campaigns, preserving existing campaigns by default.
- New mailbox cold safeguards use persisted setup records and atomic workspace/domain reservations; legacy mailboxes retain their settings until explicitly reviewed.
- Agency reports require both agency membership and workspace reporting permissions; notification events retain sender-owner visibility, per-user read receipts and workspace-specific preferences to prevent cross-client disclosure.
- Scheduled workspace reports are owner-configured, opt-in, workspace-only snapshots; period/recipient keys, atomic claims, authorization rechecks and provider idempotency prevent duplicate or revoked deliveries, and uncertain receipts never auto-retry.
- Uploaded lead imports persist caller-owned review rows; bounded atomic commit RPCs normalize workspace-wide identities under a shared lock, preserve existing consent and never enroll campaigns.
- Shared pipeline updates use revisioned workspace-validated RPCs and append-only attributed history; inbox review records only shared stages and next steps, not private conversation text.
- Agency integration preparation accepts only nonsensitive mappings and remains database-enforced inactive; setup previews are not provider authorization, deployed connectors or issued API credentials.
- Auxiliary channel steps reserve estimated costs at their operation-owning call sites; manual WhatsApp replies and own-address mailbox tests use atomic, service-only request-key reservations to prevent replay and bypassed caps.
- Research-first uploaded outreach uses caller-owned durable phased jobs, service-only exclusive leases, cited public sources and qualified reviewed copy; interrupted calls require review, and campaign handoff rechecks persisted recipient/copy approval to prevent leaks or unreviewed sending.

- Rule: anything outside services or recipients use (LinkedIn update hooks, unsubscribe links, tracking snippet) points at `src/lib/public-url.ts`; a remix only needs that one value changed.
- Scheduled job routes (LinkedIn runner, reports, cron lead research) finish in the background after replying, so scheduler hang-ups cannot interrupt sends mid-bookkeeping.
- LinkedIn "weekly invitation limit" refusals (cannot_resend_yet / limit on an invite) pause only that account's new requests for 7 days via `invites_paused_until`, enforced in the runner and the reservation RPC; refused requests requeue rather than fail, and withdrawals, views and messages continue.
- LinkedIn inbox eligibility uses confirmed sent campaign invitation events for the same sender and exact attendee identities; both inbox views reuse this server filter and cached latest-message previews so direct-account chats are excluded.
- A prospect's stage is derived, never stored: `src/lib/prospect-stage.ts` (rule) and `src/lib/outreach-board.ts` (one cached read) feed Prospects, Pipeline, Inbox, Campaigns and Reports, so stages cannot drift from campaign activity; Inbox outcomes write through `markConversationOutcome`.
- "Needs reply" lives in `needsReply` (`src/lib/unified-inbox.ts`); counts use the saved list in `src/lib/inbox-queries.ts` and the Inbox shows it first, then refreshes, so Home, the menu badge and the Inbox agree and load fast.
- Pages render `PageHeader` (title + one primary action, then tabs, then filters); the layout renders no tabs, Settings pages share the single `SettingsNav`, and dates go through `src/lib/dates.ts`.
- Old page addresses stay as redirect-only route files; link only to /home, /prospects, /pipeline and /reports.
- Owner decisions of 4 Dec 2026 (supersede earlier ones): Automations sits in the Settings menu, not under Campaigns; Pipeline is one board with the stages Contacted → Connected → Replied → Interested → Meeting → Won, and Deals / the old stage list stay out of the menu.
- Enrollment `outcome` starts as `unqualified` (no outcome yet); only `lost` or a not-interested conversation is a lost prospect.
- `src/lib/sending-limits.ts` mirrors the database limiter (UTC day, weekend/warm-up cuts) and `src/lib/task-due.ts` the Tasks rule; screens use them so counts match what is enforced.
- Browser reads that can pass 1,000 rows page through `all()` in `src/lib/outreach-board.ts`; dispatch markers and error-free pauses raise no notification.
- Newsletters send through the platform email service from workspace-verified domains; several domains and senders live in the resend integration config, whose top-level from_* fields mirror the default sender, and `src/lib/sender-choice.ts` picks a campaign's sender (design.settings.from_email) only when its domain is verified. Sequences keep sending 1:1 from connected mailboxes.
- Plan limits are enforced where items are added: LinkedIn accounts (unipileConnectStart), mailboxes (saveMailbox/connect), sending domains (addSenderDomain) via `src/lib/plan-limits.server.ts` → workspace_plan_limit; campaigns/imports by the enforce_plan_limits trigger. Public platform settings are read only through get_public_platform_settings().
- Internal people database (platform admins only): people_db + people_db_sources are service-role tables; `src/lib/people-db.functions.ts` checks is_platform_admin first. Google Sheets sync in 5,000-row ranges through the public CSV export (people-sync job, daily re-sync, stale rows removed per run); uploads are parsed in the browser and sent in 1,000-row batches. People dedupe by LinkedIn URL, then email, then name+company. Find people saves into the current workspace's contacts with source 'people_database'. Search runs in the service-only search_people_db RPC (include/exclude lists, trigram indexes, count capped at 10,000); "not connected to" uses linkedin_connections, synced per opted-in Unipile account (linkedin_connection_syncs, daily, inside the people-sync job). Sheet sources may cover several tabs (mapping._tabs/_allTabs), columns matched by name.
- "Leads left" per LinkedIn account (`src/lib/lead-runway.functions.ts`, shown on the LinkedIn accounts cards) counts pending/paused invitation tasks of running campaigns and projects the run-out day with `src/lib/lead-runway.ts`, which applies the same daily/weekly/weekend/warm-up/pause rules as the sender.
- LinkedIn enrichment is piggy-backed only: after a campaign profile visit (view or invite-time fetch) `fillMissingFromProfile` fills empty title/headline/city/country/company from that same response; it never overwrites values, never makes its own LinkedIn request, and never blocks sending.
- Website chat (AI chatbot customers embed): settings/knowledge in chat_widgets/chat_sources/chat_chunks (pgvector + full text, hybrid `chat_match_chunks`), conversations in chat_conversations/chat_messages (members read via RLS; all writes server-side). Public widget + API at `/api/public/chat/$op` (widget script from `src/lib/chat-widget-script.ts`, shadow DOM; conversations bound to a hashed visitor secret; per-IP and monthly AI caps; allowed-domain check). Engine in `src/lib/chat-bot.server.ts`: answers only from knowledge with sources, structured actions (collect_lead / offer_meeting / handoff), leads upserted into contacts (source 'website_chat', never overwriting), handoff only in configured team hours. Website crawls run inside the people-sync minute job (weekly re-sync, private hosts blocked). Team UI: Settings → Website chat, Inbox → Website chats (/chats).
