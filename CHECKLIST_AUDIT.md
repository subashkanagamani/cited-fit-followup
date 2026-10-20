# Feature checklist audit

## Confirmed gaps added
- Public pricing, contact enquiry and integrations pages, linked from the existing landing page.
- Password recovery request and public reset-password page. Existing profiles, signup, confirmation and Google sign-in retained.
- Membership-validated active-workspace selector; accepting invites preserves existing memberships. Customer reads use the active workspace; switching clears protected caches.
- Named caller-owned CRM views and report configurations, with campaign/channel/creation-date filters and exports.
- WhatsApp conversation history and approved-template composer within Inbox; incoming events verify the workspace phone number and signature. Marketing WhatsApp sends record conversation history.
- Email delivery/open/click event ingestion with signature verification, deduplication, unique-recipient engagement counters and bounce/complaint suppression.
- Atomic marketing recipient dispatch reservation. Unconfirmed sends remain needs_review rather than being retried automatically.
- Segment-gated automation actions; contact-updated trigger with recursion prevention. Existing contact/deal triggers retained.
- Service-managed platform administrator role, restricted page for workspace status and customer enquiries. Workspace owner/admin roles never imply platform access.
- Imported-contact and reserved-outreach usage events.

## Existing features preserved
The existing CRM entities, imports, duplicate checks, dashboard, LinkedIn outreach/lead finder, campaign wizard and flow graph, direct-mailbox sales sequences, provider connections, billing records, tenant guards, team invitations, responsive shell and reporting infrastructure were reused rather than recreated.

## External setup and verification blockers
- Email events: configure the provider endpoint https://outreach.consultwithprofessionals.com/api/public/email/events and save its signing key as RESEND_WEBHOOK_SECRET. Enable open/click tracking in the sending provider. No key exists yet, so the endpoint refuses events instead of accepting unsigned payloads.
- Platform administrator bootstrap: a trusted operator inserts the chosen existing account UUID into public.platform_administrators using service-only access. Do not infer administrators from workspace membership, legacy roles, email addresses or editable metadata. No account was elevated in this task.
- Payments remain disabled by the earlier user decision. No fake subscription, credits or purchasing controls were added.
- Google/Microsoft direct mailbox OAuth setup remains pending the provider application credentials previously declined.
- WhatsApp live inbound/outbound verification requires a connected business number and an approved consenting test recipient. No outreach was sent.
- Password recovery email delivery/full password update was not exercised against a customer's real account.
- Workspace switching: authorized same-workspace and unauthorized switch were verified; two populated memberships were not available for a cross-workspace UI readback.
- Existing external integration placeholders outside this checklist remain unchanged.

## Verification
Public pages load with unique head metadata. Signed-in saved report/view save and readback passed; verification definitions were deleted. WhatsApp tab rendered. Unauthorized workspace UUID was rejected; platform-admin page denied a non-platform user; score condition helper returned true for 85 > 70. Recovery form interaction passed. Report rendered at desktop and 390px with no page overflow or runtime errors. Thirteen focused password, report, paging, pricing and routing tests passed; latest preview build OK. No customer campaigns launched or messages sent.
