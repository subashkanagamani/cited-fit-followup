import { createFileRoute, redirect } from '@tanstack/react-router';
import { z } from 'zod';

// Old address: website chats are a view of the Inbox now.
export const Route = createFileRoute('/_authenticated/chats')({
  validateSearch: z.object({ c: z.string().uuid().optional() }),
  beforeLoad: ({ search }) => { throw redirect({ to: '/inbox', search: search.c ? { view: 'chats' as const, c: search.c } : { view: 'chats' as const }, replace: true }); },
});
