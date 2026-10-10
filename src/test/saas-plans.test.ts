import { describe, expect, it } from 'vitest';
import { planPriceMinor, SAAS_PLANS } from '@/lib/saas-plans';

describe('SaaS pricing', () => {
  it('reduces reference prices by exactly 15% in minor units', () => {
    expect(SAAS_PLANS[0].monthlyMinor).toBe(129900 * 85 / 100);
    expect(SAAS_PLANS[1].monthlyMinor).toBe(349900 * 85 / 100);
  });
  it('enforces the agency seat minimum and annualizes without inventing a discount', () => {
    expect(planPriceMinor('agency', 'monthly', 1)).toBe(594830);
    expect(planPriceMinor('agency', 'monthly', 3)).toBe(892245);
    expect(planPriceMinor('starter', 'yearly')).toBe(1324980);
    expect(planPriceMinor('enterprise', 'monthly')).toBeNull();
  });
});