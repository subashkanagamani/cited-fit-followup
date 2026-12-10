import { createFileRoute } from '@tanstack/react-router';
import { LinkedinCampaigns, type Chip, type CampaignKind } from '@/components/crm/LinkedinCampaigns';
import { pageHead } from '@/lib/page-head';

const CHIPS: Chip[] = ['all', 'linkedin', 'email', 'whatsapp', 'drafts', 'approval'];

/** The one home for every campaign: `type` is the selected filter, `new` opens "What do you want to send?". */
export const Route = createFileRoute('/_authenticated/campaigns')({
  validateSearch: (s: Record<string, unknown>): { type?: Chip; new?: boolean; kind?: 'ai' } => ({
    ...(s['kind'] === 'ai' ? { kind: 'ai' as const } : {}),
    ...(CHIPS.includes(s['type'] as Chip) && s['type'] !== 'all' ? { type: s['type'] as Chip } : {}),
    ...(s['new'] === true || s['new'] === 'true' || s['new'] === 1 ? { new: true } : {}),
  }),
  head: () => pageHead('Campaigns', 'Every campaign on every channel, with its progress and results.'),
  component: Campaigns,
});

function Campaigns() {
  const { type, new: startNew, kind } = Route.useSearch();
  const navigate = Route.useNavigate();
  const keep = (extra: { type?: Chip; kind?: 'ai' }) => ({ ...(extra.kind ? { kind: extra.kind } : {}), ...(extra.type ? { type: extra.type } : {}) });
  // Manual and AI campaigns are separate lists; switching kind resets the channel filter.
  return <LinkedinCampaigns kind={kind ?? 'manual'} setKind={(k: CampaignKind) => navigate({ search: k === 'ai' ? { kind: 'ai' } : {}, replace: true })} chip={type ?? 'all'} setChip={c => navigate({ search: keep({ ...(kind ? { kind } : {}), ...(c === 'all' ? {} : { type: c }) }), replace: true })} startNew={!!startNew} clearNew={() => navigate({ search: keep({ ...(kind ? { kind } : {}), ...(type ? { type } : {}) }), replace: true })} />;
}
