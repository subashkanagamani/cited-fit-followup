import { useMemo } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, BarChart3, CalendarClock, Clock, Download, Flame, Gauge, Hourglass, Layers, Printer, Sparkles, Target, Users, Wrench, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { all, useOutreachBoard } from '@/lib/outreach-board';
import { BOARD_STAGES, STAGE_LABEL, type Stage } from '@/lib/prospect-stage';
import { rate } from '@/lib/outreach-metrics';
import { ago, shortWhen } from '@/lib/dates';
import { download, toCsv } from '@/lib/csv';
import { cn } from '@/lib/utils';

/**
 * Ready-made reports, from a quick weekly summary to segment and timing analysis. Every number comes from the same
 * shared outreach data as Home, Pipeline and the other Reports tabs (useOutreachBoard), so they always agree.
 * "Build your own" stays available for anything a template doesn't cover.
 */
export type TemplateKey = 'weekly' | 'scorecard' | 'hot' | 'senders' | 'waiting' | 'pipeline' | 'segments' | 'speed' | 'timing' | 'runway';
type Level = 'Basic' | 'Standard' | 'Advanced';
type Template = { key: TemplateKey; level: Level; icon: LucideIcon; title: string; question: string; bestFor: string; usesPeriod: boolean };

export const TEMPLATES: Template[] = [
  { key: 'weekly', level: 'Basic', icon: CalendarClock, title: 'Weekly summary', question: 'How did this week compare with last week?', bestFor: 'Monday check-in, client updates', usesPeriod: false },
  { key: 'scorecard', level: 'Basic', icon: BarChart3, title: 'Campaign scorecard', question: 'Which campaigns are working, and which have leads left?', bestFor: 'Deciding where to put effort', usesPeriod: false },
  { key: 'hot', level: 'Basic', icon: Flame, title: 'Hot leads', question: 'Who is interested or has a meeting right now?', bestFor: 'Sales follow-up, handing over to a closer', usesPeriod: false },
  { key: 'senders', level: 'Standard', icon: Users, title: 'Sender performance', question: 'Which LinkedIn account gets the best results?', bestFor: 'Comparing team members or client accounts', usesPeriod: true },
  { key: 'waiting', level: 'Standard', icon: Hourglass, title: 'Waiting on you', question: 'Who replied and is still waiting for an answer?', bestFor: 'Daily inbox discipline', usesPeriod: false },
  { key: 'pipeline', level: 'Standard', icon: Layers, title: 'Pipeline by campaign', question: 'Where is every prospect, campaign by campaign?', bestFor: 'Pipeline reviews', usesPeriod: false },
  { key: 'segments', level: 'Advanced', icon: Target, title: 'Who responds best', question: 'Which roles and industries accept and reply most?', bestFor: 'Sharpening your ideal customer profile', usesPeriod: true },
  { key: 'speed', level: 'Advanced', icon: Clock, title: 'Speed to accept and reply', question: 'How long do prospects take to accept and to reply?', bestFor: 'Setting follow-up delays', usesPeriod: true },
  { key: 'timing', level: 'Advanced', icon: Gauge, title: 'Best time to send', question: 'Which days and hours get the most acceptances?', bestFor: 'Scheduling campaigns', usesPeriod: true },
  { key: 'runway', level: 'Advanced', icon: Sparkles, title: 'List runway', question: 'How long until each campaign runs out of leads?', bestFor: 'Planning the next list before this one ends', usesPeriod: false },
];
export const templateOf = (key: string | undefined) => TEMPLATES.find(t => t.key === key);

type Cell = string | number;
type Section = { title?: string; note?: string; columns: { key: string; label: string; num?: boolean }[]; rows: Record<string, Cell>[] };
type Result = { kpis?: { label: string; value: string; note?: string }[]; sections: Section[] };

const DAY = 86400000;
const IST = 5.5 * 3600000;
const ist = (iso: string) => new Date(new Date(iso).getTime() + IST);
const median = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2); return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
const days = (n: number | null) => n === null ? '—' : n < 1 ? `${Math.round(n * 24)} h` : `${n.toFixed(1)} d`;
const pct = (a: number, b: number) => rate(a, b);

function roleOf(title: string | null) {
  const t = (title ?? '').toLowerCase();
  if (!t.trim()) return 'Unknown';
  if (/founder|ceo|owner|managing director|\bmd\b|president|proprietor|partner/.test(t)) return 'Founder / CEO';
  if (/\bcto\b|cio|tech|engineer|develop|architect|\bit\b|software/.test(t)) return 'Technology';
  if (/market|growth|brand|content|seo/.test(t)) return 'Marketing';
  if (/sales|business development|\bbd\b|revenue|account/.test(t)) return 'Sales';
  if (/\bhr\b|talent|people|recruit/.test(t)) return 'HR';
  if (/\bcoo\b|operat|director|head|vp|vice president|manager/.test(t)) return 'Leadership / ops';
  return 'Other';
}

function useContacts() {
  return useQuery({ queryKey: ['report-contacts'], staleTime: 300000, queryFn: async () => {
    const [contacts, accounts] = await Promise.all([
      all<{ id: string; first_name: string | null; last_name: string | null; job_title: string | null; companies: { name: string; industry: string | null } | null }>((a, b) => supabase.from('contacts').select('id,first_name,last_name,job_title,companies(name,industry)').order('id').range(a, b)),
      supabase.from('unipile_accounts').select('id,name'),
    ]);
    if (accounts.error) throw accounts.error;
    return { contacts: new Map(contacts.map(c => [c.id, c])), accounts: new Map((accounts.data ?? []).map(a => [a.id, a.name ?? 'LinkedIn account'])) };
  } });
}

export function ReportTemplate({ template, periodDays }: { template: Template; periodDays: number | null }) {
  const { data: board, isPending, error } = useOutreachBoard();
  const { data: people, isPending: peoplePending } = useContacts();
  const result = useMemo<Result | null>(() => board && people ? build(template.key, board, people, template.usesPeriod ? periodDays : null) : null, [board, people, template, periodDays]);
  const exportCsv = () => {
    if (!result) return;
    const rows = result.sections.flatMap(s => s.rows.map(r => ({ section: s.title ?? template.title, ...r })));
    const keys: string[] = result.sections.flatMap(s => s.columns.map(c => c.key));
    const cols: string[] = ['section', ...Array.from(new Set<string>(keys))];
    download(`${template.key}-report.csv`, toCsv(rows, cols));
  };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 print:hidden">
        <Link to="/reports" search={p => ({ ...p, tab: 'custom' as const, template: undefined })} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />All report templates</Link>
        <div className="flex gap-2"><Button variant="outline" disabled={!result} onClick={exportCsv}><Download />Export CSV</Button><Button variant="outline" disabled={!result} onClick={() => window.print()}><Printer />Print or save PDF</Button></div>
      </div>
      <header>
        <p className="text-sm font-semibold text-primary">{template.level} template{template.usesPeriod ? ` · ${periodDays ? `last ${periodDays} days` : 'all time'}` : ''}</p>
        <h2 className="mt-1 text-2xl font-semibold">{template.title}</h2>
        <p className="mt-1 text-muted-foreground">{template.question}</p>
      </header>
      {error && <p role="alert" className="text-destructive">{(error as Error).message}</p>}
      {(isPending || peoplePending) && <p className="text-muted-foreground">Building the report…</p>}
      {result && <>
        {!!result.kpis?.length && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{result.kpis.map(k => <div key={k.label} className="surface p-5"><p className="text-sm text-muted-foreground">{k.label}</p><p className="mt-1 text-2xl font-bold tabular-nums">{k.value}</p>{k.note && <p className="mt-1 text-xs text-muted-foreground">{k.note}</p>}</div>)}</div>}
        {result.sections.map((s, i) => (
          <section key={i} className="surface overflow-x-auto">
            {(s.title || s.note) && <div className="px-6 pt-5">{s.title && <h3 className="font-semibold">{s.title}</h3>}{s.note && <p className="mt-0.5 text-sm text-muted-foreground">{s.note}</p>}</div>}
            <table className="mt-3 w-full min-w-[600px] text-left text-sm">
              <thead><tr className="border-b">{s.columns.map(c => <th key={c.key} className={cn('px-6 py-3 font-medium text-muted-foreground', c.num && 'text-right')}>{c.label}</th>)}</tr></thead>
              <tbody>{s.rows.map((r, j) => <tr key={j} className="border-b last:border-0">{s.columns.map(c => <td key={c.key} className={cn('px-6 py-3', c.num && 'text-right tabular-nums', j === 0 && c === s.columns[0] ? 'font-medium' : '')}>{r[c.key] ?? '—'}</td>)}</tr>)}
                {!s.rows.length && <tr><td colSpan={s.columns.length} className="px-6 py-10 text-center text-muted-foreground">Nothing to show yet for this report.</td></tr>}</tbody>
            </table>
          </section>
        ))}
      </>}
    </div>
  );
}

type Board = NonNullable<ReturnType<typeof useOutreachBoard>['data']>;
type People = NonNullable<ReturnType<typeof useContacts>['data']>;

function build(key: TemplateKey, b: Board, p: People, periodDays: number | null): Result {
  const now = Date.now(), since = periodDays ? new Date(now - periodDays * DAY).toISOString() : '';
  const name = (id: string) => { const c = p.contacts.get(id); return [c?.first_name, c?.last_name].filter(Boolean).join(' ') || 'Unnamed lead'; };
  const company = (id: string) => p.contacts.get(id)?.companies?.name ?? '';
  const campaign = (id: string) => b.campaignName.get(id) ?? '—';
  // First touch and first invite per contact, from sent actions.
  const first = new Map<string, string>(), invite = new Map<string, { at: string; account: string | null }>();
  for (const e of b.events) {
    if (!e.contact_id) continue;
    const f = first.get(e.contact_id); if (!f || e.created_at < f) first.set(e.contact_id, e.created_at);
    if (e.kind === 'invite') { const i = invite.get(e.contact_id); if (!i || e.created_at < i.at) invite.set(e.contact_id, { at: e.created_at, account: e.account_id }); }
  }
  const connected = new Set(b.enrollments.filter(e => e.connected_at).map(e => e.contact_id));
  const inPeriod = (cid: string) => { const f = first.get(cid); return !!f && f >= since; };
  const enrolls = b.enrollments.filter(e => inPeriod(e.contact_id));
  const meetingish = (s: Stage) => s === 'meeting' || s === 'won';

  switch (key) {
    case 'weekly': {
      const w = (from: number, to: number) => {
        const a = new Date(now - from * DAY).toISOString(), z = new Date(now - to * DAY).toISOString(), inW = (x: string | null) => !!x && x >= a && x < z;
        return {
          contacted: [...first.values()].filter(inW).length,
          invites: b.events.filter(e => e.kind === 'invite' && inW(e.created_at)).length,
          messages: b.events.filter(e => e.kind === 'message' && inW(e.created_at)).length,
          accepted: b.enrollments.filter(e => inW(e.connected_at)).length,
          replied: b.enrollments.filter(e => inW(e.replied_at)).length,
          meetings: [...b.byContact.values()].filter(x => meetingish(x.stage) && inW(x.at)).length,
        };
      };
      const cur = w(7, 0), prev = w(14, 7);
      const label: Record<keyof typeof cur, string> = { contacted: 'New prospects contacted', invites: 'Connection requests sent', messages: 'Messages sent', accepted: 'Requests accepted', replied: 'Replies received', meetings: 'Moved to Meeting or Won' };
      const rows = (Object.keys(cur) as (keyof typeof cur)[]).map(k => { const d = cur[k] - prev[k]; return { metric: label[k], current: cur[k], previous: prev[k], change: prev[k] ? `${d >= 0 ? '+' : ''}${Math.round((100 * d) / prev[k])}%` : d ? `+${d}` : '0' }; });
      return { kpis: [
        { label: 'Contacted this week', value: String(cur.contacted), note: `${prev.contacted} the week before` },
        { label: 'Accepted this week', value: String(cur.accepted), note: `${prev.accepted} the week before · ${cur.invites} requests sent` },
        { label: 'Replies this week', value: String(cur.replied), note: `${prev.replied} the week before` },
        { label: 'Meetings this week', value: String(cur.meetings), note: `${prev.meetings} the week before` },
      ], sections: [{ title: 'Last 7 days against the 7 days before', columns: [{ key: 'metric', label: 'Metric' }, { key: 'current', label: 'Last 7 days', num: true }, { key: 'previous', label: 'Previous 7 days', num: true }, { key: 'change', label: 'Change', num: true }], rows }] };
    }
    case 'scorecard': {
      const rows = b.campaigns.map(c => { const s = b.byCampaign.get(c.id)!; return { campaign: c.name, status: c.status, enrolled: s.enrolled, contacted: s.contacted, acceptance: pct(s.accepted, s.contacted), reply: pct(s.replied, s.contacted), meetings: s.meetings, left: Math.max(0, s.enrolled - s.contacted), last: s.lastAt ? ago(s.lastAt) : '—', _r: s.contacted ? s.replied / s.contacted : 0 }; }).filter(r => r.enrolled).sort((x, y) => y._r - x._r);
      return { sections: [{ note: 'All time, best reply rate first. Rates are out of prospects contacted.', columns: [{ key: 'campaign', label: 'Campaign' }, { key: 'status', label: 'Status' }, { key: 'enrolled', label: 'Leads', num: true }, { key: 'contacted', label: 'Contacted', num: true }, { key: 'acceptance', label: 'Acceptance', num: true }, { key: 'reply', label: 'Reply rate', num: true }, { key: 'meetings', label: 'Meetings', num: true }, { key: 'left', label: 'Not yet contacted', num: true }, { key: 'last', label: 'Last activity' }], rows }] };
    }
    case 'hot': {
      const rows = [...b.byContact.entries()].filter(([, x]) => x.stage === 'interested' || meetingish(x.stage)).sort((x, y) => (y[1].at ?? '').localeCompare(x[1].at ?? '')).map(([id, x]) => ({ name: name(id), title: p.contacts.get(id)?.job_title ?? '', company: company(id), stage: STAGE_LABEL[x.stage], campaign: campaign(x.campaignId), last: x.at ? shortWhen(x.at) : '—' }));
      return { kpis: [{ label: 'Interested', value: String(rows.filter(r => r.stage === STAGE_LABEL.interested).length) }, { label: 'Meeting', value: String(rows.filter(r => r.stage === STAGE_LABEL.meeting).length) }, { label: 'Won', value: String(rows.filter(r => r.stage === STAGE_LABEL.won).length) }],
        sections: [{ note: 'Latest activity first. Mark outcomes in the Inbox to keep this list current.', columns: [{ key: 'name', label: 'Prospect' }, { key: 'title', label: 'Role' }, { key: 'company', label: 'Company' }, { key: 'stage', label: 'Stage' }, { key: 'campaign', label: 'Campaign' }, { key: 'last', label: 'Last activity' }], rows }] };
    }
    case 'senders': {
      const acc = new Map<string, { invites: number; messages: number; accepted: number; replied: number; contacted: Set<string>; meetings: number }>();
      const get = (id: string) => { let s = acc.get(id); if (!s) { s = { invites: 0, messages: 0, accepted: 0, replied: 0, contacted: new Set(), meetings: 0 }; acc.set(id, s); } return s; };
      for (const e of b.events) if (e.account_id && e.created_at >= since) { const s = get(e.account_id); if (e.kind === 'invite') s.invites++; else s.messages++; if (e.contact_id) s.contacted.add(e.contact_id); }
      for (const [cid, i] of invite) if (i.account && i.at >= since && connected.has(cid)) get(i.account).accepted++;
      for (const e of enrolls) { const id = e.sender_account_id ?? invite.get(e.contact_id)?.account; if (!id) continue; if (e.replied_at) get(id).replied++; const st = b.byContact.get(e.contact_id)?.stage; if (st && meetingish(st)) get(id).meetings++; }
      const rows = [...acc.entries()].map(([id, s]) => ({ account: p.accounts.get(id) ?? 'Removed account', invites: s.invites, accepted: s.accepted, acceptance: pct(s.accepted, s.invites), messages: s.messages, replied: s.replied, reply: pct(s.replied, s.contacted.size), meetings: s.meetings })).sort((x, y) => y.invites - x.invites);
      return { sections: [{ note: 'Acceptance is out of requests that account sent; reply rate is out of prospects it contacted.', columns: [{ key: 'account', label: 'LinkedIn account' }, { key: 'invites', label: 'Requests sent', num: true }, { key: 'accepted', label: 'Accepted', num: true }, { key: 'acceptance', label: 'Acceptance', num: true }, { key: 'messages', label: 'Messages sent', num: true }, { key: 'replied', label: 'Replies', num: true }, { key: 'reply', label: 'Reply rate', num: true }, { key: 'meetings', label: 'Meetings', num: true }], rows }] };
    }
    case 'waiting': {
      const rows = [...b.byContact.entries()].filter(([, x]) => x.lastMine === false && ['replied', 'interested', 'meeting'].includes(x.stage)).sort((x, y) => (x[1].at ?? '').localeCompare(y[1].at ?? '')).map(([id, x]) => ({ name: name(id), company: company(id), stage: STAGE_LABEL[x.stage], campaign: campaign(x.campaignId), waiting: x.at ? ago(x.at) : '—' }));
      return { kpis: [{ label: 'Waiting for your answer', value: String(rows.length), note: 'Their message is the latest one' }], sections: [{ note: 'Longest wait first. Answer these in the Inbox.', columns: [{ key: 'name', label: 'Prospect' }, { key: 'company', label: 'Company' }, { key: 'stage', label: 'Stage' }, { key: 'campaign', label: 'Campaign' }, { key: 'waiting', label: 'Waiting since' }], rows }] };
    }
    case 'pipeline': {
      const stages = [...BOARD_STAGES, 'lost'] as Stage[];
      const by = new Map<string, Record<string, number>>();
      for (const x of b.byContact.values()) { if (!x.campaignId) continue; const r = by.get(x.campaignId) ?? {}; r[x.stage] = (r[x.stage] ?? 0) + 1; by.set(x.campaignId, r); }
      const rows = [...by.entries()].map(([id, r]) => ({ campaign: campaign(id), ...Object.fromEntries(stages.map(s => [s, r[s] ?? 0])), total: stages.reduce((n, s) => n + (r[s] ?? 0), 0) })).sort((x, y) => y.total - x.total);
      return { sections: [{ note: 'Each prospect counted once, at their furthest stage.', columns: [{ key: 'campaign', label: 'Campaign' }, ...stages.map(s => ({ key: s, label: STAGE_LABEL[s], num: true })), { key: 'total', label: 'Total', num: true }], rows }] };
    }
    case 'segments': {
      const group = (keyOf: (cid: string) => string) => {
        const g = new Map<string, { contacted: number; accepted: number; replied: number; meetings: number }>();
        for (const e of enrolls) { const k = keyOf(e.contact_id); const s = g.get(k) ?? { contacted: 0, accepted: 0, replied: 0, meetings: 0 }; s.contacted++; if (e.connected_at) s.accepted++; if (e.replied_at) s.replied++; const st = b.byContact.get(e.contact_id)?.stage; if (st && meetingish(st)) s.meetings++; g.set(k, s); }
        return [...g.entries()].map(([k, s]) => ({ segment: k, contacted: s.contacted, acceptance: pct(s.accepted, s.contacted), reply: pct(s.replied, s.contacted), meetings: s.meetings, sample: s.contacted < 20 ? 'Small sample' : '', _r: s.contacted ? s.replied / s.contacted : 0 })).sort((x, y) => y._r - x._r);
      };
      const cols = (label: string) => [{ key: 'segment', label }, { key: 'contacted', label: 'Contacted', num: true }, { key: 'acceptance', label: 'Acceptance', num: true }, { key: 'reply', label: 'Reply rate', num: true }, { key: 'meetings', label: 'Meetings', num: true }, { key: 'sample', label: '' }];
      return { sections: [
        { title: 'By role', note: 'Grouped from job titles. Best reply rate first; fewer than 20 contacted is marked as a small sample.', columns: cols('Role'), rows: group(id => roleOf(p.contacts.get(id)?.job_title ?? null)) },
        { title: 'By industry', note: "From the company's industry on the prospect record.", columns: cols('Industry'), rows: group(id => p.contacts.get(id)?.companies?.industry?.trim() || 'Unknown') },
      ] };
    }
    case 'speed': {
      const toAccept: number[] = [], toReply: number[] = [], per = new Map<string, { a: number[]; r: number[] }>();
      for (const e of enrolls) {
        const inv = invite.get(e.contact_id)?.at, f = first.get(e.contact_id), s = per.get(e.campaign_id) ?? { a: [], r: [] };
        if (inv && e.connected_at && e.connected_at > inv) { const d = (Date.parse(e.connected_at) - Date.parse(inv)) / DAY; toAccept.push(d); s.a.push(d); }
        if (f && e.replied_at && e.replied_at > f) { const d = (Date.parse(e.replied_at) - Date.parse(f)) / DAY; toReply.push(d); s.r.push(d); }
        per.set(e.campaign_id, s);
      }
      const within = (xs: number[], d: number) => xs.length ? pct(xs.filter(x => x <= d).length, xs.length) : '—';
      const rows = [...per.entries()].filter(([, s]) => s.a.length || s.r.length).map(([id, s]) => ({ campaign: campaign(id), accepts: s.a.length, accept: days(median(s.a)), replies: s.r.length, reply: days(median(s.r)) }));
      return { kpis: [
        { label: 'Typical time to accept', value: days(median(toAccept)), note: `Median of ${toAccept.length} acceptances` },
        { label: 'Accepted within 3 days', value: within(toAccept, 3), note: 'Of those who accepted' },
        { label: 'Typical time to reply', value: days(median(toReply)), note: `From first touch, median of ${toReply.length}` },
        { label: 'Replied within 7 days', value: within(toReply, 7), note: 'Of those who replied' },
      ], sections: [{ title: 'By campaign', note: 'Medians, so one slow prospect does not skew them. Use these to set the wait before each follow-up.', columns: [{ key: 'campaign', label: 'Campaign' }, { key: 'accepts', label: 'Acceptances', num: true }, { key: 'accept', label: 'Time to accept', num: true }, { key: 'replies', label: 'Replies', num: true }, { key: 'reply', label: 'Time to reply', num: true }], rows }] };
    }
    case 'timing': {
      const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
      const bands: [string, number, number][] = [['Before 9 am', 0, 9], ['9 – 11 am', 9, 11], ['11 am – 1 pm', 11, 13], ['1 – 3 pm', 13, 15], ['3 – 5 pm', 15, 17], ['5 – 7 pm', 17, 19], ['After 7 pm', 19, 24]];
      const byDay = names.map(() => ({ sent: 0, acc: 0 })), byBand = bands.map(() => ({ sent: 0, acc: 0 }));
      for (const [cid, i] of invite) {
        if (i.at < since) continue;
        const d = ist(i.at), ok = connected.has(cid);
        const day = byDay[d.getUTCDay()]!; day.sent++; if (ok) day.acc++;
        const h = d.getUTCHours(), band = byBand[bands.findIndex(([, a, z]) => h >= a && h < z)]!; band.sent++; if (ok) band.acc++;
      }
      const best = (xs: { sent: number; acc: number }[], labels: string[]) => { let k = -1, r = -1; xs.forEach((x, i) => { if (x.sent >= 10 && x.acc / x.sent > r) { r = x.acc / x.sent; k = i; } }); return k < 0 ? '—' : labels[k]!; };
      const cols = (label: string) => [{ key: 'slot', label }, { key: 'sent', label: 'Requests sent', num: true }, { key: 'accepted', label: 'Accepted', num: true }, { key: 'acceptance', label: 'Acceptance', num: true }];
      return { kpis: [{ label: 'Best day', value: best(byDay, names), note: 'Highest acceptance, 10+ requests' }, { label: 'Best time of day', value: best(byBand, bands.map(x => x[0])), note: 'India time' }],
        sections: [
          { title: 'By day the request was sent', columns: cols('Day'), rows: [1, 2, 3, 4, 5, 6, 0].map(i => ({ slot: names[i]!, sent: byDay[i]!.sent, accepted: byDay[i]!.acc, acceptance: pct(byDay[i]!.acc, byDay[i]!.sent) })) },
          { title: 'By time of day (India time)', columns: cols('Time'), rows: bands.map(([l], i) => ({ slot: l, sent: byBand[i]!.sent, accepted: byBand[i]!.acc, acceptance: pct(byBand[i]!.acc, byBand[i]!.sent) })) },
        ] };
    }
    case 'runway': {
      const weekAgo = new Date(now - 7 * DAY).toISOString(), stale = new Date(now - 14 * DAY).toISOString();
      const rows = b.campaigns.map(c => {
        const es = b.enrollments.filter(e => e.campaign_id === c.id);
        const contacted = es.filter(e => first.has(e.contact_id)).length, left = es.length - contacted;
        const pace = es.filter(e => (first.get(e.contact_id) ?? '') >= weekAgo).length / 7;
        const pending = es.filter(e => { const i = invite.get(e.contact_id)?.at; return i && i < stale && !e.connected_at; }).length;
        return { campaign: c.name, status: c.status, enrolled: es.length, left, pace: pace ? `${pace.toFixed(1)} / day` : '—', runway: !left ? 'Finished' : pace ? `${Math.ceil(left / pace)} days` : 'Not sending', pending, _d: !left ? -1 : pace ? left / pace : 9999 };
      }).filter(r => r.enrolled).sort((x, y) => x._d - y._d);
      const totalLeft = rows.reduce((n, r) => n + r.left, 0), totalPending = rows.reduce((n, r) => n + r.pending, 0);
      return { kpis: [{ label: 'Leads not yet contacted', value: String(totalLeft), note: 'Across all campaigns' }, { label: 'Running out within 7 days', value: String(rows.filter(r => r._d >= 0 && r._d <= 7).length), note: 'Campaigns to refill soon' }, { label: 'Requests pending 14+ days', value: String(totalPending), note: 'Consider withdrawing them' }],
        sections: [{ note: 'Pace is new prospects contacted per day over the last 7 days. Soonest to run out first.', columns: [{ key: 'campaign', label: 'Campaign' }, { key: 'status', label: 'Status' }, { key: 'enrolled', label: 'Leads', num: true }, { key: 'left', label: 'Not yet contacted', num: true }, { key: 'pace', label: 'Pace', num: true }, { key: 'runway', label: 'Runs out in', num: true }, { key: 'pending', label: 'Pending 14+ days', num: true }], rows }] };
    }
  }
}

/** The template gallery: basic to advanced, plus "Build your own". */
export function TemplateGallery() {
  const levels: Level[] = ['Basic', 'Standard', 'Advanced'];
  const text: Record<Level, string> = { Basic: 'Quick answers anyone on the team can read', Standard: 'For managers running several accounts or campaigns', Advanced: 'Analysis to improve targeting, timing and planning' };
  return (
    <div className="space-y-8">
      {levels.map(level => (
        <section key={level} aria-labelledby={`level-${level}`}>
          <div className="flex flex-wrap items-baseline gap-x-3"><h2 id={`level-${level}`} className="text-lg font-semibold">{level}</h2><p className="text-sm text-muted-foreground">{text[level]}</p></div>
          <div className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {TEMPLATES.filter(t => t.level === level).map(t => (
              <Link key={t.key} to="/reports" search={p => ({ ...p, tab: 'custom' as const, template: t.key })} className="surface group flex flex-col p-5 transition hover:border-primary hover:shadow-soft">
                <span className="grid size-10 place-items-center rounded-xl bg-accent text-primary"><t.icon className="size-5" /></span>
                <span className="mt-4 font-semibold group-hover:text-primary">{t.title}</span>
                <span className="mt-1 flex-1 text-sm text-muted-foreground">{t.question}</span>
                <span className="mt-4 text-xs text-muted-foreground">Best for: {t.bestFor}</span>
              </Link>
            ))}
          </div>
        </section>
      ))}
      <section aria-labelledby="level-custom">
        <h2 id="level-custom" className="text-lg font-semibold">Custom</h2>
        <Link to="/reports" search={p => ({ ...p, tab: 'custom' as const, template: 'custom' })} className="surface mt-3 flex max-w-xl items-center gap-4 p-5 transition hover:border-primary">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-primary"><Wrench className="size-5" /></span>
          <span><span className="block font-semibold">Build your own</span><span className="block text-sm text-muted-foreground">Pick a channel, campaigns, dates and the metrics you want; save it to reuse.</span></span>
        </Link>
      </section>
    </div>
  );
}
