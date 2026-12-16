import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { MessageSquareText } from 'lucide-react';
import { z } from 'zod';
import { Inbox } from '@/components/crm/Inbox';
import { supabase } from '@/integrations/supabase/client';
import { pageHead } from '@/lib/page-head';

export const Route = createFileRoute('/_authenticated/inbox')({
  validateSearch: z.object({ c: z.string().max(600).optional() }),
  head: () => pageHead('Inbox', 'Every reply from LinkedIn, email and WhatsApp in one place, starting with the ones waiting for you.'),
  component: InboxPage,
});

/** Website chats live on their own page; the Inbox links to it and shows how many visitors are waiting. */
function WebsiteChatsLink() {
  const { data } = useQuery({
    queryKey: ['chat-waiting-count'], refetchInterval: 15000,
    queryFn: async () => {
      const { data: ws } = await supabase.rpc('current_workspace_id');
      const t = (supabase as unknown as { from: (t: string) => any }); // eslint-disable-line @typescript-eslint/no-explicit-any
      const [{ count: waiting }, { count: any }] = await Promise.all([
        t.from('chat_conversations').select('id', { count: 'exact', head: true }).eq('workspace_id', ws).eq('status', 'waiting'),
        t.from('chat_conversations').select('id', { count: 'exact', head: true }).eq('workspace_id', ws),
      ]);
      return { waiting: waiting ?? 0, any: any ?? 0 };
    },
  });
  if (!data?.any) return null;
  return (
    <Link to="/chats" className={`mb-3 flex items-center gap-2 rounded-lg border px-3 py-2 text-sm hover:bg-muted ${data.waiting ? 'border-destructive/40 bg-destructive/5' : ''}`}>
      <MessageSquareText className="size-4" />
      <span className="font-medium">Website chats</span>
      <span className="text-muted-foreground">{data.waiting ? `${data.waiting} visitor${data.waiting > 1 ? 's' : ''} waiting for your team` : 'Open conversations from your website chatbot'}</span>
    </Link>
  );
}

function InboxPage() {
  const { c } = Route.useSearch();
  const navigate = Route.useNavigate();
  return <><WebsiteChatsLink /><Inbox selectedKey={c} onSelect={key => navigate({ search: key ? { c: key } : {}, replace: true })} /></>;
}
