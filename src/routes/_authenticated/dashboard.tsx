import { createFileRoute, redirect } from '@tanstack/react-router';

// Old address kept so saved links still work.
export const Route = createFileRoute('/_authenticated/dashboard')({ beforeLoad: () => { throw redirect({ to: '/home' }); } });
