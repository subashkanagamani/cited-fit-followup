import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { supabase } from '@/integrations/supabase/client';
import { listLeadResearch } from './lead-research.functions';

/**
 * An AI campaign starts as a research batch (lead_research_jobs): AI researches each lead and writes their messages,
 * a person approves them, then "Launch" turns the approved messages into a normal campaign. That campaign remembers
 * its batch (linkedin_campaigns.ai_brief.research_job_id, email_sequences.settings.research_job_id) and its steps carry
 * per-lead messages ("personalized"), which is how the Campaigns page tells AI campaigns from manual ones.
 */
const record = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});

export const researchJobOf = (c: { ai_brief?: unknown; settings?: unknown }) => {
  const id = record(c.ai_brief)['research_job_id'] ?? record(c.settings)['research_job_id'];
  return typeof id === 'string' ? id : null;
};

export function isAiCampaign(c: { steps?: unknown; ai_brief?: unknown; settings?: unknown }) {
  if (researchJobOf(c)) return true;
  const steps = Array.isArray(c.steps) ? c.steps : [];
  return steps.some(s => {
    if (typeof s === 'string') { try { return !!record(JSON.parse(s))['personalized']; } catch { return false; } }
    return !!record(s)['personalized'];
  });
}

export type AiStage = 'researching' | 'review' | 'paused' | 'stopped';
export type AiDraft = { id: string; name: string; channel: 'email' | 'linkedin'; stage: AiStage; total: number; done: number; ready: number; approved: number; setAside: number; createdAt: string; pauseReason: string };

export const stageLabel: Record<AiStage, string> = { researching: 'Researching leads', review: 'Ready to review', paused: 'Paused', stopped: 'Stopped' };

/** AI campaigns still being drafted: research batches that have not been launched as a campaign yet. */
export function useAiDrafts() {
  const list = useServerFn(listLeadResearch);
  return useQuery({
    queryKey: ['ai-campaign-drafts'],
    refetchInterval: 15000,
    queryFn: async (): Promise<AiDraft[]> => {
      const jobs = (await list()).filter(j => j.state !== 'cancelled');
      if (!jobs.length) return [];
      const ids = jobs.map(j => j.id);
      const [items, li, seq] = await Promise.all([
        supabase.from('lead_research_items').select('job_id,state,approved').in('job_id', ids).limit(10000),
        supabase.from('linkedin_campaigns').select('ai_brief').in('ai_brief->>research_job_id', ids),
        supabase.from('email_sequences').select('settings').in('settings->>research_job_id', ids),
      ]);
      for (const r of [items, li, seq]) if (r.error) throw r.error;
      const launched = new Set([...(li.data ?? []), ...(seq.data ?? [])].map(c => researchJobOf(c)).filter(Boolean));
      return jobs.filter(j => !launched.has(j.id)).map(j => {
        const mine = (items.data ?? []).filter(i => i.job_id === j.id);
        const done = mine.filter(i => ['review', 'blocked', 'failed'].includes(i.state)).length;
        const channel = record(j.brief)['channel'] === 'linkedin' ? 'linkedin' : 'email';
        const stage: AiStage = j.state === 'paused' ? 'paused' : j.state === 'failed' ? 'stopped' : done < mine.length ? 'researching' : 'review';
        return { id: j.id, name: j.name, channel, stage, total: mine.length, done, ready: mine.filter(i => i.state === 'review').length, approved: mine.filter(i => i.approved).length, setAside: mine.filter(i => i.state === 'blocked').length, createdAt: j.created_at, pauseReason: j.pause_reason };
      });
    },
  });
}

/** The campaign an AI batch was launched as, if any. */
export async function launchedCampaign(jobId: string): Promise<{ id: string; channel: 'linkedin' | 'email'; status: string } | null> {
  const [li, seq] = await Promise.all([
    supabase.from('linkedin_campaigns').select('id,status').eq('ai_brief->>research_job_id', jobId).maybeSingle(),
    supabase.from('email_sequences').select('id,status').eq('settings->>research_job_id', jobId).maybeSingle(),
  ]);
  if (li.error) throw li.error;
  if (seq.error) throw seq.error;
  if (li.data) return { id: li.data.id, channel: 'linkedin', status: li.data.status };
  if (seq.data) return { id: seq.data.id, channel: 'email', status: seq.data.status };
  return null;
}
