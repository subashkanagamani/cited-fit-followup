import { createFileRoute, Link } from '@tanstack/react-router';
import { Fragment, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Pencil, Users, Activity, CheckCheck, Clock, PauseCircle, CircleX, UserX } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { CampaignWizard, CampaignAudience, parseSteps } from '@/components/crm/LinkedinCampaigns';
import { stepInfo } from '@/lib/campaign-steps';
import { STEP_TESTS } from '@/lib/sequence-extras';
import { CampaignStatusBar } from '@/components/crm/CampaignStatusBar';
import type { CampaignActivity } from '@/components/crm/CampaignStatistics';
import { CampaignStatistics, SequenceFlow } from '@/components/lazy';
import { campaignLeadStatusCounts, classifyCampaignLead } from '@/lib/campaign-status';
import { all, useOutreachBoard } from '@/lib/outreach-board';
import { rate } from '@/lib/outreach-metrics';
export const Route = createFileRoute('/_authenticated/campaign-details/$campaignId')({
  head: () => ({ meta: [{ title: 'Campaign statistics & audience — RevoLogic' }, { name: 'description', content: 'Review campaign activity, lead progress, audience and sequence settings.' }, { property: 'og:title', content: 'Campaign statistics & audience — RevoLogic' }, { property: 'og:description', content: 'Track daily outreach and edit your campaign.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' }] }),
  component: CampaignDetails,
});
function CampaignDetails() {
  const { campaignId } = Route.useParams(); const qc = useQueryClient();
  const { data: board } = useOutreachBoard();
  const [editing, setEditing] = useState(false); const [tab, setTab] = useState('statistics');
  const { data, isPending, error } = useQuery({ queryKey: ['li-campaign-detail', campaignId], refetchInterval: 30000, queryFn: async () => {
    const [campaign, enrollments, tasks, lists] = await Promise.all([
      supabase.from('linkedin_campaigns').select('*').eq('id', campaignId).maybeSingle(),
      all<any>((a, b) => supabase.from('linkedin_enrollments').select('*').eq('campaign_id', campaignId).order('id').range(a, b)),
      all<any>((a, b) => supabase.from('linkedin_tasks').select('*').eq('campaign_id', campaignId).order('id').range(a, b)),
      supabase.from('contact_lists').select('*'),
    ]);
    for (const result of [campaign, lists]) if (result.error) throw result.error;
    // Email opens and clicks recorded by tracking for this campaign ("Opened email step N · <campaign>").
    const name = String(campaign.data?.name ?? '').replace(/[%_]/g, '');
    const { data: engagement } = name ? await supabase.from('activities').select('entity_id,kind,summary').in('kind', ['email_opened', 'email_clicked']).ilike('summary', `%· ${name}`).limit(5000) : { data: [] };
    return { campaign: campaign.data, enrollments, tasks, lists: lists.data ?? [], engagement: engagement ?? [] };
  } });
  const back = <Button asChild variant="ghost" className="pl-0 text-muted-foreground"><Link to="/campaigns"><ArrowLeft />Back to campaigns</Link></Button>;
  if (isPending) return <div className="space-y-6">{back}<p className="text-sm text-muted-foreground">Loading campaign…</p></div>;
  if (error || !data?.campaign) return <div className="space-y-6">{back}<p className="text-sm text-destructive">{error ? 'Unable to load campaign.' : 'Campaign not found.'}</p><Button variant="outline" onClick={() => qc.invalidateQueries({ queryKey: ['li-campaign-detail', campaignId] })}>Try again</Button></div>;
  const { campaign, tasks, enrollments, lists, engagement } = data; const steps = parseSteps(campaign.steps, campaign.step_gap_days);
  const counts = campaignLeadStatusCounts(enrollments, tasks, steps, campaign.status === 'paused', campaign.stop_on_reply);
  const unique = [...new Map(enrollments.map(e => [e.contact_id, e])).values()];
  const leadBuckets = { finished: 0, awaiting: 0, paused: 0, failed: 0, blacklisted: 0 };
  for (const e of unique) {
    const own = tasks.filter(t => t.contact_id === e.contact_id);
    const status = classifyCampaignLead(e, own, steps, campaign.status === 'paused', campaign.stop_on_reply);
    if (e.status === 'blacklisted') leadBuckets.blacklisted++;
    else if (own.some(t => t.status === 'failed')) leadBuckets.failed++;
    else if (status === 'finished') leadBuckets.finished++;
    else if (status === 'waiting') { if (e.status === 'paused' || campaign.status === 'paused' || own.some(t => t.status === 'paused')) leadBuckets.paused++; else leadBuckets.awaiting++; }
  }
  const activity: CampaignActivity[] = [];
  for (const t of tasks) {
    if (t.status !== 'done' || !t.done_at || steps[t.step_order - 1]?.conditionOnly) continue;
    const key = t.action === 'view_profile' ? 'views' : ['send_invitation', 'send_invitation_plain'].includes(t.action) ? 'invites' : t.action === 'send_message' ? 'messages' : t.action === 'send_email' ? 'emails' : null;
    if (key) activity.push({ key, at: t.done_at });
  }
  for (const e of unique) { if (e.connected_at) activity.push({ key: 'accepted', at: e.connected_at }); if (e.replied_at) activity.push({ key: 'replied', at: e.replied_at }); }
  const invites = new Set(tasks.filter(t => t.status === 'done' && ['send_invitation', 'send_invitation_plain'].includes(t.action)).map(t => t.contact_id)).size;
  const messaged = new Set(tasks.filter(t => t.status === 'done' && t.action === 'send_message').map(t => t.contact_id)).size;
  const accepted = unique.filter(e => e.connected_at).length, replied = unique.filter(e => e.replied_at).length;
  // Same base as Home, Campaigns and Reports: prospects who were sent a request or message.
  const contacted = board?.byCampaign.get(campaignId)?.contacted ?? Math.max(invites, messaged);
  // Instantly-style analytics: per step, what went out, what it got back, and how A and B compare.
  const stepOf = (summary: string) => Number(/step (\d+)/.exec(summary)?.[1] ?? 0);
  const engaged = (kind: string, step?: number) => new Set(engagement.filter(a => a.kind === kind && (step === undefined || stepOf(a.summary) === step)).map(a => a.entity_id)).size;
  const repliedAfter = new Map<number, number>();
  const repliedVariant = { A: 0, B: 0 } as Record<string, number>;
  for (const e of unique) {
    if (!e.replied_at) continue;
    const last = tasks.filter(t => t.contact_id === e.contact_id && t.status === 'done' && t.done_at && t.done_at <= e.replied_at && !steps[t.step_order - 1]?.conditionOnly).sort((a, b) => b.done_at.localeCompare(a.done_at))[0];
    if (last) { repliedAfter.set(last.step_order, (repliedAfter.get(last.step_order) ?? 0) + 1); repliedVariant[last.variant === 'B' ? 'B' : 'A']!++; }
  }
  const emailsSent = tasks.filter(t => t.action === 'send_email' && t.status === 'done').length;
  const emailed = new Set(tasks.filter(t => t.action === 'send_email' && t.status === 'done').map(t => t.contact_id)).size;
  const opportunities = unique.filter(e => ['interested', 'meeting', 'won'].includes(board?.byContact.get(e.contact_id)?.stage ?? '')).length;
  const kpis = [
    ['Sequence started', `${contacted}`, `of ${unique.length} prospects`],
    ...(emailsSent ? [['Emails sent', `${emailsSent}`, `to ${emailed} prospects`], ['Open rate', emailed ? rate(engaged('email_opened'), emailed) : '—', `${engaged('email_opened')} opened`], ['Click rate', emailed ? rate(engaged('email_clicked'), emailed) : '—', `${engaged('email_clicked')} clicked`]] : []),
    ['Reply rate', contacted ? rate(replied, contacted) : '—', `${replied} replied`],
    ['Opportunities', `${opportunities}`, 'interested, meeting or won'],
  ];
  const ab = steps.some(st => st.b) || tasks.some(t => t.variant === 'B');
  const metrics = [
    { label: 'All prospects', value: unique.length, icon: Users }, { label: 'In progress', value: counts.continuing, icon: Activity },
    { label: 'Finished', value: leadBuckets.finished, icon: CheckCheck }, { label: 'Awaiting', value: leadBuckets.awaiting, icon: Clock },
    { label: 'Paused', value: leadBuckets.paused, icon: PauseCircle }, { label: 'Failed', value: leadBuckets.failed, icon: CircleX }, { label: 'Do not contact', value: leadBuckets.blacklisted, icon: UserX },
  ];
  let timezone = campaign.timezone || 'UTC'; try { new Intl.DateTimeFormat('en', { timeZone: timezone }).format(); } catch { timezone = 'UTC'; }
  return <div className="min-w-0 space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3">{back}<Button onClick={() => setEditing(true)}><Pencil />Edit campaign</Button></div>
    <header className="space-y-5 border-b pb-6"><div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_1fr_1fr]">
      <div className="min-w-0"><div className="flex flex-wrap items-center gap-3"><h1 className="break-words font-display text-xl font-semibold">{campaign.name}</h1><Badge variant={campaign.status === 'sent' ? 'success' : 'secondary'}>{campaign.status === 'sent' ? 'Active' : campaign.status === 'paused' ? 'Paused' : campaign.status === 'draft' ? 'Draft' : campaign.status}</Badge></div><CampaignStatusBar counts={counts} /><p className="mt-2 text-xs text-muted-foreground">{counts.queued} queued</p></div>
      <div className="space-y-2 text-sm"><p className="text-xs font-semibold uppercase text-muted-foreground">Results</p><div className="flex justify-between gap-3"><span>Contacted</span><span>{contacted} of {unique.length}</span></div><div className="flex justify-between gap-3"><span>Accepted</span><span>{contacted ? rate(accepted, contacted) : '—'} <span className="text-primary">{accepted}</span></span></div><div className="flex justify-between gap-3"><span>Replied</span><span>{contacted ? rate(replied, contacted) : '—'} <span className="text-primary">{replied}</span></span></div></div>
      <div className="space-y-2 text-sm"><p className="text-xs font-semibold uppercase text-muted-foreground">Sending schedule</p><p>{campaign.start_hour}:00 – {campaign.end_hour}:00</p><p className="text-xs text-muted-foreground">{timezone}</p></div>
    </div><div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">{metrics.map(m => <div key={m.label} className="rounded-md border bg-card p-4"><p className="flex items-center gap-2 text-xs text-muted-foreground"><m.icon className="size-4 shrink-0" />{m.label}</p><p className="mt-3 text-2xl font-semibold tabular-nums text-primary">{m.value}</p></div>)}</div></header>
    <Tabs value={tab} onValueChange={setTab} className="min-w-0"><TabsList className="mb-5 flex w-full justify-start overflow-x-auto">{['statistics', 'audience', 'sequence', 'settings'].map(value => <TabsTrigger key={value} value={value} className="capitalize">{value}</TabsTrigger>)}</TabsList>
      <TabsContent value="statistics"><div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">{kpis.map(([label, value, sub]) => <div key={label} className="rounded-xl border bg-card p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p><p className="text-xs text-muted-foreground">{sub}</p></div>)}</div><CampaignStatistics activity={activity} name={campaign.name} timezone={timezone} /><h2 className="mb-1 mt-8 font-semibold">Step analytics</h2><p className="mb-3 text-xs text-muted-foreground">Replies are credited to the last step the prospect got before replying. Opens and clicks need tracking turned on in Sending.</p><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{['Step', 'Sent', 'Waiting', 'Opened', 'Clicked', 'Replied after', 'Skipped / other path', 'Failed'].map(label => <th key={label} className="whitespace-nowrap border-b p-3 text-xs text-muted-foreground">{label}</th>)}</tr></thead><tbody>{steps.map((step, i) => { const own = tasks.filter(t => t.step_order === i + 1); const done = own.filter(t => t.status === 'done').length; const isEmail = step.a === 'send_email' && !step.conditionOnly; const opened = isEmail ? engaged('email_opened', i + 1) : 0, clicked = isEmail ? engaged('email_clicked', i + 1) : 0, rep = repliedAfter.get(i + 1) ?? 0; const variants = step.b && !step.conditionOnly ? (['A', 'B'] as const).map(v => ({ v, sent: own.filter(t => t.status === 'done' && (t.variant === 'B' ? 'B' : 'A') === v).length, rep: [...unique].filter(e => e.replied_at && tasks.some(t => t.contact_id === e.contact_id && t.step_order === i + 1 && t.status === 'done' && (t.variant === 'B' ? 'B' : 'A') === v && t.done_at <= e.replied_at)).length })) : []; return <Fragment key={i}><tr className="border-b"><td className="min-w-48 p-3 font-medium">{i + 1}. {step.conditionOnly ? (step.test ? STEP_TESTS[step.test].label : ({ connected: 'If accepted', not_connected: 'If not accepted', no_reply: 'If no reply', replied: 'If replied' } as Record<string, string>)[step.condition ?? ''] ?? 'Condition') : stepInfo(step).title}</td><td className="p-3 tabular-nums">{done}</td><td className="p-3 tabular-nums">{own.filter(t => ['pending', 'paused'].includes(t.status)).length}</td><td className="p-3 tabular-nums">{isEmail ? <>{opened} <span className="text-xs text-muted-foreground">{done ? rate(opened, done) : ''}</span></> : '—'}</td><td className="p-3 tabular-nums">{isEmail ? <>{clicked} <span className="text-xs text-muted-foreground">{done ? rate(clicked, done) : ''}</span></> : '—'}</td><td className="p-3 tabular-nums">{step.conditionOnly ? '—' : <>{rep} <span className="text-xs text-muted-foreground">{done ? rate(rep, done) : ''}</span></>}</td><td className="p-3 tabular-nums">{own.filter(t => ['skipped', 'not_taken'].includes(t.status)).length}</td><td className="p-3 tabular-nums">{own.filter(t => t.status === 'failed').length}</td></tr>{variants.map(x => <tr key={x.v} className="border-b bg-muted/30 text-xs"><td className="p-2 pl-8 text-muted-foreground">Variant {x.v}</td><td className="p-2 tabular-nums">{x.sent}</td><td /><td /><td /><td className="p-2 tabular-nums">{x.rep} <span className="text-muted-foreground">{x.sent ? rate(x.rep, x.sent) : ''}</span></td><td /><td /></tr>)}</Fragment>; })}</tbody></table></div>{ab && <p className="mt-3 text-xs text-muted-foreground">A/B overall: variant A {repliedVariant['A']} replies · variant B {repliedVariant['B']} replies.</p>}</TabsContent>
      <TabsContent value="audience"><CampaignAudience campaign={campaign} enrollments={enrollments} tasks={tasks} /></TabsContent>
      <TabsContent value="sequence"><div className="h-[min(650px,70dvh)] min-h-80"><SequenceFlow steps={steps} setSteps={() => {}} readOnly /></div></TabsContent>
      <TabsContent value="settings"><div className="max-w-2xl divide-y text-sm">{[['Campaign', campaign.name], ['Audience', lists.find(l => l.id === campaign.list_id)?.name ?? 'No list selected'], ['Timezone', timezone], ['Working days', (campaign.work_days ?? []).map(d => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]).join(', ')], ['Sending hours', `${campaign.start_hour}:00 – ${campaign.end_hour}:00`], ['When a prospect replies', campaign.stop_on_reply ? 'All outreach to them stops' : 'Campaign keeps sending'], ['Skip duplicates', campaign.skip_duplicates ? 'Yes' : 'No']].map(([label, value]) => <div key={label} className="flex flex-wrap justify-between gap-3 py-4"><span className="text-muted-foreground">{label}</span><span className="break-words font-medium">{value}</span></div>)}</div><Button className="mt-5" onClick={() => setEditing(true)}><Pencil />Edit campaign</Button></TabsContent>
    </Tabs>
    {editing && <CampaignWizard campaign={campaign} lists={lists} enrollments={enrollments} onClose={() => { setEditing(false); qc.invalidateQueries(); }} />}
  </div>;
}
