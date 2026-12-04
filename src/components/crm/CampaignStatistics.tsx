import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { format, subDays, addDays, differenceInCalendarDays } from 'date-fns';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { download, toCsv } from '@/lib/csv';
const metrics = [
  { key: 'invites', label: 'Requests sent', color: 'var(--chart-1)' },
  { key: 'accepted', label: 'Requests accepted', color: 'var(--chart-2)' },
  { key: 'messages', label: 'Messages sent', color: 'var(--coral)' },
  { key: 'replied', label: 'Prospects replied', color: 'var(--chart-4)' },
  { key: 'emails', label: 'Emails sent', color: 'var(--chart-5)' },
  { key: 'views', label: 'Profiles viewed', color: 'var(--success)' },
] as const;
export type CampaignActivity = { key: typeof metrics[number]['key']; at: string };
const ranges = ['Today', 'Yesterday', '7 days', '30 days', '90 days', 'Pick dates'];
export function CampaignStatistics({ activity, name, timezone }: { activity: CampaignActivity[]; name: string; timezone: string }) {
  const [range, setRange] = useState('7 days');
  const [from, setFrom] = useState(format(subDays(new Date(), 6), 'yyyy-MM-dd'));
  const [to, setTo] = useState(format(new Date(), 'yyyy-MM-dd'));
  const days = useMemo(() => {
    const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
    const today = new Date(`${formatter.format(new Date())}T12:00:00`);
    let start = subDays(today, range === '30 days' ? 29 : range === '90 days' ? 89 : range === 'Today' ? 0 : range === 'Yesterday' ? 1 : 6);
    let end = range === 'Yesterday' ? subDays(today, 1) : today;
    if (range === 'Pick dates') {
      const a = new Date(`${from}T12:00:00`), b = new Date(`${to}T12:00:00`);
      if (!Number.isNaN(a.getTime()) && !Number.isNaN(b.getTime()) && b >= a) { start = a; end = b; }
    }
    const rows = Array.from({ length: Math.min(366, differenceInCalendarDays(end, start) + 1) }, (_, i) => ({ date: format(addDays(start, i), 'yyyy-MM-dd'), label: format(addDays(start, i), 'd MMM'), invites: 0, accepted: 0, messages: 0, replied: 0, emails: 0, views: 0 }));
    const byDay = new Map(rows.map(row => [row.date, row]));
    for (const event of activity) { const date = new Date(event.at); if (Number.isNaN(date.getTime())) continue; const row = byDay.get(formatter.format(date)); if (row) row[event.key]++; }
    return rows;
  }, [activity, range, from, to, timezone]);
  return <section className="min-w-0 space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-lg font-semibold">Statistics</h2><div className="flex flex-wrap items-center gap-2"><div className="flex flex-wrap rounded-md border">{ranges.map(value => <Button key={value} size="sm" variant="ghost" aria-pressed={range === value} className={`rounded-none border-r text-xs last:border-r-0 ${range === value ? 'bg-accent text-primary' : ''}`} onClick={() => setRange(value)}>{value}</Button>)}</div><Button variant="outline" size="icon" aria-label="Export daily statistics" title="Export daily statistics" onClick={() => download(`${name}-statistics.csv`, toCsv(days, ['date', ...metrics.map(m => m.key)]))}><Download /></Button></div></div>
    {range === 'Pick dates' && <div className="flex flex-wrap gap-3"><label className="text-xs text-muted-foreground">From<Input aria-label="Statistics start date" type="date" value={from} max={to} onChange={e => setFrom(e.target.value)} /></label><label className="text-xs text-muted-foreground">To<Input aria-label="Statistics end date" type="date" value={to} min={from} onChange={e => setTo(e.target.value)} /></label></div>}
    <p className="text-xs text-muted-foreground">{timezone} · {days[0]?.date} – {days.at(-1)?.date}</p>
    <div className="h-80 min-w-0"><ResponsiveContainer width="100%" height="100%"><BarChart data={days} barGap={2}><CartesianGrid vertical={false} stroke="var(--border)" /><XAxis dataKey="label" tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }} minTickGap={20} /><YAxis allowDecimals={false} tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }} width={32} /><Tooltip cursor={{ fill: 'var(--muted)' }} contentStyle={{ background: 'var(--card)', border: '1px solid var(--border)', fontSize: 12 }} /><Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} />{metrics.map(m => <Bar key={m.key} dataKey={m.key} name={m.label} fill={m.color} radius={[3, 3, 0, 0]} maxBarSize={10} />)}</BarChart></ResponsiveContainer></div>
  </section>;
}
