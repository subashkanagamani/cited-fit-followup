# Internal outbound platform — uploaded build plan

# UX fix plan (uploaded 4 Dec 2026) + violet rebrand
- [x] Violet palette, Manrope, Spark logo and tab icon across the site.
- [x] Phase 1: one definition for outreach totals with the period shown; % changes hidden on small bases; LinkedIn/email status read from real connected accounts; setup guide ticks on real events and hides when done; alerts grouped per cause per day; plain-language activity; ₹ default.
- [x] Phase 2: flat 7-item menu + Settings with page tabs per section; duplicate campaign table, second Tasks link, Integration preparation link, unbuilt integration cards and LinkedIn Posts tab removed; Prospects filters collapsed; board view removed from People; setup cards for unconnected email newsletter/WhatsApp.
# UX audit 2 + redesign from the nine screen designs (4 Dec 2026)
- [x] New frame: 220px menu with soft-violet selection, Inbox needs-reply count, sending status card, top bar with page name and Ctrl/⌘K search, title → tabs → filters → content on every page.
- [x] Data rules: "Needs reply" = prospect wrote last and not handled (Home, menu badge, Inbox); stages derived from activity (Contacted/Connected/Replied) plus Inbox outcomes; acceptance = accepted ÷ contacted everywhere; pending invitations = sent − accepted; one date style.
- [x] Home, Inbox (one three-column inbox, all accounts, outcome buttons), Campaigns (one table + chips), Prospects, Pipeline (one board), Tasks (LinkedIn steps + replies, opens on Due today), Reports (funnel, one period), Settings (one left menu, Channels) rebuilt to the designs.
- [x] Addresses /home, /prospects, /pipeline, /reports with old ones redirected; browser tab titles follow the page.
- [ ] 5-step campaign builder (Audience → Channels & steps → Write → Sending → Review) for every channel with Write with AI as a step: not built. New campaign still opens the existing LinkedIn 3-step builder (reworded) or the Email/WhatsApp creators.
- [ ] Email and WhatsApp threads open inside the Inbox frame using their existing screens; they do not yet have the outcome buttons.
- [ ] Deals and the old Prospect stages list are no longer in the menu (still reachable at /deals and /lead-pipeline); remove them once the user confirms nothing there is needed.
- [ ] Per-workspace currency setting (₹ is the default everywhere except provider cost estimates, which stay in USD).
- [x] Signed-in check with real data (temporary test user, removed afterwards): fixed everyone showing as "Not interested", Home/Tasks due counts, campaign page rates, false "send interrupted" alerts, repeated "accepted" activity, today's limits vs the limiter, and reads that stopped at 1,000 rows.
- [ ] A teammate without access to a LinkedIn account sees accepted/replied counts but 0 contacted for it (sends are visible only with account access); decide whether teammates should see sending totals.
- [ ] Sending day runs midnight–midnight UTC (05:30 India time) while the weekend reduction uses India time; moving the day to India time changes when sends go out, so it waits for the owner's decision.
- [x] Current inbox request: LinkedIn and All replies use same-sender confirmed campaign invitations and exact attendee identities; latest text/time/direction are retrieved and cached rather than generic labels. Eighteen tests passed; live read-only check excluded 20 personal chats and verified ten campaign-lead previews; no sends. Own-inbox screen verification remains unavailable: requester has no matched login and the temporary test user stops at onboarding. Publish code to apply the new inbox behavior.
- [x] Live campaign repair: the deployed sender completed Sandipan's invitation, LinkedIn confirmed it, campaign counters updated, and the runner lease released normally.
- [x] Keep campaign limits and launch rules unchanged; run independent safeguards together and separate email-sequence and acceptance-sync schedules.
- [ ] A later Biswa profile view remains provider-pending with a reserved delivery record; do not retry it until the provider outcome is known.
- [x] Priority AI engine foundation: durable caller-owned phased jobs, multi-page approved seller learning, uploaded company website/size/services/resource mapping, company plus public professional-profile research, exact-source excerpt validation, freshness and buyer/competitor gates, email/LinkedIn/WhatsApp primary/alternative copy, reviewed persisted campaign handoff and auto-preparation after approved upload. Recorded outcome comparisons are manually attributed, not automated optimization. Signup, billing and existing campaigns preserved.
- [x] User-confirmed research continuation: managed hourly callback, 24 checks/day, bounded six phases per run with exclusive database lease; immediate user-started continuation streams progress. Publish callback before hosted background continuation can use the new code.
- [x] Verified 34 focused tests (including six live database checks); real seller website learning → approval/save; uploaded IKEA lead's stale role discovered and blocked; GM lead researched with official role evidence → three-channel alternate pitches → edit/save/approve/reopen → saved handoff → paused email campaign. No enrollments or sends. Desktop, 951×609 and 390px checked; temporary jobs/leads/projects/drafts removed.
- [ ] Remaining priority extensions: automatic campaign-attributed variant learning and reply-driven re-research/strategy updates, independent semantic claim verification, and deeper authenticated profile evidence when public sources are restricted. Current outcomes are explicitly recorded by reviewers; WhatsApp copy remains draft content requiring provider-approved templates. No automatic optimization or unapproved sending enabled.
- [x] Current continuation: reviewed imports up to 30,000 rows, resumable upload/commit batches, normalized workspace-wide deduplication, exclusion/restore, original list assignment and per-row outcomes; AI outreach retains inline review and approved-ID handoff. Shared Hot/Demo/Won/Lost/Unqualified/custom pipeline stages, teammate assignment, next steps, dated follow-up and attributed append-only history; reviewed email inbox stages feed the shared pipeline. Read-only weekly review uses actual uploaded-pool/review/mailbox/notification/rate records. Signup, billing and existing campaign records/settings preserved.
- [x] Additional request: inactive preparation settings for HubSpot, Slack, Google/Microsoft calendars, outbound webhooks and read-only internal API scopes; manager-only revisioned saves, mappings/events/quota/timezone preview and history. Database rule forbids activation; no private credentials accepted, issued API keys, external authorization, service calls or outgoing integration jobs. CRM/webhook sample payload builders are implemented, not live connectors.
- [x] Monetary reservations extended to manual WhatsApp replies, own-address mailbox tests and auxiliary email/WhatsApp steps, without double charging existing email inbox or campaign paths; persistent request keys and uncertain WhatsApp delivery block replay. No real provider sends during verification.
- [x] Verified 67 focused tests across ten suites, including nine live database checks for 30,000/250 limits, concurrent normalized deduplication, upload/content replay, foreign contact/assignee denial, stale revisions, forged-history denial, inactive/secret-free setup and privileged RPC denial. Signed-in upload → exclude/restore → approve → outcomes export; pipeline save/reopen/history/custom stage; six inactive setups/readback; weekly Hot recommendation; AI inline approval → real two-lead selection. Desktop, 950×609 and 390px checked without overflow or runtime errors. Build clean; verification records removed and original workspace restored; no provider sends or activation.
- [x] Current request: Release 2 target-buyer briefs, exclusions/language and revisioned manager review with copy-change invalidation and dispatch guards; new-mailbox 25/day and shared domain 125/day safeguards, primary-domain block, harmless connection checks and explicit legacy opt-in; Release 4 five-client permission-scoped reports, date filters, distinct replies, first/follow-up counts, estimated-vs-invoice totals, CSV and branded print, personal notifications/read receipts/preferences. Signup, billing and existing campaigns preserved.
- [x] Owner-controlled delivery: each workspace owner selects up to ten report/digest recipients, daily/weekly local-time schedule and opt-in; persistent snapshots, deduped period/recipient jobs, atomic claims, provider idempotency and receipt history. Hourly managed callback installed (24 runs/day); delivery disabled by default and blocked without a verified Email sender. Settings are in Notifications → Report delivery.
- [x] Verified 78 tests across 13 suites, including five-client isolation, member approval denial, stale-copy invalidation, shared domain concurrency, owner-only recipient edits, queue replay, single report claims and cancellation. Signed-in campaign submit/approve/reopen, mailbox readiness, five-client report/CSV, read receipts/preferences and owner delivery save/reopen checked at desktop/390px; callback denies unauthenticated calls. All fixtures removed; original workspace restored; no real emails or LinkedIn actions sent.
- [ ] Current request external verification: live Google/Microsoft/SMTP connection checks and report email receipt require authorized connected accounts, verified Email sender and owner-enabled recipients. Domain provisioning, DNS health, paid warm-up/placement/blacklist telemetry are not configured or simulated; publish the new callback/pages before hosted schedule delivery.
- [x] Parse the supplied document and draft a complete 21-module rollout that preserves current campaigns and data.
- [x] Preserve public SaaS signup and billing; add agency tools without internal-only conversion.
- [x] Keep uploaded leads only; omit provider prospect discovery, lookalikes and search refill from this rollout.
- [x] Release 1 foundations: isolated agency/client creation and explicit verified staff invitations; projects with profiles, facts, editable documents/private TXT/Word/PDF files; campaign/mailbox links; project-grounded uploaded-lead drafts; agency DNC at import/dispatch; estimated cost ledger and atomic workspace/project/campaign caps; client pause/archive/restore without overriding platform suspension.
- [x] Staff offboarding with client ownership transfer, invite revocation and audit (4 DB tests).
- [x] Provider invoice entry and monthly estimate-vs-invoice reconciliation (Spending controls → Invoices).
- [ ] Release 1 remaining: provider tariff classification for connection checks, posting and other auxiliary reads; actual-cost settlement/credit balances. Missing-rate legacy behavior retained to avoid changing active campaigns; configured cap checks still fail closed. Blocked on approved provider tariffs and authenticated balance/settlement adapters.
- [ ] Release 2 remaining implementation: provider-backed lead verification/freshness, weighted variants, recipient-local dispatch windows, mailbox rotation and automatic deliverability-health thresholds. Campaign review, mailbox setup and staged imports are complete. Provider verification/health activation remains held by the user's no-connection/no-activation instruction.
- [x] Release 3: unified "All replies" inbox across email, LinkedIn and WhatsApp with Hot filter (4 tests).
- [x] Release 3 grounded replies, reviewed absence/referral handling and shared hot-lead pipeline/history; verified draft/inbox work from the previous release and pipeline work above.
- [x] Continue Release 3: persisted Google/Microsoft enrolled-thread text, original-inbound threaded replies, project-grounded draft assistance, reviewed absence/referral outcomes, assignments and Hot/Demo/Won/Lost/Unqualified next steps; 37 safety/adapter/database tests and signed-in real AI → edit → review/save → reopen checked on desktop/phone with no sends.
- [ ] Email sync remaining implementation: automated sync/IMAP, CC/attachments, reviewed delayed replies and calendar-confirmed meetings. Manual sync, threaded replies and shared pipeline history are built. Live ingestion/delivery verification and service activation are held until separately authorized with approved recipients.
- [ ] Release 4 remaining implementation: live CRM/Slack/calendar adapters, signed outbound webhook retry jobs, scoped revocable internal API credentials/endpoints, opt-in autopilot changes, read-only client portal/workspace templates and retention/erasure workflows. Inactive preparation and read-only weekly review are built, not substitutes for these adapters. Activation is held by the user's instruction; no provider balances, tokens or simulated successes shown.
- [x] Verify first-release import/DNC isolation, foreign project rejection, concurrent spending caps, fail-closed rates, revoked/email-bound invitations and existing sending safeguards; signed-in client creation, project/fact readback, TXT/Word/PDF review/upload/download, invitations and narrow layouts checked without sending outreach.
- [ ] Remaining releases and external delivery/reply tests are not completed; live tests require connected providers and consenting recipients. No automatic sending, existing-limit migration or payment activation performed.

# Audit fixes (done 2026-10-23; publish to go live)
- [x] LinkedIn webhook contact matching scoped to the receiving account's workspace; manager account controls scoped to their workspace; conversation contact links validated against the workspace.
- [x] Mailbox sequences now respect unsubscribe/bounce suppression (email_opt_in), not just do-not-contact.
- [x] Outlook follow-ups reply in the same conversation thread instead of starting a new email.
- [x] One active sequence per contact enforced by a database unique index; enrollment also dedupes by email identity across duplicate uploaded rows.
- [x] Delivery status can no longer regress (a late "delivered" can't overwrite bounced/complained); webhook replays no longer duplicate CRM timeline entries.

# Explee-style feature set (built 2026-10-23; publish to go live)
- [x] AI reply handling includes the workspace booking link when a lead shows interest or agrees to meet; never invents links.
- [x] Hot-lead alerts: interested / booked / positive conversations raise a workspace alert once; inbox has a "Hot" filter tab.
- [x] Reply-aware follow-ups: out-of-office snoozes pending outreach 7 days, "later" 14 days.
- [x] Deliverability pre-send check (spam words, caps, links, unsubscribe) with score in the email builder; 5 tests pass.
- [x] Buying signals feed on the dashboard: email opens/clicks, positive replies, interested, booked, website visits.
- [x] Website visitor identification: `/api/public/track/<workspace>` pixel + copyable snippet in Settings; visits join known leads by email.

# Uploaded-lead outreach
- [x] Compare Explee and reuse existing import, campaign, inbox and reporting features; exclude database discovery.
- [x] Add Campaigns → AI outreach with upload/context mapping, one-click personalized initial/follow-up drafts, review/edit/approval, caller-owned persistence/export and paused email/draft LinkedIn campaign handoff; existing runners resolve recipient-specific copy fail-closed.
- [x] Verified signed-in upload → real AI generation → edit/approve → save/reopen → draft LinkedIn and paused email handoff; zero enrollments and no sends. Desktop/mobile checked without overflow, temporary records removed, 30 focused tests passed and preview build OK. Publishing and approved live delivery remain outside this task.

# Company-domain signup
- [x] Create workspaces only on onboarding submission using the entered company website/domain; duplicate company domains show an invitation prompt and public email-provider domains are rejected. Existing memberships preserved. Five database rules and six route checks pass; browser verified new-user onboarding → dashboard, second-user duplicate → join-team prompt; fixtures removed, build OK. Publish page changes before launch.

# Mixed LinkedIn outreach
- [x] Replace daily-share batching with per-account campaign turns and action mixing, remove artificial invitation waits while preserving configured delays, and apply ready-candidate filtering. Fourteen checks pass, including a three-campaign/1,100-view backlog and live read-only selection across both active campaigns; no test outreach sent, test records cleaned up, preview build OK. Corrected and verified Subash's requested 30-invitation limit; limit saves now reject errors and missing rows. Publish runner/page code before live use; account safeguards remain enforced.

# Launch audit fixes
- [x] Implement recipient-token marketing unsubscribe, GET confirmation, one-click POST and workspace-scoped consent enforcement across marketing/sequence email sends.
- [x] Fix active-workspace billing, campaign/action queue fairness, atomic mailbox caps, fail-closed reply checks and unambiguous LinkedIn/WhatsApp reply attribution.
- [x] Add automatic Sales Navigator search history, selectable saved report metrics with distinct email event counts and campaign-scoped dashboard rates.
- [x] Verify focused and full automated tests, signed-in report save/reload/delete and billing; temporary records removed and no outreach sent. Unsubscribe isolation, concurrent mailbox reservation and 1,100-task backlog fairness pass live database tests.
- [ ] Verify automatic search history with a connected Sales Navigator account and populated reporting/cross-workspace invite workflows: current verification account has no connected sending account or campaigns.
- [ ] Configure RESEND_WEBHOOK_SECRET, provider tracking settings and perform approved live delivery/reply/recovery tests; external credentials and consenting recipients still required. Payments remain disabled by user decision. Publish code changes before live use.

# Checklist gap completion
- [x] Audit uploaded feature checklist and add confirmed gaps: public pages/recovery, workspace selector, saved views/reports, WhatsApp history, email events, automation conditions/update trigger, platform-admin controls and usage events. Existing workflows preserved; details in CHECKLIST_AUDIT.md.
- [x] Verify public pages, recovery form, saved report/view readback, unauthorized workspace/admin access, report mobile layout and focused tests; latest build OK. Temporary definitions removed; no outreach sent.
- [ ] Enable email event tracking: blocked on RESEND_WEBHOOK_SECRET and provider callback configuration.
- [ ] Bootstrap platform administrator: blocked on authorized account selection and trusted service-only provisioning; no account elevated.
- [ ] Verify provider delivery, full recovery email/password flow and switching between two populated workspaces: blocked on approved test accounts/recipient and configured connections.

# Campaign status display
- [x] Add shared pagination to CRM tables, campaigns, audiences, marketing recipients, sales sequences/enrollments, reports, duplicate review, enrichment, activity queues and AI results; preserve full filtered exports and existing inbox/Sales Navigator paging. Paging controls verified; 16 focused tests and build pass. Existing read limits unchanged.
- [x] Add campaign detail page with lead summary, date-filtered daily statistics, Audience/Sequence/Settings tabs and existing campaign editing; statistics/date controls verified at desktop and narrow widths; build OK.
- [ ] Verify campaign click, all detail tabs and edit/save on a populated signed-in campaign: preview account redirects to unfinished onboarding.
- [x] Replace action-based progress with reference-style finished, waiting, continuing and queued lead counts. Eight classification tests pass; standalone bar/tooltips checked at desktop and narrow widths; build OK.
- [ ] Verify status counts on a populated signed-in campaign: injected account redirects to unfinished onboarding; no customer setup changed or outreach sent.

# Email creation and branding
- [x] New email campaigns open EmailBuilder directly with campaign name/audience and unsaved draft; Simple email retained, preview build OK.
- [ ] Signed-in campaign save/reopen verification blocked: current injected account redirects to unfinished onboarding; no customer setup changed or email sent.
- [x] Uploaded logo applied across sign-in, navigation, landing and onboarding, with matching favicon; browser confirmed logo loading and no page errors.
- [ ] Google account chooser branding requires a custom Google OAuth application and its approved brand settings; current managed Google sign-in remains unchanged.

# Product release polish
- [x] Identify third-step profile-view mismatch in saved campaign: conditionOnly acceptance check now labeled as a condition in reports and omitted from dashboard action list; original task indices/counts and launched sequence preserved. Six sequence tests pass, build OK.
- [ ] Withdrawal popup implemented with quantity 50, Recent/Oldest and partial-failure feedback using existing limits. Live UI verification blocked: injected account redirects to unfinished onboarding and has no sending account; no invitations withdrawn. Existing account pacing may stop a bulk attempt after one withdrawal.
- [x] Repair missing signup workspace provisioning with a locked caller-only RPC before protected reads/saves; affected accounts receive their own owner workspace on entry, valid invites retain their membership. Reproduced the original denial, then verified authenticated three-step save, owner membership, persisted settings and dashboard redirect; anonymous RPC access denied. No tenant policies weakened.
- [x] Make Workspace, CRM, and More tools expandable like Campaigns; preserve navigation labels, order and active-page visibility. All four groups expand/collapse correctly; active group opens on navigation/reload, no runtime errors, six routing tests pass and preview build OK.
- [x] Correct sidebar groups/order to the user's Workspace, CRM and More tools lists; keep Campaigns separate and reuse existing reporting for Analytics and Report Builder. Exact group order and three destinations verified signed-in, no runtime errors, six routing tests pass, preview build OK.
- [x] Add expandable Campaigns navigation with LinkedIn, Email, WhatsApp, and Multichannel outreach (Automation), preserving existing sending behavior. Signed-in navigation, active states and collapse/expand verified; six routing tests pass and preview build OK.
- [x] Consolidate overlapping navigation, put email/WhatsApp/workflow rules under Campaigns, team under Settings, and duplicate review under Prospects; polish tabs, headings, tables, colored metrics and sidebar scrolling. Workspace-grouped audit found zero duplicate email/profile/account IDs or campaign/company names; no customer data deleted. Signed-in navigation, channel tabs, duplicate review and team access verified; 11 tests pass, preview build OK.
- [x] Apply Graphite & Cobalt, Sora/Manrope, compact graphite navigation, colorful semantic accents, gradient-free shared tables/forms/dialogs; refine dashboard, campaigns, lead finder, inbox presentation, settings, integrations, billing, sign-in and public page. Public browser checks and 16 focused tests pass; latest preview build OK.
- [ ] Verify redesigned signed-in screens and dialogs with real workspace data; blocked until the user signs into the preview (managed session minting found multiple users and no requester-matched account). No provider sends or payment activation performed.
- [ ] Replace the LinkedIn hosted sign-in address with an approved branded authentication subdomain; deferred by the user until they have a domain, then requires DNS CNAME setup and provider SSL/domain approval. Official documentation warns that iframe embedding can break LinkedIn CAPTCHA; preserve the working flow rather than mask it.
- [x] Improve shared navigation speed and visual hierarchy; verified 60 signed-in screen checks at 1280px/889px/390px with no page overflow or crashes, 28 popup checks, campaign message/delay save-readback and deletion, and 16 focused tests. Sample in-app navigation took 83–400 ms. No live outreach sent.
- [x] Requested publication of the verified UI update; deployment completion is not confirmed.
- [ ] Resolve/rescan publication security warnings: live policy inspection confirms 25 flagged customer tables have restrictive workspace guards; legacy user_roles still has a broad read rule. Security review remains open; no backend access rules changed in this UI task. Live-provider delivery and payment activation remain separate limitations.

# SaaS platform conversion
- [x] Add membership-scoped SaaS billing control plane and backfill existing teammates into the original workspace without removing CRM records or provider accounts.
- [x] Build screenshot-inspired billing with 15% reduced INR prices, seat/yearly previews and real empty subscription/usage/document states; signed-in flow and eight tests pass.
- [x] Per-sign-up workspaces with owner invitations; workspace_id on every customer table with guard triggers; separate-workspace and invite flows verified in the database and preview.
- [x] Per-workspace provider connections: SES, WhatsApp and LinkedIn app are workspace-scoped (owner/admin manage their own); Unipile/runner stay platform-managed and hidden; webhooks resolve the owning workspace from the payload.
- [ ] Remaining isolation release gates: full cross-workspace UI verification, invite email delivery (links copied manually today), and subscription lifecycle once payments are enabled. Active-workspace selection is implemented and permission checks verified.
- [ ] Activate payments, subscription lifecycle and atomic usage/plan enforcement — blocked by the user's decision not to enable payments yet; no trial, balance or subscription fabricated.

# Lead finder
- [x] Screenshot upgrade: shared navigation/header, expanded dashboard, prospects filters/board, dedicated inbox/campaigns, workspace onboarding/settings and truthful integration catalog.
- [x] Verified signed-in onboarding save/readback, prospects board/table, AI pipeline answer and seven new/reworked screens at 1280px, 889px and 390px; 14 tests pass. Removed temporary workspace details.
- [ ] Screenshot-only external capabilities: HubSpot/Pipedrive sync, Slack alerts, ChatGPT/Claude app access, extension/API token, Zapier and outbound webhooks, SMTP/IMAP and Gmail/Outlook two-way inbox require separate authorized integrations; catalog marks these unavailable. Paid plans/seats/trials require a real pricing policy and payment setup; no fake purchasing controls.
- [x] AI lead finder: ICP form, AI search plan, LinkedIn company/people search, fit scoring, add to contacts/companies/list.

# Dashboard reference redesign
- [x] Replace the dashboard with outreach metrics, campaign steps, saved inbox summaries and pipeline using real workspace data; verified signed-in campaign wizard, inbox navigation, and layouts at 1280px, 889px and 390px with no page errors.

# Full outreach expansion
- [x] Repair all message-step popups; verified LinkedIn/email/WhatsApp/note creation, Save/Cancel, primary/variant saved readback, active message editing, delay persistence and deletion. Fixed nested-popup overlap; verification draft deleted, no live sending, 12 tests pass.
- [x] Add reference-style delay popup and direct step deletion; verified Apply/Cancel, empty-path delay inheritance, saved draft readback, deletion and return to empty canvas. Hours are limited to 24-hour increments by the existing day-based scheduler; no live outreach sent.
- [x] Match the sequence reference with centered Add, action menus, delay connectors and separate Add/End branch endpoints; signed-in message/email branches saved and reopened, verification draft removed. Unsupported reference actions are disabled, no live sending tested.
- [x] Simplify sequence creation with inline plus menus containing actions and conditions, and separate Yes/No plus buttons; signed-in connection-request → acceptance-check → message/email branches saved and reopened, test draft removed, ten focused tests pass. No live sending tested.
- [x] Rebuild the sequence canvas with connected Yes/No condition/action paths, branch-specific additions, remapped targets, dragging and library-managed zoom; signed-in draft save/readback verified, test draft removed, and 16 focused tests pass. Live branch execution remains unverified below.
- [x] Add lead-operation screens for exclusions, scoring, duplicate review/merge, privacy requests, saved searches and profile enrichment.
- [x] Add campaign branches, reusable templates, active enrollment, experiments, approvals and outcomes.
- [x] Add inbox participant identity, labels, assignment, reminders, reviewed AI suggestions and classification.
- [x] Add shared budgets, vacation/ramp controls, private account activity visibility, revoked-grant checks and interrupted-send review guards.
- [x] Add daily reports, comparisons, outcomes, CSV export and deal campaign attribution.
- [x] Add invitation management, engagement and attachment controls, plus consent-checked email/approved WhatsApp template steps.
- [x] Verify authenticated new screens, real inbox history and AI classification; save/reopen/delete a campaign draft; seven focused tests pass and latest preview build is OK.
- [x] Live test to approved profile: profile view succeeded; connection request already pending.
- [ ] Live delivery, branching execution, acceptance/reply events, engagement, attachments and multichannel delivery: require an explicitly approved test recipient and configured eligible provider accounts; no outreach was sent during verification.
- [ ] External CRM synchronization and meeting-event tracking: require chosen services, authorized connections and real field/event mappings.
- [ ] Recurring imports and scheduled email reports: require discovery budget, frequency, delivery schedule and configured verified sender; settings alone do not activate these jobs.
- [ ] Complete privacy erasure/export automation: requires retention and identity-verification rules; current export is contact-record only, not a complete legal-compliance workflow.

## Previous upgrade
- [x] Modernize the shared CRM appearance and navigation without changing existing contact/list workflows.
- [x] Add conditional sequences, personalization, campaign editing/duplication, and lead controls.
- [x] Add durable sending schedules, account spacing/health controls, and safe task execution.
- [x] Add a connected LinkedIn inbox and campaign reporting.
- [x] Verify fourteen authenticated screens, draft save/reopen/delete, connected inbox/message history, and six automated tests.
- Live sends, scheduled execution, and incoming acceptance/reply events remain unverified; no outreach was sent during verification.
## Current fixes
- [x] Fix "Invalid time value" crash when opening the campaign editor's lead lists.
- [x] Keep the sequence step menu inside the screen on small windows.

# Lead finder
- [x] Sales Navigator search tab with every Sales Navigator people filter, search-link paste for identical results, total count, paging, add to contacts/list; regular LinkedIn accounts fall back to the filters LinkedIn supports.
- [ ] Live Sales Navigator test, blocked until a teammate with Sales Navigator connects LinkedIn.
- [x] Friendly message for sender domain already set up in another email account; hide the provider name on screens.

## Email: marketing + sales sequences
- [x] Email accounts page (Google/Microsoft/IMAP) and HubSpot-style sales sequences
- [x] Mailboxes connect directly (no LinkedIn provider): app-password SMTP live
- [ ] Google/Microsoft buttons: need user to create sign-in apps (setup card declined)
- [ ] Live test: connect a mailbox and enroll one lead (needs user)

## LinkedIn weekly limit
- [x] Per-account weekly request limit (default 100, max 200); Padma Priya set to 200 at user's request.
- [x] "Requests/week" field on the LinkedIn account card.
- [x] Auto-pause connection requests for 7 days when LinkedIn reports the weekly limit; requeue the refused lead; "Resume requests" button.

# Remaining UX items requested (5 Dec 2026)
- [ ] Five-step campaign creation: Audience, Channels & steps, Write, Sending, Review; reusable writing/preview and AI brief.
- [ ] Email and WhatsApp conversations in the unified Inbox frame, with persisted outcome buttons and shared Pipeline updates.
- [ ] Inbox reply snippets: create, edit, insert with prospect variables; preserve provider-approved WhatsApp replies.
- [ ] Retire Deals and old stage-list screens without deleting settled records; old links redirect to Pipeline.
- [ ] Verify campaign save/reopen, template save/insert/reopen and outcome save/readback with temporary fixtures; no real sends.
