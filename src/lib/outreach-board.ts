import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { STAGE_RANK, stageOf, type Stage } from './prospect-stage';
import { sendingDayStart } from './sending-limits';

type Campaign = { id: string; name: string; status: string; sender_account_id: string | null; created_at: string; updated_at: string; scheduled_start: string | null; requires_approval: boolean; approval_status: string };
type Enrollment = { id: string; campaign_id: string; contact_id: string; connected_at: string | null; replied_at: string | null; outcome: string; sender_account_id: string | null; variant: string };
type Event = { id: string; contact_id: string | null; account_id: string | null; kind: string; created_at: string };
type Conversation = { contact_id: string | null; account_id: string; classification: string; preview_at: string | null; preview_mine: boolean };
export type ProspectProgress = { stage: Stage; campaignId: string; accountId: string | null; at: string | null; enrollmentId: string; invitedAt: string | null; connectedAt: string | null; repliedAt: string | null; lastMine: boolean | null };
export type CampaignProgress = { enrolled: number; contacted: number; accepted: number; replied: number; meetings: number; lastAt: string | null };

/** Reads every row, 1,000 at a time, because one request never returns more than that. */
export async function all<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < 50000; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

const later = (a: string | null, b: string | null | undefined) => (b && (!a || b > a) ? b : a);

/** Pure roll-up so every screen derives stages and campaign progress the same way. */
export function buildBoard(campaigns: Campaign[], enrollments: Enrollment[], events: Event[], conversations: Conversation[]) {
  const first = new Map<string, string>(), last = new Map<string, string>(), invited = new Map<string, string>();
  for (const e of events) {
    if (!e.contact_id) continue;
    const f = first.get(e.contact_id); if (!f || e.created_at < f) first.set(e.contact_id, e.created_at);
    const l = last.get(e.contact_id); if (!l || e.created_at > l) last.set(e.contact_id, e.created_at);
    if (e.kind === 'invite') invited.set(e.contact_id, later(invited.get(e.contact_id) ?? null, e.created_at) ?? e.created_at);
  }
  const talk = new Map<string, Conversation>();
  for (const c of conversations) if (c.contact_id) { const p = talk.get(c.contact_id); if (!p || (c.preview_at ?? '') > (p.preview_at ?? '')) talk.set(c.contact_id, c); }
  let pendingInvites = 0;
  const byContact = new Map<string, ProspectProgress>();
  const byCampaign = new Map<string, CampaignProgress>(campaigns.map(c => [c.id, { enrolled: 0, contacted: 0, accepted: 0, replied: 0, meetings: 0, lastAt: null }]));
  for (const e of enrollments) {
    const chat = talk.get(e.contact_id);
    const contacted = first.has(e.contact_id);
    const stage = stageOf({ contacted, connected_at: e.connected_at, replied_at: e.replied_at, outcome: e.outcome, classification: chat?.classification ?? null });
    const at = [e.replied_at, e.connected_at, last.get(e.contact_id), chat?.preview_at].reduce<string | null>(later, null);
    if (invited.has(e.contact_id) && !e.connected_at) pendingInvites++;
    const stat = byCampaign.get(e.campaign_id);
    if (stat) { stat.enrolled++; if (contacted) stat.contacted++; if (e.connected_at) stat.accepted++; if (e.replied_at) stat.replied++; if (stage === 'meeting') stat.meetings++; stat.lastAt = later(stat.lastAt, at); }
    const prev = byContact.get(e.contact_id);
    if (!prev || STAGE_RANK[stage] > STAGE_RANK[prev.stage]) byContact.set(e.contact_id, { stage, campaignId: e.campaign_id, accountId: e.sender_account_id ?? chat?.account_id ?? null, at, enrollmentId: e.id, invitedAt: invited.get(e.contact_id) ?? null, connectedAt: e.connected_at, repliedAt: e.replied_at, lastMine: chat ? chat.preview_mine : null });
  }
  // Same day as the sending limiter, so "sent today" always matches what the limit counts.
  const todayIso = sendingDayStart().toISOString(), weekIso = new Date(Date.now() - 7 * 86400000).toISOString();
  const sentToday = new Map<string, { invite: number; message: number }>();
  for (const e of events) if (e.account_id && e.created_at >= todayIso) { const s = sentToday.get(e.account_id) ?? { invite: 0, message: 0 }; if (e.kind === 'invite') s.invite++; else s.message++; sentToday.set(e.account_id, s); }
  return { campaigns, enrollments, events, byContact, byCampaign, sentToday, pendingInvites, contacted: first.size, newThisWeek: [...first.values()].filter(v => v >= weekIso).length, campaignName: new Map(campaigns.map(c => [c.id, c.name])) };
}

/** One cached read of campaign progress shared by Home, Campaigns, Prospects, Pipeline, Inbox and Reports. */
export function useOutreachBoard() {
  return useQuery({
    queryKey: ['outreach-board'], staleTime: 60000,
    queryFn: async () => {
      const [campaigns, enrollments, events, conversations, outcomes] = await Promise.all([
        all<Campaign>((a, b) => supabase.from('linkedin_campaigns').select('id,name,status,sender_account_id,created_at,updated_at,scheduled_start,requires_approval,approval_status').order('created_at', { ascending: false }).range(a, b)),
        all<Enrollment>((a, b) => supabase.from('linkedin_enrollments').select('id,campaign_id,contact_id,connected_at,replied_at,outcome,sender_account_id,variant').order('id').range(a, b)),
        all<Event>((a, b) => supabase.from('outreach_action_events').select('id,contact_id,account_id,kind,created_at').in('kind', ['invite', 'message']).in('status', ['sent', 'uncertain']).order('id').range(a, b)),
        all<Conversation>((a, b) => supabase.from('outreach_conversations').select('contact_id,account_id,classification,preview_at,preview_mine').not('contact_id', 'is', null).order('id').range(a, b)),
        all<{ contact_id: string; stage: string; updated_at: string }>((a,b) => supabase.from('lead_pipeline').select('contact_id,stage,updated_at').order('contact_id').range(a,b)),
      ]);
      const board = buildBoard(campaigns, enrollments, events, conversations);
      for (const o of outcomes) {
        const map: Record<string, Stage> = { hot: 'interested', demo: 'meeting', won: 'won', lost: 'lost', unqualified: 'lost' };
        const stage = map[o.stage];
        if (!stage) continue;
        const prev = board.byContact.get(o.contact_id);
        board.byContact.set(o.contact_id, prev ? { ...prev, stage, at: later(prev.at, o.updated_at) } : { stage, at: o.updated_at, campaignId: '', accountId: null, enrollmentId: '', invitedAt: null, connectedAt: null, repliedAt: null, lastMine: null });
      }
      return board;
    },
  });
}
