import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';

export async function replyKnowledge(sb: SupabaseClient<Database>, workspace: string, projectId?: string | null) {
  const { data: settings, error } = await sb.from('outreach_settings').select('offer,tone,booking_url,offering_profile,ai_paused_reason').eq('workspace_id', workspace).maybeSingle();
  if (error) throw error;
  if (settings?.ai_paused_reason) throw new Error(settings.ai_paused_reason);
  if (!projectId) return { offer: JSON.stringify({ offer: settings?.offer ?? '', profile: settings?.offering_profile ?? {} }), tone: settings?.tone ?? 'Professional and concise', bookingUrl: settings?.booking_url ?? '', facts: '' };
  const [project, knowledge] = await Promise.all([
    sb.from('client_projects').select('name,status,profile,booking_url').eq('id', projectId).eq('workspace_id', workspace).single(),
    sb.from('project_knowledge').select('title,body').eq('project_id', projectId).eq('workspace_id', workspace).order('created_at').limit(100),
  ]);
  if (project.error || !project.data) throw new Error('Project unavailable in this workspace');
  if (knowledge.error) throw knowledge.error;
  if (['failed', 'archived'].includes(project.data.status)) throw new Error('Project unavailable or archived');
  return { offer: JSON.stringify(project.data.profile), tone: settings?.tone ?? 'Professional and concise', bookingUrl: project.data.booking_url, facts: JSON.stringify({ project: project.data.name, facts: knowledge.data }).slice(0, 30000) };
}