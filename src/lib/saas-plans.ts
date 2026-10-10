export const SAAS_PLANS = [
  { key: 'starter', name: 'Starter', monthlyMinor: 110415, minimumSeats: 1, linkedinSeats: 1, emailSeats: 0, campaigns: 1, imports: 1000, aiCredits: 100, intentPeople: 30, description: 'LinkedIn outreach for one sender.', features: ['1 LinkedIn seat', '1 active campaign', '1,000 imports / month', '100 AI credits / month', '30 intent people / month', 'Sending limits and stop-on-reply'] },
  { key: 'multichannel', name: 'Multichannel', monthlyMinor: 297415, minimumSeats: 1, linkedinSeats: 1, emailSeats: 1, campaigns: 3, imports: 5000, aiCredits: 250, intentPeople: 100, description: 'LinkedIn, email and WhatsApp in one sequence.', features: ['1 LinkedIn seat', '1 email sending account', '3 active campaigns', '5,000 imports / month', '250 AI credits / month', '100 intent people / month', 'LinkedIn add-on ₹1,104.15 / month', 'Email add-on ₹126.65 / month'] },
  { key: 'agency', name: 'Agency / Team', monthlyMinor: 297415, minimumSeats: 2, linkedinSeats: 1, emailSeats: 1, campaigns: 6, imports: 10000, aiCredits: 500, intentPeople: 200, description: 'Per-seat pricing for growing sales teams.', features: ['1 LinkedIn and 1 email account per seat', '1 teammate login per seat', '6 active campaigns', '10,000 imports / month', '500 AI credits / month', '200 intent people / month', 'Workspace roles and permissions', 'LinkedIn add-on ₹1,104.15 / month', 'Email add-on ₹126.65 / month'] },
  { key: 'enterprise', name: 'Enterprise', monthlyMinor: null, minimumSeats: 1, linkedinSeats: 100, emailSeats: 100, campaigns: null, imports: null, aiCredits: null, intentPeople: null, description: 'Custom volume and terms for large teams.', features: ['100 LinkedIn seats', '100 email sending accounts', 'Unlimited active campaigns', 'Unlimited imports', 'Unlimited AI credits', 'Unlimited intent people', 'Custom onboarding and support'] },
] as const;

export function planPriceMinor(key: string, interval: 'monthly' | 'yearly', seats = 1) {
  const plan = SAAS_PLANS.find(p => p.key === key);
  if (!plan || plan.monthlyMinor === null) return null;
  const quantity = key === 'agency' ? Math.max(plan.minimumSeats, Math.floor(seats)) : 1;
  return plan.monthlyMinor * quantity * (interval === 'yearly' ? 12 : 1);
}
export const formatINR = (minor: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(minor / 100);