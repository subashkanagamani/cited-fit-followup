import { CalendarCheck, Check, Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { OutcomeKey } from '@/lib/prospect-stage';

export function OutcomeButtons({ value, busy, disabled = false, onChange }: { value?: string | undefined; busy: boolean; disabled?: boolean; onChange: (key: OutcomeKey) => void }) {
  return <div className="flex flex-wrap items-center gap-2 border-b bg-card py-3"><span className="text-sm text-muted-foreground">Mark outcome:</span>{([{ key: 'interested', label: 'Interested', icon: Check }, { key: 'not_interested', label: 'Not interested', icon: X }, { key: 'booked', label: 'Meeting booked', icon: CalendarCheck }] as const).map(o => <Button key={o.key} variant="outline" size="sm" className={cn(value === o.key && 'border-primary bg-accent text-primary')} disabled={busy || disabled} onClick={() => onChange(o.key)}>{busy && value === o.key ? <Loader2 className="animate-spin" /> : <o.icon />}{o.label}</Button>)}</div>;
}
