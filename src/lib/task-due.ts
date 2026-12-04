import { queryOptions, useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useRows } from './crm-data';
import { useNeedsReply } from './inbox-queries';

export type When = 'today' | 'overdue' | 'upcoming' | 'done';

/** Where a task sits on the Tasks page; Home counts with the same rule. */
export function whenOf(due: string | null, done: boolean, now = new Date()): When {
  if (done) return 'done';
  if (!due) return 'upcoming';
  const start = new Date(now); start.setHours(0, 0, 0, 0);
  const t = new Date(due).getTime();
  return t < start.getTime() ? 'overdue' : t < start.getTime() + 86400000 ? 'today' : 'upcoming';
}

/** LinkedIn steps a person has to do by hand. */
export const manualSteps = queryOptions({
  queryKey: ['linkedin_tasks', 'manual'],
  queryFn: async () => { const { data, error } = await supabase.from('linkedin_tasks').select('*').eq('automated', false).in('status', ['pending', 'done']).order('due_at').limit(500); if (error) throw error; return data ?? []; },
});

/** What the Tasks page lists as due: manual LinkedIn steps, own tasks and replies waiting for an answer. */
export function useDueCounts() {
  const { data: tasks = [] } = useRows('tasks');
  const { data: steps = [] } = useQuery(manualSteps);
  const { data: replies = [] } = useNeedsReply();
  const own = [...steps.map(s => whenOf(s.due_at, s.status === 'done')), ...tasks.filter(t => t.status !== 'cancelled').map(t => whenOf(t.due_at, t.status === 'completed'))];
  const today = own.filter(w => w === 'today').length, overdue = own.filter(w => w === 'overdue').length;
  return { own: today + overdue, replies: replies.length, due: today + overdue + replies.length };
}
