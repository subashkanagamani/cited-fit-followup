import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { Inbox } from '@/components/crm/Inbox';
import { InboxViewSwitch, WebsiteChatInbox } from '@/components/crm/WebsiteChatInbox';
import { pageHead } from '@/lib/page-head';

export const Route = createFileRoute('/_authenticated/inbox')({
  validateSearch: z.object({ c: z.string().max(600).optional(), view: z.enum(['chats']).optional() }),
  head: () => pageHead('Inbox', 'Every reply from LinkedIn, email, WhatsApp and your website chat in one place, starting with the ones waiting for you.'),
  component: InboxPage,
});

/** One Inbox, two views: campaign conversations (LinkedIn, email, WhatsApp) and website chats. */
function InboxPage() {
  const { c, view } = Route.useSearch();
  const navigate = Route.useNavigate();
  const switcher = <InboxViewSwitch view={view === 'chats' ? 'chats' : 'messages'} onView={v => navigate({ search: v === 'chats' ? { view: 'chats' } : {}, replace: true })} />;
  return view === 'chats'
    ? <WebsiteChatInbox selectedId={c} onSelect={id => navigate({ search: id ? { view: 'chats', c: id } : { view: 'chats' }, replace: true })} switcher={switcher} />
    : <Inbox selectedKey={c} switcher={switcher} onSelect={key => navigate({ search: key ? { c: key } : {}, replace: true })} />;
}
