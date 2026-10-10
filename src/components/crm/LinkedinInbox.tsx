import { useEffect, useState } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, MessageSquare, RefreshCw, Search, Send } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/hooks/useAuth";
import { listUnipileAccounts } from "@/lib/integrations.functions";
import { linkedinInbox, linkedinMessages, replyLinkedinMessage } from "@/lib/linkedin.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { outreachAccounts, saveConversation, assistOutreachReply } from "@/lib/outreach.functions";
import { useRows } from "@/lib/crm-data";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

const chatName = (chat: Record<string, unknown>) => String(chat["name"] || chat["subject"] || chat["attendee_name"] || "LinkedIn conversation");

export function LinkedinInbox() {
  const { user } = useSession();
  const qc = useQueryClient();
  const list = useServerFn(outreachAccounts);
  const getInbox = useServerFn(linkedinInbox);
  const getMessages = useServerFn(linkedinMessages);
  const reply = useServerFn(replyLinkedinMessage);
  const { data: accounts = [] } = useQuery({ queryKey: ["outreach-accounts"], queryFn: () => list() });
  const mine = accounts;
  const saveMeta=useServerFn(saveConversation);const assist=useServerFn(assistOutreachReply);
  const {data:profiles=[]}=useRows("profiles");const {data:contacts=[]}=useRows("contacts");
  const [unread,setUnread]=useState(false);const [labels,setLabels]=useState("");const [classification,setClassification]=useState("unclassified");const [assignee,setAssignee]=useState("");const [reminder,setReminder]=useState("");const [contactId,setContactId]=useState("");const [assisting,setAssisting]=useState(false);const [sentiment,setSentiment]=useState<Sentiment>("unknown");const [sentimentReason,setSentimentReason]=useState<string|null>(null);
  const [accountId, setAccountId] = useState("");
  const [selected, setSelected] = useState<Record<string, unknown> | null>(null);
  const [search, setSearch] = useState("");
  const [inboxFilter, setInboxFilter] = useState('all');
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
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
      <Select value={accountId} onValueChange={(id) => { setAccountId(id); setSelected(null); setText(""); }}><SelectTrigger className="w-full min-w-0 sm:w-64"><SelectValue placeholder="Select your LinkedIn account" /></SelectTrigger><SelectContent>{mine.map((account) => <SelectItem key={account.id} value={account.id}>{account.name || "LinkedIn account"}</SelectItem>)}</SelectContent></Select>
      <Button size="icon" variant="outline" title="Refresh inbox" aria-label="Refresh inbox" onClick={() => qc.invalidateQueries({ queryKey: ["li-inbox"] })}><RefreshCw /></Button>
    </div>
    {chats.error && <p role="alert" className="text-sm text-destructive">{chats.error.message}</p>}
    <div className="grid min-h-[520px] grid-cols-1 overflow-hidden rounded-lg border bg-card lg:grid-cols-[300px_minmax(0,1fr)]">
      <div className={cn("min-w-0 border-b lg:border-b-0 lg:border-r", selected && "hidden lg:block")}>
        <div className="relative m-3"><Search className="absolute left-3 top-3 size-4 text-muted-foreground" /><Input className="pl-9" placeholder="Search conversations" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
        <div className="m-3 flex flex-wrap gap-1">{[{ value: 'all', label: 'All' }, { value: 'unread', label: 'Unread' }, { value: 'mine', label: 'Mine' }, { value: 'positive', label: 'Positive' }, { value: 'negative', label: 'Negative' }, { value: 'neutral', label: 'Neutral' }].map(f => <Button key={f.value} size="sm" variant={inboxFilter === f.value ? 'secondary' : 'ghost'} onClick={() => setInboxFilter(f.value)}>{f.label}</Button>)}</div><div className="max-h-[min(55dvh,560px)] overflow-y-auto">
          {allChats.filter((chat) => (inboxFilter === 'all' || inboxFilter === 'unread' && Number(chat.unread_count) > 0 || inboxFilter === 'mine' && chat.assignee_id === user?.id || chat.sentiment === inboxFilter || chat.classification === inboxFilter)&&`${chatName(chat)} ${chat.labels.join(" ")}`.toLowerCase().includes(search.toLowerCase())).map((chat) => <Button key={String(chat["id"])} variant="ghost" className={cn("h-auto w-full justify-start whitespace-normal rounded-none border-t p-4 text-left", selected?.["id"] === chat["id"] && "bg-accent")} onClick={() => { setSelected(chat); setText("");setLabels(chat.labels.join(", "));setClassification(chat.classification);setSentiment(chat.sentiment as Sentiment);setSentimentReason(chat.sentiment_reason);setAssignee(chat.assignee_id??"");setContactId(chat.contact_id??"");setReminder(chat.remind_at?new Date(chat.remind_at).toISOString().slice(0,16):""); }}>
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-primary"><MessageSquare className="size-4" /></span><span className="min-w-0 flex-1"><span className="block truncate font-medium">{chatName(chat)}</span><span className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">{Number(chat["unread_count"] ?? 0) > 0 ? `${chat["unread_count"]} unread` : "Conversation"}{chat.sentiment!=='unknown'&&<SentimentBadge value={chat.sentiment}/>}</span></span>
          </Button>)}
          {chats.isFetching && <p className="p-4 text-sm text-muted-foreground">Loading conversations…</p>}
          {!allChats.length && !chats.isFetching && <p className="p-6 text-sm text-muted-foreground">{accountId ? "No conversations found." : "No LinkedIn account selected."}</p>}
          {chats.hasNextPage && <Button variant="ghost" className="w-full" disabled={chats.isFetchingNextPage} onClick={() => chats.fetchNextPage()}>Load more</Button>}
        </div>
      </div>
      <div className={cn("min-w-0 flex-col", selected ? "flex" : "hidden lg:flex")}>
        {selected ? <>
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 border-b p-3 lg:grid-cols-1"><Button variant="ghost" size="icon" className="lg:hidden" aria-label="Back to conversations" title="Back to conversations" onClick={() => setSelected(null)}><ArrowLeft /></Button><h3 className="min-w-0 truncate text-sm font-semibold">{messages.data?.pages[0]?.name || chatName(selected)}</h3></div>
          <div className="grid gap-3 border-b p-4 sm:grid-cols-2 lg:grid-cols-3"><label className="text-xs">Labels<Input value={labels} onChange={e=>setLabels(e.target.value)} placeholder="Comma-separated labels"/></label><label className="text-xs">Outcome<Select value={classification} onValueChange={setClassification}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent>{["unclassified","interested","not_interested","later","referral","out_of_office","booked"].map(v=><SelectItem key={v} value={v}>{v.replaceAll('_',' ')}</SelectItem>)}</SelectContent></Select></label><label className="text-xs">Assigned to<Select value={assignee||"none"} onValueChange={v=>setAssignee(v==='none'?'':v)}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="none">Unassigned</SelectItem>{profiles.map(p=><SelectItem key={p.id} value={p.id}>{p.full_name||p.email||'Teammate'}</SelectItem>)}</SelectContent></Select></label><label className="text-xs">Contact<Select value={contactId||"none"} onValueChange={v=>setContactId(v==='none'?'':v)}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="none">Not linked</SelectItem>{contacts.map(c=><SelectItem key={c.id} value={c.id}>{[c.first_name,c.last_name].filter(Boolean).join(' ')}</SelectItem>)}</SelectContent></Select></label><label className="text-xs">Follow-up reminder<Input type="datetime-local" value={reminder} onChange={e=>setReminder(e.target.value)}/></label><Button variant="outline" onClick={async()=>{try{await saveMeta({data:{accountId,chatId,labels:labels.split(',').map(v=>v.trim()).filter(Boolean),classification:classification as 'unclassified',assigneeId:assignee||null,contactId:contactId||null,remindAt:reminder?new Date(reminder).toISOString():null,sentiment,sentimentReason}});toast.success('Conversation saved');qc.invalidateQueries({queryKey:['li-inbox']});}catch(e){toast.error((e as Error).message);}}}>Save conversation</Button></div>
          <div className="flex max-h-[55dvh] min-h-[240px] flex-1 flex-col gap-3 overflow-y-auto p-5">
            {messages.error && <p role="alert" className="text-sm text-destructive">{messages.error.message}</p>}
            {messages.hasNextPage && <Button variant="ghost" disabled={messages.isFetchingNextPage} onClick={() => messages.fetchNextPage()}>Older messages</Button>}
            {messages.isLoading && <p className="text-sm text-muted-foreground">Loading messages…</p>}
            {allMessages.map((message) => <div key={String(message["id"])} className={cn("max-w-[85%] break-words rounded-lg p-3 text-sm", message["is_sender"] ? "ml-auto bg-accent" : "mr-auto bg-muted")}><p className="whitespace-pre-wrap">{String(message["text"] || "Attachment")}</p><time className="mt-1 block text-[10px] text-muted-foreground">{message["timestamp"] ? new Date(String(message["timestamp"])).toLocaleString() : ""}</time></div>)}
          </div>
          {sentiment!=="unknown"&&<div className="flex flex-wrap items-center gap-2 border-t px-4 pt-3 text-xs"><SentimentBadge value={sentiment}/><span className="text-muted-foreground">{sentimentReason}</span></div>}<div className="flex flex-wrap gap-2 border-t px-4 pt-3">{(['reply','classify'] as const).map(mode=><Button key={mode} variant="ghost" size="sm" disabled={assisting||!allMessages.length} onClick={async()=>{setAssisting(true);try{const r=await assist({data:{mode,text:allMessages.map(m=>`${m.is_sender?'Me':'Lead'}: ${m.text}`).join('\n').slice(-16000)}});setClassification(r.classification);setSentiment(r.sentiment);setSentimentReason(r.sentiment_reason);await saveMeta({data:{accountId,chatId,labels:labels.split(',').map(v=>v.trim()).filter(Boolean),classification:r.classification,assigneeId:assignee||null,contactId:contactId||null,remindAt:reminder?new Date(reminder).toISOString():null,sentiment:r.sentiment,sentimentReason:r.sentiment_reason}});qc.invalidateQueries({queryKey:['li-inbox']});if(mode==='reply')setText(r.suggested_reply);toast.success(`Sentiment: ${r.sentiment}`);}catch(e){toast.error((e as Error).message);}finally{setAssisting(false);}}}>{mode==='reply'?'Suggest reply':'Analyze sentiment'}</Button>)}</div><div className="flex items-end gap-3 p-4"><Textarea value={text} onChange={(event) => setText(event.target.value)} maxLength={4000} rows={2} placeholder="Write a reply…" /><Button size="icon" aria-label="Send reply" title="Send reply" disabled={!text.trim() || sending || !accounts.find(a=>a.id===accountId)?.can_send} onClick={send}><Send /></Button></div>
        </> : <div className="flex flex-1 flex-col items-center justify-center gap-3 p-10 text-muted-foreground"><MessageSquare className="size-10 text-primary" /><p className="text-sm">{mine.length ? "Select a conversation" : "Connect your LinkedIn account to see your inbox"}</p></div>}
      </div>
    </div>
  </div>;
}
type Sentiment="positive"|"negative"|"neutral"|"unknown";
function SentimentBadge({value}:{value:string}){const cls=value==='positive'?'bg-success/15 text-success':value==='negative'?'bg-destructive/15 text-destructive':'bg-muted text-muted-foreground';return <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium capitalize ${cls}`}>{value}</span>;}
