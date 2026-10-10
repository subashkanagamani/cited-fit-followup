import { createFileRoute } from '@tanstack/react-router';
import { WorkspaceForm } from '@/components/crm/WorkspaceForm';
export const Route = createFileRoute('/_authenticated/onboarding')({
  head: () => ({ meta: [{ title: 'Workspace setup — RevoLogic' }, { name: 'description', content: 'Set your company, outreach goal and ideal buyer profile.' }, { property: 'og:title', content: 'Workspace setup — RevoLogic' }, { property: 'og:description', content: 'Personalize your sales workspace.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' }] }),
  component: Onboarding,
});
function Onboarding() { return <div className="mx-auto max-w-xl py-8"><h1 className="mb-8 text-center text-3xl font-semibold">RevoLogic</h1><div className="rounded-lg border bg-card p-6 sm:p-8"><WorkspaceForm wizard /></div></div>; }