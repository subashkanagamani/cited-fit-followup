import { queryOptions, useQuery } from '@tanstack/react-query';
import { listUnifiedInbox } from './unified-inbox.functions';
import { needsReply } from './unified-inbox';

/** Saved conversation list: answers at once, used for counts and for the first paint of the Inbox. */
export const cachedInbox = queryOptions({ queryKey: ['unified-inbox', 'cached'], queryFn: () => listUnifiedInbox({ data: { refresh: false } }), staleTime: 60000, refetchInterval: 120000 });
/** Same list after fetching the newest messages; slower, so it loads behind the saved one. */
export const freshInbox = queryOptions({ queryKey: ['unified-inbox', 'fresh'], queryFn: () => listUnifiedInbox({ data: { refresh: true } }), staleTime: 60000, refetchInterval: 180000 });

/** Conversations where the prospect wrote last and nobody has handled it. */
export function useNeedsReply(enabled = true) {
  return useQuery({ ...cachedInbox, enabled, select: rows => rows.filter(needsReply) });
}
