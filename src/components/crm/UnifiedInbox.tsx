import { queryOptions, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { Flame, Linkedin, Mail, MessageCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { listUnifiedInbox } from '@/lib/unified-inbox.functions';
import type { InboxChannel } from '@/lib/unified-inbox';
import { ListPagination } from './ListPagination';
import { usePagination } from '@/hooks/usePagination';

const options = queryOptions({ queryKey: ['unified-inbox'], queryFn: () => listUnifiedInbox(), refetchInterval: 60000 });
const icons = { linkedin: Linkedin, email: Mail, whatsapp: MessageCircle } as const;
const filters = [['all', 'All'], ['hot', 'Hot'], ['linkedin', 'LinkedIn'], ['email', 'Email'], ['whatsapp', 'WhatsApp']] as const;

export function UnifiedInbox({ onOpen }: { onOpen: (c: InboxChannel, id?: string) => void }) {
  const { data, isLoading, error } = useQuery(options);
  const [filter, setFilter] = useState<(typeof filters)[number][0]>('all');
  const rows = useMemo(() => (data ?? []).filter(r => filter === 'all' || (filter === 'hot' ? r.hot : r.channel === filter)), [data, filter]);
  const pages = usePagination(rows, filter);
  return <div className="space-y-4">
    <div className="flex flex-wrap gap-2">{filters.map(([v, l]) => <Button key={v} size="sm" variant={filter === v ? 'default' : 'outline'} onClick={() => setFilter(v)}>{l}</Button>)}</div>
    {isLoading ? <p className="text-sm text-muted-foreground">Loading conversations…</p> : error ? <p className="text-sm text-destructive">{(error as Error).message}</p> :
      <div className="divide-y border-y">{pages.pageRows.length ? pages.pageRows.map(r => { const Icon = icons[r.channel]; return <div key={r.key} className="flex items-center gap-3 py-3">
        <Icon className="size-4 shrink-0 text-primary" aria-label={r.channel} />
        <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{r.contactId ? <Link to="/contacts/$id" params={{ id: r.contactId }} className="hover:underline">{r.name}</Link> : r.name}{r.hot && <Badge variant="secondary" className="ml-2"><Flame className="mr-1 size-3" />Hot</Badge>}</p><p className="truncate text-xs text-muted-foreground">{r.preview}</p></div>
        <span className="hidden text-xs text-muted-foreground sm:block">{new Date(r.at).toLocaleString()}</span>
        <Button size="sm" variant="ghost" onClick={() => onOpen(r.channel, r.channel === 'email' ? r.key.slice(3) : undefined)}>Open</Button>
      </div>; }) : <p className="py-8 text-center text-sm text-muted-foreground">No replies yet</p>}</div>}
    <ListPagination {...pages} />
  </div>;
}
