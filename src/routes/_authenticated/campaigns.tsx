import { createFileRoute } from '@tanstack/react-router';
import { LinkedinCampaigns, type Chip } from '@/components/crm/LinkedinCampaigns';
import { pageHead } from '@/lib/page-head';

const CHIPS: Chip[] = ['all', 'linkedin', 'email', 'whatsapp', 'drafts', 'approval'];

/** The one home for every campaign: `type` is the selected filter, `new` opens "What do you want to send?". */
export const Route = createFileRoute('/_authenticated/campaigns')({
  validateSearch: (s: Record<string, unknown>): { type?: Chip; new?: boolean } => ({
    ...(CHIPS.includes(s['type'] as Chip) && s['type'] !== 'all' ? { type: s['type'] as Chip } : {}),
    ...(s['new'] === true || s['new'] === 'true' || s['new'] === 1 ? { new: true } : {}),
  }),
  head: () => pageHead('Campaigns', 'Every campaign on every channel, with its progress and results.'),
  component: Campaigns,
});

function Campaigns() {
  const { type, new: startNew } = Route.useSearch();
  const navigate = Route.useNavigate();
  return <LinkedinCampaigns chip={type ?? 'all'} setChip={c => navigate({ search: c === 'all' ? {} : { type: c }, replace: true })} startNew={!!startNew} clearNew={() => navigate({ search: type ? { type } : {}, replace: true })} />;
}
