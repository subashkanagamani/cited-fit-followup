import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Check, CreditCard, FileText, Minus, Plus, Receipt, Coins } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { getSaasBilling } from '@/lib/saas-billing.functions';
import { SAAS_PLANS, formatINR, planPriceMinor } from '@/lib/saas-plans';

export function SaasBilling() {
  const getBilling = useServerFn(getSaasBilling);
  const { data, isPending, error } = useQuery({ queryKey: ['saas-billing'], queryFn: () => getBilling() });
  const [interval, setInterval] = useState<'monthly' | 'yearly'>('monthly');
  const [seats, setSeats] = useState(2);
  const subscription = data?.subscription;
  const currentPlan = SAAS_PLANS.find(p => p.key === subscription?.plan_key);
  if (isPending) return <p className="py-8 text-sm text-muted-foreground">Loading billing…</p>;
  if (error) return <p role="alert" className="text-sm text-destructive">Billing could not be loaded. Please try again.</p>;
  return <Tabs defaultValue="plan" className="space-y-6">
    <TabsList className="h-auto flex-wrap justify-start"><TabsTrigger value="plan">Plan</TabsTrigger><TabsTrigger value="credits">Credits</TabsTrigger><TabsTrigger value="invoices">Invoices</TabsTrigger><TabsTrigger value="transactions">Transactions</TabsTrigger></TabsList>
    <TabsContent value="plan" className="space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-4 border-b px-0 py-5">
        <div><p className="text-xs text-muted-foreground">{data?.workspace?.name || 'Workspace'} · Current plan</p><div className="mt-2 flex items-center gap-2"><h2 className="text-base font-semibold">{currentPlan?.name || 'No subscription'}</h2><span className="rounded bg-muted px-2 py-1 text-xs text-muted-foreground">{subscription?.status.replaceAll('_', ' ') || 'Not activated'}</span></div><p className="mt-2 text-xs text-muted-foreground">Payments are not enabled. No trial or paid plan has been activated.</p></div>
        <CreditCard className="size-6 text-muted-foreground" />
      </section>
      <div className="flex flex-wrap items-center justify-between gap-3"><Tabs value={interval} onValueChange={v => setInterval(v === 'yearly' ? 'yearly' : 'monthly')}><TabsList><TabsTrigger value="monthly">Monthly</TabsTrigger><TabsTrigger value="yearly">Yearly</TabsTrigger></TabsList></Tabs><span className="rounded border bg-card px-3 py-1.5 text-xs font-medium">INR</span></div>
      <div className="billing-plans grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {SAAS_PLANS.map(plan => { const price = planPriceMinor(plan.key, interval, plan.key === 'agency' ? seats : 1); return <article key={plan.key} className={`relative flex min-w-0 flex-col rounded-lg border bg-card p-5 ${plan.key === 'multichannel' ? 'border-primary ring-1 ring-primary/15' : ''}`}>
          {plan.key === 'multichannel' && <span className="absolute -top-3 right-4 rounded bg-primary px-2 py-1 text-[10px] font-semibold text-primary-foreground">Multichannel outreach</span>}
          <h3 className="text-sm font-semibold">{plan.name}</h3><p className="mt-3 min-h-12 text-xs leading-relaxed text-muted-foreground">{plan.description}</p>
          <div className="mt-5 min-h-14"><p className="text-xl font-semibold">{price === null ? 'Custom' : formatINR(plan.key === 'agency' ? plan.monthlyMinor * (interval === 'yearly' ? 12 : 1) : price)}<span className="ml-1 text-[11px] font-normal text-muted-foreground">{price === null ? '' : `${plan.key === 'agency' ? '/ seat ' : '/ '}${interval === 'monthly' ? 'month' : 'year'}`}</span></p>{plan.key === 'agency' && <p className="mt-1 text-[11px] text-muted-foreground">Minimum 2 seats</p>}</div>
          {plan.key === 'agency' && <div className="mb-4 space-y-2"><div className="flex items-center gap-2"><span className="mr-1 text-xs text-muted-foreground">Seats</span><Button variant="outline" size="icon" className="size-7" aria-label="Remove seat" title="Remove seat" disabled={seats <= 2} onClick={() => setSeats(s => Math.max(2, s - 1))}><Minus className="size-3" /></Button><output className="w-6 text-center text-xs">{seats}</output><Button variant="outline" size="icon" className="size-7" aria-label="Add seat" title="Add seat" disabled={seats >= 100} onClick={() => setSeats(s => Math.min(100, s + 1))}><Plus className="size-3" /></Button></div><p className="text-xs">Total: {price === null ? 'Custom' : formatINR(price)} / {interval === 'monthly' ? 'month' : 'year'}</p></div>}
          <ul className="mb-6 space-y-2.5">{plan.features.map(feature => <li key={feature} className="flex items-start gap-2 text-xs leading-relaxed"><Check className="mt-0.5 size-3 shrink-0 text-success" /><span>{feature}</span></li>)}</ul>
          <Button className="mt-auto w-full" variant={plan.key === 'multichannel' ? 'default' : 'outline'} disabled>{plan.key === 'enterprise' ? 'Sales setup pending' : 'Payments not enabled'}</Button>
        </article>; })}
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">Prices are 15% below the reference plans. Yearly pricing equals 12 monthly payments; no annual discount is applied. Plan allowances are proposed, not activated. Intent quotas, verified email delivery, SMTP/IMAP, Gmail/Outlook inbox, client-separated agency spaces, API/webhooks and ChatGPT/Claude access are not included as available services yet. Taxes will be determined when payments are configured.</p>
    </TabsContent>
    <TabsContent value="credits"><section className="space-y-5 border-t py-5"><h2 className="flex items-center gap-2 text-sm font-semibold"><Coins className="size-4 text-primary" />Usage & credits</h2><p className="text-xs text-muted-foreground">No purchased credit balance. Contact imports and reserved outreach actions are recorded. AI credit metering is not connected yet.</p><div className="grid gap-4 sm:grid-cols-3">{['ai_credits', 'imports', 'intent_people'].map(meter => <div key={meter} className="rounded-lg border bg-card p-5"><p className="text-xs capitalize text-muted-foreground">{meter.replaceAll('_', ' ')}</p><p className="mt-3 text-lg font-semibold">{data?.usage.filter(u => u.meter === meter).reduce((sum, u) => sum + u.quantity, 0) || 0}</p><p className="mt-1 text-xs text-muted-foreground">Recorded this calendar month</p></div>)}</div></section></TabsContent>
    {(['invoices', 'transactions'] as const).map(tab => { const documents = data?.documents.filter(d => d.kind === (tab === 'invoices' ? 'invoice' : 'transaction')) ?? []; const Icon = tab === 'invoices' ? FileText : Receipt; return <TabsContent key={tab} value={tab}><section className="border-t py-5"><h2 className="text-sm font-semibold capitalize">{tab}</h2>{documents.length === 0 ? <div className="flex flex-col items-center gap-3 py-16 text-muted-foreground"><Icon className="size-8" /><p className="text-sm">No {tab} yet</p></div> : <div className="mt-4 overflow-x-auto"><table className="w-full text-left"><thead><tr><th className="p-3">Date</th><th className="p-3">Amount</th><th className="p-3">Status</th></tr></thead><tbody>{documents.map(d => <tr key={d.id} className="border-b"><td className="p-3">{new Date(d.occurred_at).toLocaleDateString()}</td><td className="p-3">{new Intl.NumberFormat('en', { style: 'currency', currency: d.currency }).format(d.amount_minor / 100)}</td><td className="p-3">{d.status}</td></tr>)}</tbody></table></div>}</section></TabsContent>; })}
  </Tabs>;
}