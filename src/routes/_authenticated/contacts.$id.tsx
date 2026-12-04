import { createFileRoute, redirect } from '@tanstack/react-router';

// Old address kept so saved links still work.
export const Route = createFileRoute('/_authenticated/contacts/$id')({ beforeLoad: ({ params }) => { throw redirect({ to: '/prospects/$id', params: { id: params.id } }); } });
