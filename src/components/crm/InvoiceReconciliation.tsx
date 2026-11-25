import { queryOptions, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { deleteProviderInvoice, listProviderInvoices, saveProviderInvoice } from '@/lib/cost-controls.functions';
import { reconcile } from '@/lib/reconciliation';

export const invoiceOptions = queryOptions({ queryKey: ['provider-invoices'], queryFn: () => listProviderInvoices() });
const categories = ['ai_draft', 'website_research', 'email', 'linkedin', 'whatsapp', 'verification'] as const;
type Category = typeof categories[number];
const usd = (m: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(m / 1000000);
const label = (c: string) => c.replace('_', ' ');

export function InvoiceReconciliation({ manager }: { manager: boolean }) {
  const { data } = useSuspenseQuery(invoiceOptions), qc = useQueryClient();
  const save = useServerFn(saveProviderInvoice), remove = useServerFn(deleteProviderInvoice);
  const [category, setCategory] = useState<Category>('email'), [month, setMonth] = useState(new Date().toISOString().slice(0, 7)), [amount, setAmount] = useState(''), [reference, setReference] = useState(''), [busy, setBusy] = useState(false);
  const rows = reconcile(data.events, data.invoices);
  const refresh = () => qc.invalidateQueries({ queryKey: invoiceOptions.queryKey });
  return <div className="space-y-6">
    {manager && <form className="grid gap-3 sm:grid-cols-5 sm:items-end" onSubmit={async e => { e.preventDefault(); setBusy(true); try { await save({ data: { category, month, amount: Number(amount), reference, notes: '' } }); setAmount(''); setReference(''); await refresh(); toast.success('Invoice recorded'); } catch (err) { toast.error((err as Error).message); } finally { setBusy(false); } }}>
      <div className="space-y-2"><Label>Provider cost</Label><Select value={category} onValueChange={v => { const c = categories.find(x => x === v); if (c) setCategory(c); }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{categories.map(c => <SelectItem key={c} value={c} className="capitalize">{label(c)}</SelectItem>)}</SelectContent></Select></div>
      <div className="space-y-2"><Label htmlFor="inv-month">Billing month</Label><Input id="inv-month" type="month" required value={month} onChange={e => setMonth(e.target.value)} /></div>
      <div className="space-y-2"><Label htmlFor="inv-amount">Invoiced · USD</Label><Input id="inv-amount" type="number" min="0" step="0.01" required value={amount} onChange={e => setAmount(e.target.value)} /></div>
      <div className="space-y-2"><Label htmlFor="inv-ref">Invoice number</Label><Input id="inv-ref" maxLength={200} value={reference} onChange={e => setReference(e.target.value)} /></div>
      <Button type="submit" disabled={busy}><Plus className="size-4" />Add invoice</Button>
    </form>}
    <div className="overflow-x-auto border-y"><table className="w-full text-sm"><thead className="text-left text-xs text-muted-foreground"><tr><th className="py-2">Month</th><th>Cost</th><th className="text-right">Estimated</th><th className="text-right">Invoiced</th><th className="text-right">Difference</th></tr></thead><tbody className="divide-y">{rows.length ? rows.map(r => <tr key={`${r.month}-${r.category}`}><td className="py-2">{r.month}</td><td className="capitalize">{label(r.category)}</td><td className="text-right">{usd(r.estimatedMicros)}</td><td className="text-right">{r.invoicedMicros ? usd(r.invoicedMicros) : '—'}</td><td className={`text-right ${r.invoicedMicros && Math.abs(r.variancePct ?? 100) > 10 ? 'text-destructive' : 'text-muted-foreground'}`}>{r.invoicedMicros ? `${usd(r.varianceMicros)}${r.variancePct === null ? '' : ` (${r.variancePct}%)`}` : 'Awaiting invoice'}</td></tr>) : <tr><td colSpan={5} className="py-6 text-center text-muted-foreground">No estimates or invoices yet</td></tr>}</tbody></table></div>
    <p className="text-xs text-muted-foreground">Differences over 10% are highlighted — update your provider estimates if they keep drifting.</p>
    {!!data.invoices.length && <div className="divide-y border-y">{data.invoices.map(i => <div key={i.id} className="flex items-center gap-3 py-2 text-sm"><span className="flex-1">{i.period_month.slice(0, 7)} · <span className="capitalize">{label(i.category)}</span> · {usd(i.amount_micros)}{i.reference && ` · ${i.reference}`}</span>{manager && <Button variant="ghost" size="icon" aria-label="Delete invoice" onClick={async () => { try { await remove({ data: { id: i.id } }); await refresh(); } catch (err) { toast.error((err as Error).message); } }}><Trash2 className="size-4" /></Button>}</div>)}</div>}
  </div>;
}
