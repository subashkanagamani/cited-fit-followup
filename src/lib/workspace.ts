import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export function useWorkspace() {
  return useQuery({ queryKey: ['outreach-settings'], queryFn: async () => {
    const { data, error } = await supabase.from('outreach_settings').select('*').maybeSingle();
    if (error) throw error;
    return data;
  } });
}

export function useWorkspaceRole() {
  return useQuery({ queryKey: ['workspace-role'], queryFn: async () => {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError) throw userError;
    const { data: workspaceId, error: workspaceError } = await supabase.rpc('current_workspace_id');
    if (workspaceError) throw workspaceError;
    if (!workspaceId) return null;
    const { data, error } = await supabase.from('saas_workspace_members').select('role').eq('user_id', userData.user.id).eq('workspace_id', workspaceId).maybeSingle();
    if (error) throw error;
    return data?.role ?? null;
  } });
}

export const WORKSPACE_GOALS = ['Book sales meetings', 'Grow my network', 'Recruit talent', 'Promote my product', 'Something else'];
export const TIMEZONES = ['Asia/Kolkata', 'UTC', 'Europe/London', 'Europe/Stockholm', 'America/New_York', 'America/Los_Angeles', 'Asia/Singapore', 'Australia/Sydney'];