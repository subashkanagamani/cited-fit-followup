import { createFileRoute } from '@tanstack/react-router';
import { LinkedinCampaigns } from '@/components/crm/LinkedinCampaigns';
import { pageHead } from '@/lib/page-head';

export const Route = createFileRoute('/_authenticated/campaigns')({ head: () => pageHead('Campaigns', 'Every campaign on every channel, with its progress and results.'), component: Campaigns });
function Campaigns() { return <LinkedinCampaigns />; }
