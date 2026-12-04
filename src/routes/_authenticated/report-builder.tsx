import { createFileRoute } from '@tanstack/react-router';
import { PageHeader } from '@/components/crm/PageHeader';
import { CustomReports } from '@/components/crm/CustomReports';

export const Route = createFileRoute('/_authenticated/report-builder')({
  head: () => ({ meta: [
    { title: 'Custom reports — RevoLogic' },
    { name: 'description', content: 'Review and export campaign performance reports for your workspace.' },
    { property: 'og:title', content: 'Custom reports — RevoLogic' },
    { property: 'og:description', content: 'Review and export campaign performance reports for your workspace.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary_large_image' },
  ] }),
  component: ReportBuilderPage,
});

function ReportBuilderPage() {
  return <div className="space-y-6"><PageHeader title="Custom reports" /><CustomReports /></div>;
}