import { createFileRoute, Link } from '@tanstack/react-router';
import { useState } from 'react';
import { Check, Minus } from 'lucide-react';
import { PublicShell } from '@/components/public/PublicShell';
import { IntervalToggle, PlanCards } from '@/components/public/PlanCards';
import { pageHead } from '@/lib/page-head';
import { formatINR, usePlanCatalog, FALLBACK_PLANS } from '@/lib/plan-catalog';
import { Button } from '@/components/ui/button';

export const Route = createFileRoute('/pricing')({ head: () => pageHead('Pricing', 'RevoLogic plans for LinkedIn, email and WhatsApp outreach, in rupees, from one seller to agencies.'), component: Pricing });

const EVERY_PLAN = [
  'LinkedIn sequences with safe daily limits', 'Email sequences from your own Gmail, Outlook or any mailbox', 'Newsletters from your verified domain',
  'WhatsApp Business templates', 'One inbox for every reply', 'Pipeline, tasks and prospect stages', 'Report templates and custom reports', 'Manual messages with no waiting',
];

// List prices on each vendor's own pricing page, monthly billing, checked December 2026. ₹ figures use about ₹95 to the US dollar.
const COMPARE = [
  { name: 'RevoLogic Growth', price: '₹3,999', note: 'LinkedIn + email + WhatsApp + newsletters', us: true, linkedin: true, email: true, whatsapp: true, newsletter: true },
  { name: 'HeyReach Growth', price: '$79 (≈ ₹7,500)', note: 'per LinkedIn sender', linkedin: true, email: false, whatsapp: false, newsletter: false },
  { name: 'Expandi', price: '$99 (≈ ₹9,400)', note: 'per LinkedIn account', linkedin: true, email: true, whatsapp: false, newsletter: false },
  { name: 'lemlist Multichannel', price: '$109 (≈ ₹10,350)', note: 'per user', linkedin: true, email: true, whatsapp: true, newsletter: false },
  { name: 'Waalaxy Business', price: '€80', note: 'per user', linkedin: true, email: true, whatsapp: false, newsletter: false },
];

const FAQ = [
  ['Is GST included?', 'No. Prices are before GST, which is added to your invoice.'],
  ['What counts as a sender?', 'One LinkedIn account. Each sender also gets its own mailboxes for email sequences, as listed on the plan.'],
  ['Can I change plans later?', 'Yes, move up or down at any time.'],
  ['What happens when I hit a limit?', "Sending pauses for that item and we tell you which limit you reached. Nothing is sent over the limit, and you can upgrade or wait for next month's allowance."],
  ['Do you have a free trial?', 'Yes, every plan starts with a free trial. No card needed to start.'],
];

function Pricing() {
  const [interval, setInterval] = useState<'monthly' | 'yearly'>('monthly');
  const { data } = usePlanCatalog();
  const plans = (data ?? FALLBACK_PLANS).filter(p => p.is_active && p.is_public);
  const discount = Math.max(0, ...plans.map(p => p.yearly_discount_pct));
  const trial = Math.max(0, ...plans.map(p => p.trial_days));
  const growth = plans.find(p => p.key === 'multichannel');
  return (
    <PublicShell>
      <section className="mx-auto max-w-3xl text-center">
        <p className="text-sm font-semibold text-primary">Pricing in rupees, made for India</p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">All your outreach channels, for about half the price</h1>
        <p className="mt-4 text-lg text-muted-foreground">LinkedIn, email, WhatsApp and newsletters in one plan. {trial > 0 ? `${trial}-day free trial, no card needed.` : 'Cancel any time.'}</p>
        <div className="mt-8"><IntervalToggle value={interval} onChange={setInterval} discount={discount} /></div>
      </section>

      <div className="mt-12">
        <PlanCards plans={plans} interval={interval} action={p => p.monthly_minor === null
          ? <Button asChild variant="outline" className="w-full"><Link to="/contact">Talk to us</Link></Button>
          : <Button asChild className="w-full" variant={p.badge ? 'default' : 'outline'}><Link to="/auth">Start free trial</Link></Button>} />
      </div>

      <section className="mt-20">
        <h2 className="text-2xl font-semibold">Included in every plan</h2>
        <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{EVERY_PLAN.map(f => <li key={f} className="flex items-start gap-2 rounded-xl border bg-card p-4 text-sm"><Check className="mt-0.5 size-4 shrink-0 text-success" />{f}</li>)}</ul>
      </section>

      <section className="mt-20">
        <h2 className="text-2xl font-semibold">How we compare</h2>
        <p className="mt-2 text-sm text-muted-foreground">One seller doing LinkedIn and email outreach, billed monthly, before tax. Competitor prices are their own list prices in December 2026; rupee figures are approximate.</p>
        <div className="mt-6 overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-xs text-muted-foreground"><tr>{['', 'Price a month', 'LinkedIn', 'Email sequences', 'WhatsApp', 'Newsletters'].map(h => <th key={h} className="p-4 font-medium">{h}</th>)}</tr></thead>
            <tbody>{COMPARE.map(c => (
              <tr key={c.name} className={`border-t ${c.us ? 'bg-accent/50' : ''}`}>
                <td className="p-4 font-medium">{c.name}<p className="text-xs font-normal text-muted-foreground">{c.note}</p></td>
                <td className="p-4 tabular-nums font-medium">{c.us && growth?.monthly_minor ? formatINR(growth.monthly_minor) : c.price}</td>
                {([c.linkedin, c.email, c.whatsapp, c.newsletter] as boolean[]).map((v, i) => <td key={i} className="p-4">{v ? <Check className="size-4 text-success" aria-label="Included" /> : <Minus className="size-4 text-muted-foreground" aria-label="Not included" />}</td>)}
              </tr>))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mx-auto mt-20 max-w-3xl">
        <h2 className="text-2xl font-semibold">Questions</h2>
        <div className="mt-6 divide-y rounded-xl border bg-card">{FAQ.map(([q, a]) => <details key={q} className="group p-5"><summary className="cursor-pointer list-none font-medium">{q}</summary><p className="mt-2 text-sm text-muted-foreground">{a}</p></details>)}</div>
        <p className="mt-10 text-center text-sm text-muted-foreground">Need more senders, custom limits or an invoice in your company's name? <Link to="/contact" className="font-semibold text-primary hover:underline">Talk to us</Link>.</p>
      </section>
    </PublicShell>
  );
}
