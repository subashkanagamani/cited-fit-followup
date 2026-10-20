import { useQuery, useQueryClient } from '@tanstack/react-query';
import { History, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';
import { Button } from '@/components/ui/button';
import { usePagination } from '@/hooks/usePagination';
import { ListPagination } from './ListPagination';

export function SearchHistory({ onApply }: { onApply: (config: Json) => void }) {
  const qc = useQueryClient();
  const { data = [], error } = useQuery({ queryKey: ['people-search-history'], queryFn: async () => {
    const { data, error } = await supabase.from('people_search_history').select('*').order('created_at', { ascending: false });
    if (error) throw error;
    return data ?? [];
  } });
  const pages = usePagination(data);
  return <details className="border-b py-3"><summary className="cursor-pointer text-sm font-medium"><History className="mr-2 inline size-4" />Search history</summary>
    {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
    {!data.length && <p className="py-3 text-xs text-muted-foreground">No previous searches</p>}
    {pages.pageRows.map(item => <div key={item.id} className="flex items-center gap-2 border-b py-2">
      <Button variant="ghost" className="h-auto min-w-0 flex-1 justify-start whitespace-normal text-left" onClick={() => onApply(item.config)}><span><span className="block">{item.label}</span><span className="text-xs text-muted-foreground">{new Date(item.created_at).toLocaleString()} · {item.result_count ?? 'Unknown'} results</span></span></Button>
      <Button variant="ghost" size="icon" aria-label="Delete search history entry" onClick={async () => { const { error } = await supabase.from('people_search_history').delete().eq('id', item.id); if (error) toast.error(error.message); else qc.invalidateQueries({ queryKey: ['people-search-history'] }); }}><Trash2 /></Button>
    </div>)}<ListPagination {...pages} />
  </details>;
}