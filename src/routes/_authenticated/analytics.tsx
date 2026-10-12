import { createFileRoute } from '@tanstack/react-router';
import { PageHeader } from '@/components/crm/PageHeader';
import { OutreachReports } from '@/components/crm/OutreachOperations';

export const Route = createFileRoute('/_authenticated/analytics')({
  head: () => ({ meta: [
    { title: 'Analytics — RevoLogic' },
    { name: 'description', content: 'Review workspace outreach performance, replies and campaign outcomes.' },
    { property: 'og:title', content: 'Analytics — RevoLogic' },
    { property: 'og:description', content: 'Review workspace outreach performance, replies and campaign outcomes.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary_large_image' },
  ] }),
  component: AnalyticsPage,
});

function AnalyticsPage() {
  return <div className="space-y-6"><PageHeader title="Analytics" /><OutreachReports /></div>;
}