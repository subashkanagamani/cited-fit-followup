import { createFileRoute } from '@tanstack/react-router';
import { PageHeader } from '@/components/crm/PageHeader';
import { OutreachReports } from '@/components/crm/OutreachOperations';
import { AccountStatistics } from '@/components/crm/AccountStatistics';
import { pageHead } from '@/lib/page-head';

export const Route = createFileRoute('/_authenticated/analytics')({
  head: () => pageHead('Reports', 'Outreach results over time and by campaign.'),
  component: ReportsPage,
});

function ReportsPage() {
  return <div className="space-y-6"><PageHeader title="Reports" /><AccountStatistics /><OutreachReports /></div>;
}
