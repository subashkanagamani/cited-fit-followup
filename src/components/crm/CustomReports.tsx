import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { Download } from 'lucide-react';
import { SavedConfigurations } from './SavedConfigurations';
import { ListPagination } from './ListPagination';
import { usePagination } from '@/hooks/usePagination';
import { download, toCsv } from '@/lib/csv';
import { reportMatches } from '@/lib/report-rules';

const metricNames = { leads: 'Recipients', sent: 'Sent', connections: 'Connected', replies: 'Replies', opens: 'Unique opens', clicks: 'Unique clicks', delivered: 'Delivered', bounced: 'Bounced', complaints: 'Complaints', unsubscribed: 'Unsubscribed', failed: 'Failed / review' };
type Metric = keyof typeof metricNames;
const metrics = Object.keys(metricNames) as Metric[];
export function CustomReports() {
  const [filters, setFilters] = useState({ channel: 'linkedin', campaign: 'all', from: '', to: '' });
  const [selected, setSelected] = useState<Metric[]>(['leads', 'sent', 'connections', 'replies', 'opens', 'clicks']);
  const { data: rows = [], isPending, error } = useQuery({ queryKey: ['custom-report', filters.channel], queryFn: async () => {
    const table = filters.channel === 'email' ? 'email_campaigns' : filters.channel === 'whatsapp' ? 'whatsapp_campaigns' : 'linkedin_campaigns';
    const { data, error } = await supabase.from(table).select('*').order('created_at', { ascending: false });
    if (error) throw error;
    const recipientRows: { id: string; campaign_id: string; status: string; sent_at: string | null }[] = [];
    if (filters.channel !== 'linkedin') {
      for (let offset = 0; ; offset += 1000) {
        const { data: recipients, error } = await supabase.from('campaign_recipients').select('id,campaign_id,status,sent_at').eq('channel', filters.channel).order('id').range(offset, offset + 999);
        if (error) throw error;
        recipientRows.push(...recipients ?? []);
        if ((recipients?.length ?? 0) < 1000) break;
      }
    }
    const events: { recipient_id: string; kind: string }[] = [];
    if (filters.channel === 'email') {
      for (let offset = 0; ; offset += 1000) {
        const { data: batch, error } = await supabase.from('email_delivery_events').select('recipient_id,kind').order('id').range(offset, offset + 999);
        if (error) throw error;
        events.push(...batch ?? []);
        if ((batch?.length ?? 0) < 1000) break;
      }
    }
    return (data ?? []).map(r => {
      const recipients = recipientRows.filter(p => p.campaign_id === r.id);
      const ids = new Set(recipients.map(p => p.id));
      const count = (kind: string) => new Set(events.filter(e => ids.has(e.recipient_id) && e.kind === kind).map(e => e.recipient_id)).size;
      return { id: r.id, name: r.name, status: r.status, created_at: r.created_at,
        leads: 'recipients' in r ? r.recipients : '—',
        sent: 'requests_sent' in r ? r.requests_sent : recipients.filter(p => p.sent_at).length,
        connections: 'connected' in r ? r.connected : '—', replies: 'replies' in r ? r.replies : '—',
        opens: filters.channel === 'email' ? count('email.opened') : '—', clicks: filters.channel === 'email' ? count('email.clicked') : '—',
        delivered: filters.channel === 'email' ? count('email.delivered') : 'delivered' in r ? r.delivered : '—',
        bounced: filters.channel === 'email' ? count('email.bounced') : '—', complaints: filters.channel === 'email' ? count('email.complained') : '—',
        unsubscribed: filters.channel === 'email' ? count('email.unsubscribed') : '—', failed: 'failed' in r ? r.failed : recipients.filter(p => ['failed', 'needs_review'].includes(p.status)).length };
    });
  } });
  const filtered = rows.filter(r => reportMatches(r, filters));
  const paging = usePagination(filtered, JSON.stringify(filters));
  return <div className="space-y-6">
    <div className="flex flex-wrap gap-3">
      <Select value={filters.channel} onValueChange={channel => setFilters({ ...filters, channel, campaign: 'all' })}><SelectTrigger className="w-44" aria-label="Report channel"><SelectValue /></SelectTrigger><SelectContent>{['linkedin', 'email', 'whatsapp'].map(c => <SelectItem value={c} key={c}>{c === 'linkedin' ? 'LinkedIn' : c === 'email' ? 'Marketing email' : 'WhatsApp'}</SelectItem>)}</SelectContent></Select>
      <Select value={filters.campaign} onValueChange={campaign => setFilters({ ...filters, campaign })}><SelectTrigger className="w-52" aria-label="Report campaign"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All campaigns</SelectItem>{rows.map(r => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}</SelectContent></Select>
      <Input type="date" aria-label="Campaign created from" className="w-40" value={filters.from} onChange={e => setFilters({ ...filters, from: e.target.value })} />
      <Input type="date" aria-label="Campaign created to" className="w-40" value={filters.to} onChange={e => setFilters({ ...filters, to: e.target.value })} />
      <Button variant="outline" onClick={() => download('custom-report.csv', toCsv(filtered, ['name', 'status', ...selected]))}><Download />Export</Button>
    </div>
    <fieldset className="flex flex-wrap gap-x-5 gap-y-3 border-y py-4"><legend className="text-sm font-medium">Metrics</legend>{metrics.map(key => <label key={key} className="flex items-center gap-2 text-sm"><Checkbox checked={selected.includes(key)} onCheckedChange={checked => setSelected(current => checked ? [...current, key] : current.filter(k => k !== key))} />{metricNames[key]}</label>)}</fieldset>
    <SavedConfigurations kind="report" entity="campaign-performance" config={{ ...filters, metrics: selected }} onApply={v => {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        setFilters({ channel: typeof v['channel'] === 'string' && ['linkedin', 'email', 'whatsapp'].includes(v['channel']) ? v['channel'] : 'linkedin', campaign: typeof v['campaign'] === 'string' ? v['campaign'] : 'all', from: typeof v['from'] === 'string' ? v['from'] : '', to: typeof v['to'] === 'string' ? v['to'] : '' });
        if (Array.isArray(v['metrics'])) setSelected(metrics.filter(key => (v['metrics'] as unknown[]).includes(key)));
      }
    }} />
    <p className="text-xs text-muted-foreground">Campaign creation dates · Unique email recipients per event · Unavailable metrics: —</p>
    {error && <p role="alert" className="text-destructive">{error.message}</p>}
    {isPending ? <p>Loading report…</p> : <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{['Campaign', 'Status', ...selected.map(key => metricNames[key])].map(h => <th key={h} className="p-3">{h}</th>)}</tr></thead><tbody>{paging.pageRows.map(r => <tr key={r.id} className="border-b">{[r.name, r.status, ...selected.map(key => r[key])].map((value, i) => <td key={i} className="p-3">{value}</td>)}</tr>)}</tbody></table>{!filtered.length && <p className="py-10 text-center text-muted-foreground">No matching campaigns</p>}</div>}
    <ListPagination {...paging} />
  </div>;
}
