import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { needsReply, type InboxItem } from "./unified-inbox";

// "Unread" = a reply you haven't opened yet. Opening a conversation marks its latest message as seen
// for you (saved on your own account, so every device agrees); a newer reply makes it unread again.
// "Needs reply" stays a separate filter: opened but still unanswered conversations.

type Seen = Record<string, string>;
const KEY = ["inbox-seen"] as const;
const MAX = 400;

async function loadSeen(): Promise<Seen> {
  const { data } = await supabase.auth.getUser();
  const raw = (data.user?.user_metadata as { inbox_seen?: unknown } | undefined)?.inbox_seen;
  return raw && typeof raw === "object" ? (raw as Seen) : {};
}

export function useInboxSeen() {
  return useQuery({ queryKey: KEY, queryFn: loadSeen, staleTime: 60_000 });
}

export const isUnread = (i: Pick<InboxItem, "key" | "at" | "mine" | "classification">, seen: Seen | undefined) =>
  needsReply(i) && !(seen?.[i.key] && seen[i.key]! >= i.at);

let saving: ReturnType<typeof setTimeout> | undefined;

/** Mark a conversation's latest message as opened: the counts drop at once, the save follows. */
export function useMarkSeen() {
  const qc = useQueryClient();
  return useCallback((item: Pick<InboxItem, "key" | "at"> | undefined) => {
    if (!item) return;
    const seen = qc.getQueryData<Seen>(KEY) ?? {};
    if (seen[item.key] && seen[item.key]! >= item.at) return;
    // Keep the newest entries only, so the saved list stays small.
    const next = Object.fromEntries(Object.entries({ ...seen, [item.key]: item.at }).sort((a, b) => String(b[1]).localeCompare(String(a[1]))).slice(0, MAX));
    qc.setQueryData(KEY, next);
    clearTimeout(saving);
    saving = setTimeout(() => { void supabase.auth.updateUser({ data: { inbox_seen: qc.getQueryData<Seen>(KEY) ?? next } }); }, 600);
  }, [qc]);
}
