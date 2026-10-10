# RevoLogic SaaS architecture

## Current delivery
- A separate SaaS control plane holds workspaces, membership roles, subscriptions, immutable usage events and billing documents.
- Every sign-up gets its own workspace (or joins via an owner/admin invite token); every customer table carries workspace_id with restrictive membership policies and a workspace_guard trigger, so tenants cannot cross-read or cross-link.
- Provider connections (SES email, WhatsApp, LinkedIn OAuth app) are per-workspace rows in `integrations` (PK provider+workspace_id); only workspace owner/admins manage their own. Unipile and the runner token stay platform-managed on the legacy workspace and are never shown to customers.
- Webhooks resolve the owning workspace from the payload (WhatsApp by phone_number_id, LinkedIn callback by the initiating user); signature verification uses that workspace's secret.
- Billing reads derive membership from the authenticated user, apply database membership policies and never use an admin client.
- Billing tables accept no customer writes. No payment provider, trial, subscription or credit grant is enabled.

## Required tenant conversion
1. Add and backfill `workspace_id` on all customer-owned CRM, outreach, account and settings records. No default may silently send new customers into the original workspace.
2. Add a persisted authenticated active-workspace selection. Validate membership on every request; include workspace identity in every query cache key and clear caches on switches.
3. Replace global roles with membership roles for CRM management, deletion, account grants, onboarding and invitations. Keep global platform administration separate and inaccessible to customer role editing.
4. Add restrictive tenant policies alongside existing action policies before replacing the global policies. Validate workspace equality for every foreign key, contact list member and polymorphic note/activity target. Invitations use expiring server-verified tokens; do not derive roles from profile metadata.
5. Move singleton provider settings and workspace preferences to new workspace-scoped tables. Backfill encrypted secrets, then retire legacy references additively. Provider loaders must require explicit workspace context, including sequence delivery.
6. Audit every privileged read/write and SECURITY DEFINER RPC. Automations must only match triggers within the originating workspace. OAuth state, callbacks, account grants, webhook identities and recipients must resolve and verify the same workspace.
7. Scheduled workers iterate eligible workspaces fairly, reserve per-workspace/account dispatch leases and budgets, and use workspace-specific provider configuration. Replies, acceptance and suppression events must never cross tenants.

## Payments and entitlements (deferred)
- Enable a supported payment provider only with user approval. Use hosted checkout and verified, idempotent webhook events to update subscriptions; a successful return URL never grants access.
- Resolve the workspace and owner/admin membership before checkout or billing-portal actions. Never accept caller-selected prices, limits or provider customer IDs as authority.
- Enforce seats, campaigns, imports and AI allowances atomically server-side. Meter real successful operations with unique event keys; chart estimates are not billable usage.
- Define trial, grace-period, taxes, proration, refunds, failed renewal and downgrade behavior before commercial activation. Keep contact exports available according to the final cancellation policy.
- Annual amounts are twelve monthly prices until a different commercial policy is explicitly provided. Unsupported currency conversions and unavailable provider capabilities are not sold.

## Release acceptance gates
- Two isolated customer workspaces: list, detail, create, edit, delete, bulk, import, export, search, AI and aggregate metrics cannot cross-read or cross-link.
- A member cannot escalate roles, grant credits, change plans or access another workspace's sending account or credentials.
- Server actions, RPCs, OAuth callbacks, provider webhooks and scheduled jobs deny forged cross-workspace identifiers.
- Run real subscription lifecycle tests once payments are enabled: trial, checkout, webhook replay, renew, fail, cancel, downgrade and seat changes.
- Only then enable self-service workspace onboarding and advertise the application as customer-ready multi-tenant SaaS.