import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { CreditCard, FileText, Receipt, Coins } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { getSaasBilling } from '@/lib/saas-billing.functions';
import { FALLBACK_PLANS, usePlanCatalog } from '@/lib/plan-catalog';
import { IntervalToggle, PlanCards } from '@/components/public/PlanCards';
import { PlanUsage } from '@/components/crm/PlanUsage';

export function SaasBilling() {
  const getBilling = useServerFn(getSaasBilling);
  const { data, isPending, error } = useQuery({ queryKey: ['saas-billing'], queryFn: () => getBilling() });
  const [interval, setInterval] = useState<'monthly' | 'yearly'>('monthly');
  const subscription = data?.subscription;
  const { data: catalog } = usePlanCatalog();
  const plans = (catalog ?? FALLBACK_PLANS).filter(p => p.is_active && (p.is_public || p.key === subscription?.plan_key));
  const currentPlan = plans.find(p => p.key === subscription?.plan_key);
  if (isPending) return <p className="py-8 text-sm text-muted-foreground">Loading billing…</p>;
  if (error) return <p role="alert" className="text-sm text-destructive">Billing could not be loaded. Please try again.</p>;
  return <Tabs defaultValue="plan" className="space-y-6">
    <TabsList className="h-auto flex-wrap justify-start"><TabsTrigger value="plan">Plan</TabsTrigger><TabsTrigger value="credits">Credits</TabsTrigger><TabsTrigger value="invoices">Invoices</TabsTrigger><TabsTrigger value="transactions">Transactions</TabsTrigger></TabsList>
    <TabsContent value="plan" className="space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-4 border-b px-0 py-5">
        <div><p className="text-xs text-muted-foreground">{data?.workspace?.name || 'Workspace'} · Current plan</p><div className="mt-2 flex items-center gap-2"><h2 className="text-base font-semibold">{currentPlan?.name || 'No subscription'}</h2><span className="rounded bg-muted px-2 py-1 text-xs text-muted-foreground">{subscription?.status.replaceAll('_', ' ') || 'Not activated'}</span></div><p className="mt-2 text-xs text-muted-foreground">Payments are not enabled. No trial or paid plan has been activated.</p></div>
        <CreditCard className="size-6 text-muted-foreground" />
      </section>
      {data?.workspace?.id && <PlanUsage workspaceId={data.workspace.id} trialEndsAt={data.workspace.trial_ends_at ?? subscription?.trial_ends_at ?? null} />}
      <div className="flex flex-wrap items-center justify-between gap-3"><IntervalToggle value={interval} onChange={setInterval} discount={Math.max(0, ...plans.map(p => p.yearly_discount_pct))} /><span className="rounded border bg-card px-3 py-1.5 text-xs font-medium">INR · before GST</span></div>
      <PlanCards plans={plans} interval={interval} current={subscription?.plan_key ?? null} action={p => <Button className="w-full" variant={p.badge ? 'default' : 'outline'} asChild><a href={`/contact?plan=${p.key}`}>{subscription?.plan_key === p.key ? 'Talk to us about your plan' : p.monthly_minor === null ? 'Talk to sales' : `Switch to ${p.name}`}</a></Button>} />
      <p className="text-xs leading-relaxed text-muted-foreground">Online payment isn't switched on yet, so plan changes are set up by our team: choose a plan and we'll switch it for you. Prices are in rupees before GST.</p>
    </TabsContent>
    <TabsContent value="credits"><section className="space-y-5 border-t py-5"><h2 className="flex items-center gap-2 text-sm font-semibold"><Coins className="size-4 text-primary" />Usage & credits</h2><p className="text-xs text-muted-foreground">No purchased credit balance. Contact imports and reserved outreach actions are recorded. AI credit metering is not connected yet.</p><div className="grid gap-4 sm:grid-cols-3">{['ai_credits', 'imports', 'intent_people'].map(meter => <div key={meter} className="rounded-lg border bg-card p-5"><p className="text-xs capitalize text-muted-foreground">{meter.replaceAll('_', ' ')}</p><p className="mt-3 text-lg font-semibold">{data?.usage.filter(u => u.meter === meter).reduce((sum, u) => sum + u.quantity, 0) || 0}</p><p className="mt-1 text-xs text-muted-foreground">Recorded this calendar month</p></div>)}</div></section></TabsContent>
    {(['invoices', 'transactions'] as const).map(tab => { const documents = data?.documents.filter(d => d.kind === (tab === 'invoices' ? 'invoice' : 'transaction')) ?? []; const Icon = tab === 'invoices' ? FileText : Receipt; return <TabsContent key={tab} value={tab}><section className="border-t py-5"><h2 className="text-sm font-semibold capitalize">{tab}</h2>{documents.length === 0 ? <div className="flex flex-col items-center gap-3 py-16 text-muted-foreground"><Icon className="size-8" /><p className="text-sm">No {tab} yet</p></div> : <div className="mt-4 overflow-x-auto"><table className="w-full text-left"><thead><tr><th className="p-3">Date</th><th className="p-3">Amount</th><th className="p-3">Status</th></tr></thead><tbody>{documents.map(d => <tr key={d.id} className="border-b"><td className="p-3">{new Date(d.occurred_at).toLocaleDateString()}</td><td className="p-3">{new Intl.NumberFormat('en', { style: 'currency', currency: d.currency }).format(d.amount_minor / 100)}</td><td className="p-3">{d.status}</td></tr>)}</tbody></table></div>}</section></TabsContent>; })}
  </Tabs>;
}