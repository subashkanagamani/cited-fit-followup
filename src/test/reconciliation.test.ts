import { describe, expect, it } from 'vitest';
import { reconcile } from '@/lib/reconciliation';
describe('invoice reconciliation', () => {
  it('compares invoices with estimates per month and category', () => {
    const rows = reconcile([{ created_at: '2026-11-03T10:00:00Z', category: 'email', estimated_micros: 1_000_000 }, { created_at: '2026-11-20T10:00:00Z', category: 'email', estimated_micros: 1_000_000 }], [{ period_month: '2026-11-01', category: 'email', amount_micros: 2_500_000 }]);
    expect(rows).toEqual([{ month: '2026-11', category: 'email', estimatedMicros: 2_000_000, invoicedMicros: 2_500_000, varianceMicros: 500_000, variancePct: 25 }]);
  });
  it('shows invoices with no estimate as unknown percentage', () => {
    expect(reconcile([], [{ period_month: '2026-10-01', category: 'ai_draft', amount_micros: 300 }])[0]?.variancePct).toBeNull();
  });
});
