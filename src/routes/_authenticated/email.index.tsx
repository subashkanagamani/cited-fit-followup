import { createFileRoute, redirect } from '@tanstack/react-router';

// Email campaigns are listed in Campaigns (Email filter); this address stays so saved links still work.
export const Route = createFileRoute('/_authenticated/email/')({ beforeLoad: () => { throw redirect({ to: '/campaigns', search: { type: 'email' } }); } });
