export type ReconRow = { month: string; category: string; estimatedMicros: number; invoicedMicros: number; varianceMicros: number; variancePct: number | null };
/** Group estimated cost events and provider invoices by billing month (YYYY-MM) and category. */
export function reconcile(events: { created_at: string; category: string; estimated_micros: number }[], invoices: { period_month: string; category: string; amount_micros: number }[]): ReconRow[] {
  const map = new Map<string, ReconRow>();
  const row = (month: string, category: string) => { const k = `${month}|${category}`; let r = map.get(k); if (!r) { r = { month, category, estimatedMicros: 0, invoicedMicros: 0, varianceMicros: 0, variancePct: null }; map.set(k, r); } return r; };
  for (const e of events) row(e.created_at.slice(0, 7), e.category).estimatedMicros += e.estimated_micros;
  for (const i of invoices) row(i.period_month.slice(0, 7), i.category).invoicedMicros += i.amount_micros;
  for (const r of map.values()) { r.varianceMicros = r.invoicedMicros - r.estimatedMicros; r.variancePct = r.estimatedMicros > 0 ? Math.round((r.varianceMicros / r.estimatedMicros) * 1000) / 10 : null; }
  return [...map.values()].sort((a, b) => b.month.localeCompare(a.month) || a.category.localeCompare(b.category));
}
