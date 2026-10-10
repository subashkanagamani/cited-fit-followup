import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export function useWorkspace() {
  return useQuery({ queryKey: ['outreach-settings'], queryFn: async () => {
    const { data, error } = await supabase.from('outreach_settings').select('*').eq('id', 'workspace').maybeSingle();
    if (error) throw error;
    return data;
  } });
}

export const WORKSPACE_GOALS = ['Book sales meetings', 'Grow my network', 'Recruit talent', 'Promote my product', 'Something else'];
export const TIMEZONES = ['Asia/Kolkata', 'UTC', 'Europe/London', 'Europe/Stockholm', 'America/New_York', 'America/Los_Angeles', 'Asia/Singapore', 'Australia/Sydney'];