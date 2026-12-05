import { createFileRoute, redirect } from '@tanstack/react-router';
// Retired screen: saved links keep working; historical records are preserved.
export const Route = createFileRoute('/_authenticated/lead-pipeline')({ beforeLoad: () => { throw redirect({ to: '/pipeline', replace: true }); } });
