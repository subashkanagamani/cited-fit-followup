import { useEffect, useState } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { MessageSquare, RefreshCw, Search, Send } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/hooks/useAuth";
import { listUnipileAccounts } from "@/lib/integrations.functions";
import { linkedinInbox, linkedinMessages, replyLinkedinMessage } from "@/lib/linkedin.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

const chatName = (chat: Record<string, unknown>) => String(chat["name"] || chat["subject"] || chat["attendee_name"] || "LinkedIn conversation");

export function LinkedinInbox() {
  const { user } = useSession();
  const qc = useQueryClient();
  const list = useServerFn(listUnipileAccounts);
  const getInbox = useServerFn(linkedinInbox);
  const getMessages = useServerFn(linkedinMessages);
  const reply = useServerFn(replyLinkedinMessage);
  const { data: accounts = [] } = useQuery({ queryKey: ["unipile-accounts"], queryFn: () => list() });
  const mine = accounts.filter((account) => account.user_id === user?.id);
  const [accountId, setAccountId] = useState("");
  const [selected, setSelected] = useState<Record<string, unknown> | null>(null);
  const [search, setSearch] = useState("");
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  useEffect(() => { if (!accountId && mine[0]) setAccountId(mine[0].id); }, [accounts, accountId, user?.id]);
  const chats = useInfiniteQuery({ queryKey: ["li-inbox", accountId], enabled: !!accountId, initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => getInbox({ data: { accountId, cursor: pageParam } }), getNextPageParam: (last) => last.cursor ?? undefined, retry: false });
  const chatId = String(selected?.["id"] ?? "");
  const messages = useInfiniteQuery({ queryKey: ["li-messages", accountId, chatId], enabled: !!accountId && !!chatId, initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => getMessages({ data: { accountId, chatId, cursor: pageParam } }), getNextPageParam: (last) => last.cursor ?? undefined, retry: false });
  const allChats = chats.data?.pages.flatMap((page) => page.items) ?? [];
  const allMessages = [...(messages.data?.pages.flatMap((page) => page.items) ?? [])].sort((a, b) => String(a["timestamp"] ?? "").localeCompare(String(b["timestamp"] ?? "")));
  const send = async () => {
    if (!text.trim() || sending) return;
    setSending(true);
    try { await reply({ data: { accountId, chatId, text } }); setText(""); await qc.invalidateQueries({ queryKey: ["li-messages", accountId, chatId] }); toast.success("Message sent"); }
    catch (error) { toast.error((error as Error).message); } finally { setSending(false); }
  };
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Select value={accountId} onValueChange={(id) => { setAccountId(id); setSelected(null); setText(""); }}><SelectTrigger className="w-64"><SelectValue placeholder="Select your LinkedIn account" /></SelectTrigger><SelectContent>{mine.map((account) => <SelectItem key={account.id} value={account.id}>{account.name || "LinkedIn account"}</SelectItem>)}</SelectContent></Select>
      <Button size="icon" variant="outline" title="Refresh inbox" aria-label="Refresh inbox" onClick={() => qc.invalidateQueries({ queryKey: ["li-inbox"] })}><RefreshCw /></Button>
    </div>
    {chats.error && <p role="alert" className="text-sm text-destructive">{chats.error.message}</p>}
    <div className="grid min-h-[520px] grid-cols-1 overflow-hidden rounded-lg border bg-card md:grid-cols-[300px_1fr]">
      <div className="border-b md:border-b-0 md:border-r">
        <div className="relative m-3"><Search className="absolute left-3 top-3 size-4 text-muted-foreground" /><Input className="pl-9" placeholder="Search conversations" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
        <div className="max-h-[440px] overflow-y-auto">
          {allChats.filter((chat) => chatName(chat).toLowerCase().includes(search.toLowerCase())).map((chat) => <Button key={String(chat["id"])} variant="ghost" className={cn("h-auto w-full justify-start whitespace-normal rounded-none border-t p-4 text-left", selected?.["id"] === chat["id"] && "bg-accent")} onClick={() => { setSelected(chat); setText(""); }}>
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-primary"><MessageSquare className="size-4" /></span><span className="min-w-0 flex-1"><span className="block truncate font-medium">{chatName(chat)}</span><span className="mt-1 block text-xs text-muted-foreground">{Number(chat["unread_count"] ?? 0) > 0 ? `${chat["unread_count"]} unread` : "Conversation"}</span></span>
          </Button>)}
          {chats.isFetching && <p className="p-4 text-sm text-muted-foreground">Loading conversations…</p>}
          {!allChats.length && !chats.isFetching && <p className="p-6 text-sm text-muted-foreground">{accountId ? "No conversations found." : "No LinkedIn account selected."}</p>}
          {chats.hasNextPage && <Button variant="ghost" className="w-full" disabled={chats.isFetchingNextPage} onClick={() => chats.fetchNextPage()}>Load more</Button>}
        </div>
      </div>
      <div className="flex min-w-0 flex-col">
        {selected ? <>
          <h3 className="border-b p-4 text-sm font-semibold">{chatName(selected)}</h3>
          <div className="flex max-h-[440px] min-h-[300px] flex-1 flex-col gap-3 overflow-y-auto p-5">
            {messages.error && <p role="alert" className="text-sm text-destructive">{messages.error.message}</p>}
            {messages.hasNextPage && <Button variant="ghost" disabled={messages.isFetchingNextPage} onClick={() => messages.fetchNextPage()}>Older messages</Button>}
            {messages.isLoading && <p className="text-sm text-muted-foreground">Loading messages…</p>}
            {allMessages.map((message) => <div key={String(message["id"])} className={cn("max-w-[85%] break-words rounded-lg p-3 text-sm", message["is_sender"] ? "ml-auto bg-accent" : "mr-auto bg-muted")}><p className="whitespace-pre-wrap">{String(message["text"] || "Attachment")}</p><time className="mt-1 block text-[10px] text-muted-foreground">{message["timestamp"] ? new Date(String(message["timestamp"])).toLocaleString() : ""}</time></div>)}
          </div>
          <div className="flex items-end gap-3 border-t p-4"><Textarea value={text} onChange={(event) => setText(event.target.value)} maxLength={4000} rows={2} placeholder="Write a reply…" /><Button size="icon" aria-label="Send reply" title="Send reply" disabled={!text.trim() || sending} onClick={send}><Send /></Button></div>
        </> : <div className="flex flex-1 flex-col items-center justify-center gap-3 p-10 text-muted-foreground"><MessageSquare className="size-10 text-primary" /><p className="text-sm">{mine.length ? "Select a conversation" : "Connect your LinkedIn account to see your inbox"}</p></div>}
      </div>
    </div>
  </div>;
}