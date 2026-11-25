import { createFileRoute, Link } from '@tanstack/react-router';
import { queryOptions, useSuspenseQuery } from '@tanstack/react-query';
import { ArrowUpRight, ShieldCheck, ClipboardCheck, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { weeklyRecommendations } from '@/lib/agency-recommendations.functions';
import { pageHead } from '@/lib/page-head';
const options = queryOptions({ queryKey:['weekly-recommendations'],queryFn: () => weeklyRecommendations() });
export const Route = createFileRoute('/_authenticated/recommendations')({ head: () => pageHead('Weekly review','Review uploaded lead pools, approvals, mailbox readiness and cost setup without changing campaigns.'),loader: ({ context }) => context.queryClient.ensureQueryData(options),component: Recommendations });
function Recommendations() {
  const { data,refetch,isFetching } = useSuspenseQuery(options);
  return <div className="space-y-6"><header className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-3xl font-semibold">Weekly review</h1><p className="mt-2 text-sm text-muted-foreground">{new Date(data.since).toLocaleDateString()} – {new Date(data.at).toLocaleDateString()}</p></div><Button variant="outline" size="icon" aria-label="Refresh recommendations" title="Refresh recommendations" disabled={isFetching} onClick={() => refetch()}><RefreshCw className="size-4" /></Button></header>
    <div className="flex items-center gap-3 border-y py-4 text-sm"><ShieldCheck className="size-5 text-success" />Review only · no automatic campaign changes</div>
    <div className="divide-y border-y">{data.recommendations.map(r => <article key={r.key} className="grid items-start gap-3 py-5 sm:grid-cols-[minmax(0,1fr)_auto]"><div><div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold">{r.title}</h2><Badge variant={r.severity === 'attention' ? 'outline' : 'secondary'}>{r.severity}</Badge></div><p className="mt-2 text-sm text-muted-foreground">{r.evidence}</p></div><Button variant="outline" asChild><Link to={r.destination}>Review<ArrowUpRight className="size-4" /></Link></Button></article>)}{!data.recommendations.length && <div className="py-14 text-center"><ClipboardCheck className="mx-auto mb-3 size-8 text-success" /><p>No setup actions suggested from current records.</p></div>}</div>
  </div>;
}