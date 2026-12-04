import { createFileRoute, redirect } from '@tanstack/react-router';

// Custom reports now live as a tab inside Reports; the old address still works.
export const Route = createFileRoute('/_authenticated/report-builder')({ beforeLoad: () => { throw redirect({ to: '/reports', search: { tab: 'custom' } }); } });
