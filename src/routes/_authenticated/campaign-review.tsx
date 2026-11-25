import { createFileRoute, Link } from '@tanstack/react-router';
import { queryOptions, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useState } from 'react';
import { CheckCheck, ClipboardCheck, Send, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PageHeader } from '@/components/crm/PageHeader';
import { ListPagination } from '@/components/crm/ListPagination';
import { usePagination } from '@/hooks/usePagination';
import { campaignBrief, emptyBrief, type CampaignBrief } from '@/lib/agency-rollout';
import { campaignReviewData, decideCampaignReview, submitCampaignReview } from '@/lib/agency-rollout.functions';
import { pageHead } from '@/lib/page-head';

const options = queryOptions({ queryKey: ['campaign-review-data'], queryFn: () => campaignReviewData() });
export const Route = createFileRoute('/_authenticated/campaign-review')({ head: () => pageHead('Campaign review', 'Review target buyers, exclusions and campaign copy before manager approval.'), loader: ({ context }) => context.queryClient.ensureQueryData(options), component: CampaignReview });
type Data = Awaited<ReturnType<typeof campaignReviewData>>;
const channels = { linkedin_campaigns: 'LinkedIn', email_sequences: 'Sales sequence', email_campaigns: 'Marketing email' };
function CampaignReview() {
  const { data } = useSuspenseQuery(options);
  const [search, setSearch] = useState(''), [filter, setFilter] = useState('all'), [selected, setSelected] = useState('');
  const rows = data.campaigns.filter(c => c.name.toLowerCase().includes(search.toLowerCase()) && (filter === 'all' || (data.reviews.find(r => r.campaign_id === c.id && r.channel === c.channel)?.state ?? 'not_submitted') === filter));
  const pages = usePagination(rows, `${search}:${filter}`);
  const active = data.campaigns.find(c => `${c.channel}:${c.id}` === selected);
  const review = active ? data.reviews.find(r => r.campaign_id === active.id && r.channel === active.channel) : undefined;
  return <div className="space-y-6"><PageHeader title="Campaign review" children={<Button asChild variant="outline"><Link to="/email-accounts"><Send />Mailbox setup</Link></Button>} />
    <div className="flex flex-wrap gap-3"><div className="relative min-w-48 flex-1"><Search className="absolute left-3 top-3 size-4 text-muted-foreground" /><Input aria-label="Search campaigns" className="pl-9" placeholder="Search campaigns" value={search} onChange={e => setSearch(e.target.value)} /></div><Select value={filter} onValueChange={setFilter}><SelectTrigger className="w-48" aria-label="Review status"><SelectValue /></SelectTrigger><SelectContent>{[['all','All campaigns'],['pending','Awaiting review'],['approved','Approved'],['changes_requested','Changes requested'],['not_submitted','Not submitted']].map(([v,l]) => <SelectItem key={v} value={v ?? ''}>{l}</SelectItem>)}</SelectContent></Select></div>
    <div className="grid gap-6 lg:grid-cols-[minmax(250px,0.8fr)_minmax(0,1.4fr)]"><section><div className="divide-y border-y">{pages.pageRows.map(c => { const r = data.reviews.find(r => r.campaign_id === c.id && r.channel === c.channel); return <Button key={`${c.channel}:${c.id}`} variant="ghost" className={`h-auto w-full justify-start whitespace-normal rounded-none px-3 py-4 text-left ${active?.id === c.id ? 'bg-accent' : ''}`} onClick={() => setSelected(`${c.channel}:${c.id}`)}><ClipboardCheck className="shrink-0 text-primary" /><span className="min-w-0 flex-1"><span className="block break-words font-medium">{c.name}</span><span className="mt-1 block text-xs text-muted-foreground">{channels[c.channel]} · {c.status}</span><Badge variant={r?.state === 'approved' ? 'success' : 'secondary'} className="mt-2">{r?.state.replaceAll('_',' ') ?? 'Not submitted'}</Badge></span></Button>; })}{!rows.length && <p className="py-12 text-center text-sm text-muted-foreground">No campaigns match</p>}</div><ListPagination {...pages} /></section>
    {active ? <ReviewForm key={`${active.id}:${review?.revision ?? 0}`} campaign={active} review={review} data={data} /> : <section className="grid min-h-64 place-items-center border-y text-muted-foreground"><div className="text-center"><ClipboardCheck className="mx-auto mb-3 size-8" /><p>Select a campaign</p></div></section>}</div></div>;
}
function ReviewForm({ campaign, review, data }: { campaign: Data['campaigns'][number]; review: Data['reviews'][number] | undefined; data: Data }) {
  const initial = campaignBrief.safeParse(review?.brief);
  const [brief, setBrief] = useState<CampaignBrief>(initial.success ? initial.data : { ...emptyBrief });
  const [note, setNote] = useState(review?.review_note ?? ''), [busy, setBusy] = useState(false), [confirmed, setConfirmed] = useState(false);
  const save = useServerFn(submitCampaignReview), decide = useServerFn(decideCampaignReview), qc = useQueryClient();
  const changed = JSON.stringify(brief) !== JSON.stringify(initial.success ? initial.data : emptyBrief);
  const run = async (fn: () => Promise<unknown>, message: string) => { setBusy(true); try { await fn(); await qc.invalidateQueries({ queryKey: options.queryKey }); toast.success(message); } catch(e) { toast.error((e as Error).message); } finally { setBusy(false); } };
  const destination = campaign.channel === 'linkedin_campaigns' ? '/campaigns' : campaign.channel === 'email_sequences' ? '/sequences' : '/email';
  return <section className="min-w-0 space-y-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="break-words text-lg font-semibold">{campaign.name}</h2><p className="text-sm text-muted-foreground">{data.projects.find(p => p.id === campaign.project)?.name ?? 'No project assigned'}</p></div><Button asChild variant="outline"><Link to={destination}>Edit campaign</Link></Button></div>
    <form className="space-y-4" onSubmit={e => { e.preventDefault(); if (!confirm('Submit for review? This campaign will wait for manager approval. Existing sending limits stay unchanged.')) return; run(() => save({ data: { campaignId: campaign.id, channel: campaign.channel, brief, revision: review?.revision ?? 0 } }), 'Submitted for manager review'); }}>
      <div className="space-y-2"><Label htmlFor="review-icp">Target buyer brief</Label><Textarea id="review-icp" required minLength={10} maxLength={3000} rows={4} value={brief.icp} onChange={e => setBrief({ ...brief, icp: e.target.value })} /></div>
      <div className="grid gap-4 sm:grid-cols-2">{([['geography','Geography'],['companySize','Company size'],['roles','Buyer roles'],['language','Language']] as const).map(([key,label]) => <div key={key} className="space-y-2"><Label htmlFor={`review-${key}`}>{label}</Label><Input id={`review-${key}`} value={brief[key]} maxLength={key === 'language' ? 100 : 500} onChange={e => setBrief({ ...brief, [key]: e.target.value })} /></div>)}</div>
      <div className="space-y-2"><Label htmlFor="review-exclusions">Competitors and exclusions</Label><Textarea id="review-exclusions" maxLength={2000} rows={3} value={brief.exclusions} onChange={e => setBrief({ ...brief, exclusions: e.target.value })} /></div>
      <Button disabled={busy || brief.icp.trim().length < 10 || !brief.language.trim()} type="submit"><ClipboardCheck />{busy ? 'Saving…' : review ? 'Resubmit brief' : 'Submit for review'}</Button>
    </form>
    <details className="border-y py-4"><summary className="cursor-pointer font-medium">Current campaign copy</summary><pre className="mt-4 max-h-96 overflow-y-auto whitespace-pre-wrap break-words text-xs leading-relaxed">{campaign.copy}</pre></details>
    {review && <div className="space-y-3 border-t pt-4"><div className="flex flex-wrap gap-2"><Badge variant={review.state === 'approved' ? 'success' : 'secondary'}>{review.state.replaceAll('_',' ')}</Badge><span className="text-xs text-muted-foreground">Revision {review.revision}{review.reviewed_at ? ` · Reviewed ${new Date(review.reviewed_at).toLocaleString()}` : ''}</span></div>{review.review_note && <p className="break-words text-sm">{review.review_note}</p>}
    {data.manager && <><Label htmlFor="review-note">Manager note</Label><Textarea id="review-note" maxLength={2000} value={note} onChange={e => setNote(e.target.value)} /><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} className="mt-1" />Audience, exclusions, sender and current copy reviewed</label><div className="flex flex-wrap gap-2"><Button disabled={busy || changed || !confirmed || review.state === 'approved'} onClick={() => run(() => decide({ data: { id: review.id, revision: review.revision, approve: true, note } }), 'Approved; campaign was not started')}><CheckCheck />Approve</Button><Button variant="outline" disabled={busy || changed || !note.trim()} onClick={() => run(() => decide({ data: { id: review.id, revision: review.revision, approve: false, note } }), 'Changes requested')}>Request changes</Button></div></>}
    </div>}
  </section>;
}