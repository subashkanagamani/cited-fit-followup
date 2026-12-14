import { useState, type ReactNode } from 'react';
import { Check, Minus, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { catalogPrice, formatINR, perMonthYearly, planLines, type CatalogPlan } from '@/lib/plan-catalog';

/** Monthly / yearly switch shared by the pricing page and Billing. */
export function IntervalToggle({ value, onChange, discount }: { value: 'monthly' | 'yearly'; onChange: (v: 'monthly' | 'yearly') => void; discount: number }) {
  return (
    <div role="radiogroup" aria-label="Billing period" className="inline-flex rounded-full border bg-card p-1 text-sm">
      {(['monthly', 'yearly'] as const).map(v => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)} className={`rounded-full px-4 py-1.5 font-medium transition-colors ${value === v ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}>
          {v === 'monthly' ? 'Monthly' : <>Yearly {discount > 0 && <span className={value === v ? 'opacity-90' : 'text-primary'}>· save {discount}%</span>}</>}
        </button>
      ))}
    </div>
  );
}

/** Plan cards built from the admin-managed catalog. `action` renders each card's button. */
export function PlanCards({ plans, interval, current, action }: { plans: CatalogPlan[]; interval: 'monthly' | 'yearly'; current?: string | null; action: (p: CatalogPlan) => ReactNode }) {
  const [seats, setSeats] = useState<Record<string, number>>({});
  return (
    <div className={`grid gap-5 sm:grid-cols-2 ${plans.length >= 4 ? 'xl:grid-cols-4' : 'lg:grid-cols-3'}`}>
      {plans.map(p => {
        const n = Math.max(p.min_seats, seats[p.key] ?? p.min_seats);
        const total = catalogPrice(p, interval, n);
        const unit = p.monthly_minor === null ? null : interval === 'yearly' ? perMonthYearly(p)! : p.monthly_minor;
        const featured = !!p.badge;
        return (
          <article key={p.key} className={`relative flex min-w-0 flex-col rounded-2xl border bg-card p-6 ${featured ? 'border-primary shadow-lg ring-1 ring-primary/20' : ''}`}>
            {p.badge && <span className="absolute -top-3 left-6 rounded-full bg-primary px-3 py-1 text-[11px] font-semibold text-primary-foreground">{p.badge}</span>}
            <div className="flex items-center gap-2"><h3 className="text-lg font-semibold">{p.name}</h3>{current === p.key && <span className="rounded bg-muted px-2 py-0.5 text-[11px]">Current plan</span>}</div>
            <p className="mt-1 min-h-10 text-sm text-muted-foreground">{p.tagline}</p>
            <div className="mt-5 min-h-[4.5rem]">
              {unit === null ? <p className="text-3xl font-semibold">Let's talk</p> : <p className="text-3xl font-semibold tabular-nums">{formatINR(unit)}<span className="ml-1 text-sm font-normal text-muted-foreground">/{p.per_seat ? 'sender/' : ''}month</span></p>}
              <p className="mt-1 text-xs text-muted-foreground">{unit === null ? 'Custom volume and terms' : interval === 'yearly' ? `${formatINR(catalogPrice(p, 'yearly', p.per_seat ? n : 1)!)} billed yearly + GST` : 'Billed monthly + GST'}</p>
            </div>
            {p.per_seat && unit !== null && (
              <div className="mb-4 flex items-center gap-2 rounded-lg bg-muted/50 p-2 text-sm">
                <span className="text-muted-foreground">Senders</span>
                <Button variant="outline" size="icon" className="ml-auto size-7" aria-label="Remove sender" disabled={n <= p.min_seats} onClick={() => setSeats(s => ({ ...s, [p.key]: n - 1 }))}><Minus className="size-3" /></Button>
                <output className="w-7 text-center tabular-nums">{n}</output>
                <Button variant="outline" size="icon" className="size-7" aria-label="Add sender" disabled={n >= 200} onClick={() => setSeats(s => ({ ...s, [p.key]: n + 1 }))}><Plus className="size-3" /></Button>
                <span className="tabular-nums font-medium">{formatINR(interval === 'yearly' ? Math.round(total! / 12) : total!)}/mo</span>
              </div>
            )}
            <ul className="mb-6 space-y-2">{planLines(p).map(f => <li key={f} className="flex items-start gap-2 text-sm"><Check className="mt-0.5 size-4 shrink-0 text-success" /><span>{f}</span></li>)}</ul>
            <div className="mt-auto">{action(p)}</div>
          </article>
        );
      })}
    </div>
  );
}
