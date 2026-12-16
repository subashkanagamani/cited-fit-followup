import { createFileRoute, redirect } from '@tanstack/react-router';

// Old address: LinkedIn, email and WhatsApp are managed in Settings → Channels.
export const Route = createFileRoute('/_authenticated/integrations')({
  beforeLoad: () => { throw redirect({ to: '/settings', search: { tab: 'accounts' }, replace: true }); },
});
