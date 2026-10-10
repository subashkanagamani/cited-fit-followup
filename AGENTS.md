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
- Navigation retains the shared layout and query cache between pages, preloads on intent, and deduplicates session reads; auth events still update session state immediately.
- Shared dialogs, sheets, and popovers constrain their size to the available viewport and scroll internally; campaign footers remain outside the scrolling editor so actions stay reachable.
- Every CRM table is described once in `src/lib/crm-config.ts` and rendered by the shared table/form components in `src/components/crm/`; add a table there instead of building a one-off page, so screens stay consistent.
- Every sign-up gets its own workspace (or joins via an owner's invite token); every customer table carries workspace_id enforced by a restrictive RLS policy plus the workspace_guard trigger, so tenants can never see or link each other's records, even through security-definer functions.
- Automations run inside the database when contacts or deals change, so they fire no matter which screen made the change.
- Provider credentials (email, WhatsApp, LinkedIn) are entered in-app on the Connections page, encrypted server-side, and stored in tables only the server can read; never expose them to the browser.
- Campaign sending runs in small server batches the browser repeats, to stay under per-request limits of the hosting runtime.
- Automated LinkedIn sequence steps run through Unipile from a scheduled server route that processes a few due tasks per run with per-account daily limits, so actions stay spaced out and survive the browser being closed.
- LinkedIn runner executions share a database lease and use persisted campaign schedules, predecessor completion, acceptance delays, and account spacing; this prevents overlapping runs and premature follow-ups.
- LinkedIn inbox calls verify account ownership or explicit account-owner grants and chat association server-side, so sharing never grants implicit access.
- Sequence edits update pending tasks through the database RPC, while launched actions and step counts stay fixed; this keeps saved campaign settings aligned with execution.

- Outreach action reservations atomically enforce per-account budgets across manual replies and campaigns; uncertain sends consume budget and require deliberate review.
- Provider dispatch reservations mark sequence sends for delivery review before network calls; interrupted executions cannot automatically resend, and revoked sender grants pause queued tasks.
- Multichannel sequence steps use encrypted workspace senders and recheck contact consent before delivery; WhatsApp uses approved templates rather than unrestricted text.
- Sequence branches only point forward and launched topology stays fixed; duplicating campaigns preserves enrollment history for fresh outreach.
- The shared sequence editor uses React Flow and Dagre with Add/End endpoints and delay junctions; invitation acceptance checks are persisted as forward-only condition steps and visually folded into their invitation block, keeping the runner compatible while displaying explicit branches.
- Invitation notes use a modal draft committed to the existing step message only on Save, so dismissing the editor preserves the saved note.
- All content-bearing sequence actions open a draft message modal on insertion and card click; message editing is independent of launched topology locks, and nested editors sit above campaign overlays to remain clickable.
- Canvas delay edits commit on Apply and remain editable in launched campaign editors independently of locked topology; saving uses the existing sequence RPC to synchronize pending tasks, and empty-path metadata is inherited by subsequently inserted steps.
- Outreach assistance streams structured drafts server-side and never sends automatically; provider denials persist until restored access and explicit manager resume.
- Lead finder turns an ideal customer profile into AI-planned LinkedIn searches via Unipile and AI-scored results stored for review; nothing enters the CRM until a teammate adds selected results, so AI never creates contacts on its own.
- The outreach dashboard reads existing workspace records and reuses the campaign wizard; dashboard navigation and summaries must not duplicate sending logic or fabricate provider activity.
- Workspace onboarding and settings share a persisted workspace form; manager authorization is checked server-side, and discovery/campaign defaults read the same settings.
- Dedicated campaign and inbox routes reuse existing outreach components; integration and billing screens must distinguish implemented connections from unavailable capabilities rather than invent seats, trials, tokens or delivery status.
- SaaS billing lives in a separate membership-scoped control plane (`saas_*` tables), with authenticated read-only access and service-only writes; this prevents customers from granting themselves subscriptions, seats or credits.
- Keep plan calculations in the client-safe minor-unit catalog and actual subscription state in provider-owned server records; this separates price previews from payment entitlements.
- Roles come from saas_workspace_members (owner/admin/member) for the user's current workspace; user_roles is legacy and must not grant permissions. Email/WhatsApp provider credentials remain platform-wide and editable only by original-workspace managers until made per-workspace.
