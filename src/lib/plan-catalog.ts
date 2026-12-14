// Plans, prices and limits come from the saas_plan_catalog table, which platform admins edit.
// The constants here are only labels and a fallback while the catalog loads.
import { queryOptions, useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export type PlanLimits = Partial<Record<LimitKey, number | null>>;
export type CatalogPlan = {
  key: string; name: string; tagline: string; monthly_minor: number | null; yearly_discount_pct: number; per_seat: boolean; min_seats: number;
  limits: PlanLimits; features: string[]; badge: string | null; sort_order: number; is_public: boolean; is_active: boolean; trial_days: number; updated_at?: string;
};
export type PlatformSettings = { signups_open: boolean; default_trial_days: number; default_plan_key: string; announcement: string };

/** Every limit a plan can set. A missing or empty value means unlimited. */
export const LIMIT_KEYS = ['linkedin_seats', 'email_seats', 'campaigns', 'imports', 'ai_credits', 'intent_people', 'newsletter_emails', 'sending_domains', 'team_members'] as const;
export type LimitKey = typeof LIMIT_KEYS[number];
export const LIMIT_LABEL: Record<LimitKey, string> = {
  linkedin_seats: 'LinkedIn accounts', email_seats: 'Mailboxes', campaigns: 'Active campaigns', imports: 'Lead imports / month', ai_credits: 'AI credits / month',
  intent_people: 'Intent leads / month', newsletter_emails: 'Newsletter emails / month', sending_domains: 'Sending domains', team_members: 'Teammates',
};

export const FALLBACK_PLANS: CatalogPlan[] = [
  { key: 'starter', name: 'Solo', tagline: 'LinkedIn outreach for one seller.', monthly_minor: 199900, yearly_discount_pct: 20, per_seat: false, min_seats: 1, limits: { linkedin_seats: 1, email_seats: 1, campaigns: 3, imports: 2000, ai_credits: 200, intent_people: 50, newsletter_emails: 2000, sending_domains: 1, team_members: 1 }, features: [], badge: null, sort_order: 1, is_public: true, is_active: true, trial_days: 14 },
  { key: 'multichannel', name: 'Growth', tagline: 'LinkedIn, email and WhatsApp in one sequence.', monthly_minor: 399900, yearly_discount_pct: 20, per_seat: false, min_seats: 1, limits: { linkedin_seats: 1, email_seats: 3, imports: 10000, ai_credits: 500, intent_people: 150, newsletter_emails: 10000, sending_domains: 2, team_members: 3 }, features: [], badge: 'Most popular', sort_order: 2, is_public: true, is_active: true, trial_days: 14 },
  { key: 'agency', name: 'Agency', tagline: 'Per sender, for teams and agencies running clients.', monthly_minor: 349900, yearly_discount_pct: 20, per_seat: true, min_seats: 3, limits: { linkedin_seats: 1, email_seats: 3, imports: 10000, ai_credits: 500, intent_people: 150, newsletter_emails: 25000, sending_domains: 10 }, features: [], badge: null, sort_order: 3, is_public: true, is_active: true, trial_days: 14 },
  { key: 'enterprise', name: 'Enterprise', tagline: 'Custom volume, security review and terms.', monthly_minor: null, yearly_discount_pct: 20, per_seat: false, min_seats: 1, limits: { linkedin_seats: 100, email_seats: 300 }, features: [], badge: null, sort_order: 4, is_public: true, is_active: true, trial_days: 14 },
];

// The tables are newer than the generated client types in some builds, so read them loosely.
const db = supabase as unknown as { from: (t: string) => { select: (c: string) => { order: (c: string) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }> } } };

export const planCatalogOptions = queryOptions({
  queryKey: ['plan-catalog'],
  queryFn: async () => {
    const { data, error } = await db.from('saas_plan_catalog').select('*').order('sort_order');
    if (error || !data?.length) return FALLBACK_PLANS;
    return (data as CatalogPlan[]).map(p => ({ ...p, limits: (p.limits ?? {}) as PlanLimits, features: p.features ?? [] }));
  },
  staleTime: 5 * 60_000,
});
export const usePlanCatalog = () => useQuery(planCatalogOptions);

export const platformSettingsOptions = queryOptions({
  queryKey: ['platform-settings'],
  queryFn: async (): Promise<PlatformSettings> => {
    // Public fields only, through a function: the settings table itself is not readable by visitors.
    const rpc = supabase.rpc.bind(supabase) as unknown as (f: string) => PromiseLike<{ data: PlatformSettings[] | PlatformSettings | null }>;
    const { data } = await rpc('get_public_platform_settings');
    const row = Array.isArray(data) ? data[0] : data;
    return row ?? { signups_open: true, default_trial_days: 14, default_plan_key: 'starter', announcement: '' };
  },
  staleTime: 5 * 60_000,
});
export const usePlatformSettings = () => useQuery(platformSettingsOptions);

/** Price in minor units for the whole plan, before tax. null = contact sales. */
export function catalogPrice(plan: CatalogPlan, interval: 'monthly' | 'yearly', seats = 1) {
  if (plan.monthly_minor === null) return null;
  const qty = plan.per_seat ? Math.max(plan.min_seats, Math.floor(seats)) : 1;
  const month = plan.monthly_minor * qty;
  return interval === 'yearly' ? Math.round(month * 12 * (100 - plan.yearly_discount_pct) / 100) : month;
}
/** Effective monthly price when billed yearly. */
export const perMonthYearly = (plan: CatalogPlan) => plan.monthly_minor === null ? null : Math.round(plan.monthly_minor * (100 - plan.yearly_discount_pct) / 100);

export const formatINR = (minor: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(minor / 100);

/** Plain-language lines for a plan card, built from its limits plus any extra features the admin typed. */
export function planLines(plan: CatalogPlan) {
  const l = plan.limits;
  const n = (k: LimitKey) => l[k] === undefined || l[k] === null ? 'Unlimited' : Number(l[k]).toLocaleString('en-IN');
  const each = plan.per_seat ? ' per sender' : '';
  return [
    `${n('linkedin_seats')} LinkedIn account${l.linkedin_seats === 1 ? '' : 's'}${each}`,
    `${n('email_seats')} mailbox${l.email_seats === 1 ? '' : 'es'} for sequences${each}`,
    `${n('campaigns')} active campaigns`,
    `${n('imports')} lead imports a month${each}`,
    `${n('newsletter_emails')} newsletter emails a month${each}`,
    `${n('ai_credits')} AI credits a month${each}`,
    `${n('team_members')} teammate${l.team_members === 1 ? '' : 's'}`,
    ...plan.features,
  ];
}
