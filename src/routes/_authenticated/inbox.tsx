import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { Inbox } from '@/components/crm/Inbox';
import { pageHead } from '@/lib/page-head';

export const Route = createFileRoute('/_authenticated/inbox')({
  validateSearch: z.object({ c: z.string().max(600).optional() }),
  head: () => pageHead('Inbox', 'Every reply from LinkedIn, email and WhatsApp in one place, starting with the ones waiting for you.'),
  component: InboxPage,
});

function InboxPage() {
  const { c } = Route.useSearch();
  const navigate = Route.useNavigate();
  return <Inbox selectedKey={c} onSelect={key => navigate({ search: key ? { c: key } : {}, replace: true })} />;
}
