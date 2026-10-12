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
- Use semantic CSS tokens and shared UI primitives for app-wide styling; screen-specific accents preserve consistency without changing business behavior.
- Navigation retains the shared layout and query cache between pages, preloads on intent, and deduplicates session reads; auth events still update session state immediately.
- Shared dialogs, sheets, and popovers constrain their size to the available viewport and scroll internally; campaign footers remain outside the scrolling editor so actions stay reachable.
- Describe CRM tables in `src/lib/crm-config.ts` and render shared `src/components/crm/` tables/forms for consistent screens.
- Every sign-up gets its own workspace (or joins via an owner's invite token); every customer table carries workspace_id enforced by a restrictive RLS policy plus the workspace_guard trigger, so tenants can never see or link each other's records, even through security-definer functions.
- Automations run inside the database when contacts or deals change, so they fire no matter which screen made the change.
- Provider credentials are encrypted server-side and server-readable only; never expose them to the browser.
- Campaign sending runs in small server batches the browser repeats, to stay under per-request limits of the hosting runtime.
- Automated LinkedIn sequence steps run through Unipile from a scheduled server route that processes a few due tasks per run with per-account daily limits, so actions stay spaced out and survive the browser being closed.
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
- Lead finder turns an ideal customer profile into AI-planned LinkedIn searches via Unipile and AI-scored results stored for review; nothing enters the CRM until a teammate adds selected results, so AI never creates contacts on its own.
- The outreach dashboard reads existing workspace records and reuses the campaign wizard; dashboard navigation and summaries must not duplicate sending logic or fabricate provider activity.
- Workspace onboarding and settings share a persisted workspace form; manager authorization is checked server-side, and discovery/campaign defaults read the same settings.
- Dedicated campaign and inbox routes reuse existing outreach components; integration and billing screens must distinguish implemented connections from unavailable capabilities rather than invent seats, trials, tokens or delivery status.
- SaaS billing lives in a separate membership-scoped control plane (`saas_*` tables), with authenticated read-only access and service-only writes; this prevents customers from granting themselves subscriptions, seats or credits.
- Keep plan calculations in the client-safe minor-unit catalog and actual subscription state in provider-owned server records; this separates price previews from payment entitlements.
- Current-workspace roles come from saas_workspace_members; legacy user_roles grants no permissions. Provider settings remain workspace-scoped.

- Shared inbox separates list, thread and contact details; narrow screens use a details sheet to keep the composer accessible without extra provider calls.

- Keep one primary sidebar destination per workflow; channel campaigns live under Campaigns, team/custom fields under Settings, and advanced outreach tools remain reachable without repeating the main screens.
