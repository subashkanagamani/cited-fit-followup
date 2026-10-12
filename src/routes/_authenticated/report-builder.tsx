import { createFileRoute } from '@tanstack/react-router';
import { PageHeader } from '@/components/crm/PageHeader';
import { OutreachReports } from '@/components/crm/OutreachOperations';

export const Route = createFileRoute('/_authenticated/report-builder')({
  head: () => ({ meta: [
    { title: 'Report Builder — RevoLogic' },
    { name: 'description', content: 'Review and export campaign performance reports for your workspace.' },
    { property: 'og:title', content: 'Report Builder — RevoLogic' },
    { property: 'og:description', content: 'Review and export campaign performance reports for your workspace.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary_large_image' },
  ] }),
  component: ReportBuilderPage,
});

function ReportBuilderPage() {
  return <div className="space-y-6"><PageHeader title="Report Builder" /><OutreachReports /></div>;
}