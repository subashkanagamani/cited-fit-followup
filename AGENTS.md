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

## CRM architecture
- Use semantic tokens and shared UI; accents never change behavior.
- Preserve layout/query cache, preload navigation on intent, deduplicate session reads and update auth events immediately.
- Overlays fit the viewport and scroll internally; campaign actions remain outside scrolling editors.
- Describe CRM tables in `src/lib/crm-config.ts` and render shared `src/components/crm/` tables/forms for consistent screens.
- Sign-ups create separate workspaces or join through owner invites. Every customer table uses workspace_id, restrictive RLS and workspace_guard to prevent cross-tenant reads/links, including through security-definer functions.
- Automations run inside the database when contacts or deals change, so they fire no matter which screen made the change.
- Provider credentials are encrypted server-side and server-readable only; never expose them to the browser.
- Campaign sending runs in small server batches the browser repeats, to stay under per-request limits of the hosting runtime.
- Run scheduled LinkedIn steps through Unipile in small batches with account limits, independent of the browser.
- LinkedIn runner executions share a database lease and use persisted campaign schedules, predecessor completion, acceptance delays, and account spacing; this prevents overlapping runs and premature follow-ups.
- LinkedIn inbox calls verify account ownership or explicit account-owner grants and chat association server-side, so sharing never grants implicit access.
- Sequence edits update pending tasks through the database RPC, while launched actions and step counts stay fixed; this keeps saved campaign settings aligned with execution.

- Outreach action reservations atomically enforce per-account budgets across manual replies and campaigns; uncertain sends consume budget and require deliberate review.
- Provider dispatch reservations mark sequence sends for delivery review before network calls; interrupted executions cannot automatically resend, and revoked sender grants pause queued tasks.
- Multichannel sequence steps use encrypted workspace senders and recheck contact consent before delivery; WhatsApp uses approved templates rather than unrestricted text.
- Sequence branches only point forward and launched topology stays fixed; duplicating campaigns preserves enrollment history for fresh outreach.
- Sequence editing uses React Flow/Dagre, Add/End endpoints and delay junctions; forward-only acceptance checks fold into invitation blocks for runner-compatible branches.
- Invitation notes use a modal draft committed to the existing step message only on Save, so dismissing the editor preserves the saved note.
- All content-bearing sequence actions open a draft message modal on insertion and card click; message editing is independent of launched topology locks, and nested editors sit above campaign overlays to remain clickable.
- Delay Apply remains editable after launch; the sequence RPC syncs pending tasks and inserted steps inherit empty-path metadata.
- Outreach assistance streams structured drafts server-side and never sends automatically; provider denials persist until restored access and explicit manager resume.
- Lead finder plans LinkedIn searches and scores results for review; only teammate selection adds CRM contacts.
- Dashboard uses workspace records and the campaign wizard. Bulk withdrawals reuse authorized calls sequentially, stop on failure and never auto-retry uncertain results.
- Onboarding/settings share persisted settings; check managers server-side. Cache caller-only ensure_current_workspace before protected reads to repair remix provisioning safely; preserve validated invites under a lock.
- Campaign/inbox routes reuse outreach components. Integration/billing screens distinguish available connections; never invent seats, trials, tokens or delivery status.
- SaaS billing lives in a separate membership-scoped control plane (`saas_*` tables), with authenticated read-only access and service-only writes; this prevents customers from granting themselves subscriptions, seats or credits.
- Keep plan calculations in the client-safe minor-unit catalog and actual subscription state in provider-owned server records; this separates price previews from payment entitlements.
- Current-workspace roles come from saas_workspace_members; legacy user_roles grants no permissions. Provider settings remain workspace-scoped.

- Inbox shares normalized attendee photos across list, thread and details with initials fallback; narrow screens use a details sheet to keep the composer accessible.

- Navigation reuses existing workflow screens; Campaigns expands to channel/automation routes and reporting routes reuse OutreachReports to avoid duplicated logic.

- Normalize contact identity for duplicate review; formatting must not hide matches.

- New email campaigns use EmailBuilder unsaved drafts, inserted only on Save to avoid orphan drafts.
- AppLogo shares the uploaded asset across branding screens; the same source supplies the local favicon.
- Sales sequences send 1:1 from teammate mailboxes connected via the same hosted sign-in as LinkedIn, run inside the existing runner cron with per-mailbox caps/gaps, and stop on reply; marketing email stays on the platform sender domain.
