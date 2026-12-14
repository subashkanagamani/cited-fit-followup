import { createFileRoute, Link } from '@tanstack/react-router';
import { queryOptions, useSuspenseQuery } from '@tanstack/react-query';
import { Suspense, useState } from 'react';
import { Download, Printer, ChartNoAxesCombined } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PageHeader } from '@/components/crm/PageHeader';
import { ListPagination } from '@/components/crm/ListPagination';
import { AppLogo } from '@/components/crm/AppLogo';
import { usePagination } from '@/hooks/usePagination';
import { listAgencyData } from '@/lib/agency.functions';
import { getAgencyReport } from '@/lib/agency-rollout.functions';
import { reportCsv, reportTotals, reportDates } from '@/lib/agency-rollout';
import { pageHead } from '@/lib/page-head';
const agencies = queryOptions({ queryKey: ['agency-data'], queryFn: () => listAgencyData() });
export const Route = createFileRoute('/_authenticated/agency-reports')({ head: () => pageHead('Agency reports', 'Compare authorized client outreach, replies, deliverability and estimated versus invoiced spending.'), loader: ({ context }) => context.queryClient.ensureQueryData(agencies), component: AgencyReports });
function AgencyReports() {
  const { data } = useSuspenseQuery(agencies);
  const [agencyId, setAgencyId] = useState(data.agencies[0]?.id ?? '');
  const [from, setFrom] = useState(() => new Date(Date.now() - 29 * 86400000).toISOString().slice(0,10)), [to,setTo] = useState(() => new Date().toISOString().slice(0,10));
  const [range,setRange] = useState({ from,to });
  const valid = reportDates.safeParse({ agencyId,from,to }).success;
  return <div className="space-y-6"><PageHeader title="Client reports" /><form className="flex flex-wrap items-end gap-3 print:hidden" onSubmit={e => { e.preventDefault(); if (valid) setRange({ from,to }); }}><div className="w-full space-y-2 sm:w-64"><Label>Agency</Label><Select value={agencyId} onValueChange={setAgencyId}><SelectTrigger aria-label="Report agency"><SelectValue placeholder="Select agency" /></SelectTrigger><SelectContent>{data.agencies.map(a => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent></Select></div><div className="space-y-2"><Label htmlFor="report-from">From</Label><Input id="report-from" type="date" value={from} onChange={e => setFrom(e.target.value)} /></div><div className="space-y-2"><Label htmlFor="report-to">To</Label><Input id="report-to" type="date" value={to} onChange={e => setTo(e.target.value)} /></div><Button disabled={!valid} type="submit"><ChartNoAxesCombined />Apply dates</Button></form>{agencyId ? <Suspense fallback={<p className="py-12 text-muted-foreground">Loading report…</p>}><Report key={`${agencyId}:${range.from}:${range.to}`} agencyId={agencyId} from={range.from} to={range.to} name={data.agencies.find(a => a.id === agencyId)?.name ?? ''} /></Suspense> : <div className="border-y py-14 text-center"><p className="font-semibold">No agency yet</p><p className="mt-1 text-sm text-muted-foreground">Client reports compare results across the clients you run outreach for.</p><Link to="/agency" className="mt-3 inline-block text-sm font-semibold text-primary hover:underline">Set up your agency →</Link></div>}</div>;
}
function Report({ agencyId,from,to,name }: { agencyId: string;from: string;to: string;name: string }) {
  const { data: rows } = useSuspenseQuery(queryOptions({ queryKey: ['agency-report',agencyId,from,to], queryFn: () => getAgencyReport({ data: { agencyId,from,to } }) }));
  const [search,setSearch] = useState(''), [printing,setPrinting] = useState(false);
  const filtered = rows.filter(r => r.client_name.toLowerCase().includes(search.toLowerCase()));
  const pages = usePagination(filtered,search), totals = reportTotals(filtered);
  const displayRows = printing ? filtered : pages.pageRows;
  const money = (n: number) => new Intl.NumberFormat('en-US',{ style:'currency',currency:'USD' }).format(n/1000000);
  return <section className="space-y-5" id="agency-report"><div className="flex flex-wrap items-center justify-between gap-3"><div className="space-y-2"><AppLogo /><h2 className="break-words text-xl font-semibold">{name} · Outreach report</h2><p className="text-sm text-muted-foreground">{from} — {to} · UTC</p></div><div className="flex gap-2 print:hidden"><Button variant="outline" disabled={!filtered.length} onClick={() => { const url=URL.createObjectURL(new Blob([reportCsv(filtered)],{type:'text/csv;charset=utf-8;'}));const a=document.createElement('a');a.href=url;a.download=`agency-report-${from}-${to}.csv`;a.click();URL.revokeObjectURL(url); }}><Download />Export CSV</Button><Button variant="outline" onClick={() => { setPrinting(true); requestAnimationFrame(()=>requestAnimationFrame(()=>{window.print();setPrinting(false);})); }}><Printer />Print / PDF</Button></div></div>
    <div className="grid grid-cols-2 gap-5 border-y py-5 lg:grid-cols-4">{[['Recorded actions / sends',totals.sent],['Replied leads',totals.replies],['Estimated spending',money(totals.estimated)],['Invoiced · full months',money(totals.invoiced)]].map(([l,v]) => <div key={l}><p className="text-xs text-muted-foreground">{l}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{v}</p></div>)}</div>
    <Input aria-label="Search report clients" className="max-w-sm print:hidden" placeholder="Search clients" value={search} onChange={e => setSearch(e.target.value)} />
    <div className="overflow-x-auto"><table className="w-full min-w-[1000px] text-sm"><thead className="border-y bg-muted/40 text-left text-xs text-muted-foreground"><tr>{['Client','LinkedIn actions','Accepted','LI replied','Sequence sent','Email replied','First touch','Follow-up','Marketing sent','Bounced','Complaints','Hot / demo','Estimated','Invoiced¹'].map(h => <th key={h} className="whitespace-nowrap px-3 py-3 font-medium">{h}</th>)}</tr></thead><tbody className="divide-y">{displayRows.map(r => <tr key={r.workspace_id}><td className="max-w-60 break-words px-3 py-4 font-medium">{r.client_name}</td>{[r.linkedin_sent,r.linkedin_connected,r.linkedin_replied,r.email_sent,r.email_replied,r.first_touch,r.follow_up,r.marketing_sent,r.bounced,r.complained,r.hot_leads,money(r.estimated_micros),money(r.invoiced_micros)].map((v,i) => <td key={i} className="whitespace-nowrap px-3 py-4 tabular-nums">{v}</td>)}</tr>)}</tbody></table></div>{!rows.length && <p className="py-10 text-center text-muted-foreground">No client workspaces with reporting permission</p>}<div className="print:hidden"><ListPagination {...pages} /></div><p className="text-xs text-muted-foreground">¹ Invoices cover whole calendar months intersecting this range. Estimates are reserved costs, not confirmed provider charges. Reply counts are distinct leads per channel; LinkedIn actions include profile views and invitations.</p>
  </section>;
}