import { useEffect, useRef, useState } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Check, Linkedin, Loader2, MessageSquare, RefreshCw, Search, Send, SlidersHorizontal, Sparkles, UserRound } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/hooks/useAuth";
import { linkedinInbox, linkedinMessages, replyLinkedinMessage } from "@/lib/linkedin.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { outreachAccounts, saveConversation, assistOutreachReply } from "@/lib/outreach.functions";
import { useRows } from "@/lib/crm-data";
import { ConversationAvatar, InboxContactDetails } from "./InboxContactDetails";
import { cn } from "@/lib/utils";
import { listProjectData } from '@/lib/projects.functions';

type Sentiment = "positive" | "negative" | "neutral" | "unknown";
const chatName = (chat: Record<string, unknown>) => String(chat["name"] || chat["subject"] || chat["attendee_name"] || "LinkedIn conversation");
const formatTime = (value: string) => { const date = new Date(value); return Number.isNaN(date.getTime()) ? "" : date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); };
const formatDay = (value: string) => { const date = new Date(value); if (Number.isNaN(date.getTime())) return ""; return date.toDateString() === new Date().toDateString() ? "Today" : date.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" }); };

export function LinkedinInbox() {
  const { user } = useSession();
  const qc = useQueryClient();
  const list = useServerFn(outreachAccounts);
  const getInbox = useServerFn(linkedinInbox);
  const getMessages = useServerFn(linkedinMessages);
  const reply = useServerFn(replyLinkedinMessage);
  const saveMeta = useServerFn(saveConversation);
  const assist = useServerFn(assistOutreachReply);
  const [projectId, setProjectId] = useState('');
  const projectsQuery = useQuery({ queryKey: ['project-data'], queryFn: () => listProjectData() });
  const accountsQuery = useQuery({ queryKey: ["outreach-accounts"], queryFn: () => list() });
  const accounts = accountsQuery.data ?? [];
  const { data: profiles = [] } = useRows("profiles");
  const { data: contacts = [] } = useRows("contacts");
  const { data: companies = [] } = useRows("companies");
  const [labels, setLabels] = useState("");
  const [classification, setClassification] = useState("unclassified");
  const [assignee, setAssignee] = useState("");
  const [reminder, setReminder] = useState("");
  const [contactId, setContactId] = useState("");
  const [sentiment, setSentiment] = useState<Sentiment>("unknown");
  const [sentimentReason, setSentimentReason] = useState<string | null>(null);
  const [accountId, setAccountId] = useState("");
  const [selected, setSelected] = useState<Record<string, unknown> | null>(null);
  const [search, setSearch] = useState("");
  const [inboxFilter, setInboxFilter] = useState("all");
  const [sentimentFilter, setSentimentFilter] = useState("all");
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [assisting, setAssisting] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const threadEnd = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!accountId && accounts[0]) setAccountId(accounts[0].id); }, [accounts, accountId]);
  const chats = useInfiniteQuery({ queryKey: ["li-inbox", accountId], enabled: !!accountId, initialPageParam: undefined as string | undefined, queryFn: ({ pageParam }) => getInbox({ data: { accountId, cursor: pageParam } }), getNextPageParam: last => last.cursor ?? undefined, retry: false });
  const chatId = String(selected?.["id"] ?? "");
  const messages = useInfiniteQuery({ queryKey: ["li-messages", accountId, chatId], enabled: !!accountId && !!chatId, initialPageParam: undefined as string | undefined, queryFn: ({ pageParam }) => getMessages({ data: { accountId, chatId, cursor: pageParam } }), getNextPageParam: last => last.cursor ?? undefined, retry: false });
  const allChats = chats.data?.pages.flatMap(page => page.items) ?? [];
  const allMessages = [...(messages.data?.pages.flatMap(page => page.items) ?? [])].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  useEffect(() => { threadEnd.current?.scrollIntoView({ block: "nearest" }); }, [chatId, messages.dataUpdatedAt]);
  const filteredChats = allChats.filter(chat => (inboxFilter === "all" || inboxFilter === "unread" && chat.unread_count > 0 || inboxFilter === "mine" && chat.assignee_id === user?.id || inboxFilter === "hot" && (chat.sentiment === "positive" || chat.classification === "interested" || chat.classification === "booked")) && (sentimentFilter === "all" || chat.sentiment === sentimentFilter) && `${chatName(chat)} ${chat.labels.join(" ")}`.toLowerCase().includes(search.toLowerCase()));
  const name = messages.data?.pages[0]?.name || (selected ? chatName(selected) : "Contact details");
  const linkedContact = contacts.find(contact => contact.id === contactId);
  const picture = messages.data?.pages[0]?.picture || String(selected?.["picture"] || linkedContact?.profile_picture || "");
  const company = companies.find(item => item.id === linkedContact?.company_id);
  const canSend = !!accounts.find(account => account.id === accountId)?.can_send;
  const choose = (chat: typeof allChats[number]) => {
    setSelected(chat); setText(""); setLabels(chat.labels.join(", ")); setClassification(chat.classification); setSentiment(chat.sentiment as Sentiment); setSentimentReason(chat.sentiment_reason); setAssignee(chat.assignee_id ?? ""); setContactId(chat.contact_id ?? "");
    const date = chat.remind_at ? new Date(chat.remind_at) : null;
    setReminder(date && !Number.isNaN(date.getTime()) ? new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "");
  };
  const meta = () => ({ accountId, chatId, labels: labels.split(",").map(value => value.trim()).filter(Boolean), classification: classification as "unclassified", assigneeId: assignee || null, contactId: contactId || null, remindAt: reminder ? new Date(reminder).toISOString() : null, sentiment, sentimentReason });
  const save = async () => { setSaving(true); try { await saveMeta({ data: meta() }); await qc.invalidateQueries({ queryKey: ["li-inbox", accountId] }); toast.success("Conversation saved"); } catch (error) { toast.error((error as Error).message); } finally { setSaving(false); } };
  const send = async () => {
    if (!text.trim() || sending || !canSend || !chatId) return;
    setSending(true);
    try { await reply({ data: { accountId, chatId, text } }); setText(""); await qc.invalidateQueries({ queryKey: ["li-messages", accountId, chatId] }); await qc.invalidateQueries({ queryKey: ["li-inbox", accountId] }); await qc.invalidateQueries({ queryKey: ['unified-inbox'] }); toast.success("Message sent"); }
    catch (error) { toast.error((error as Error).message); } finally { setSending(false); }
  };
  const assistance = async (mode: "reply" | "classify") => {
    setAssisting(true);
    try {
      const result = await assist({ data: { mode, projectId: projectId || null, text: allMessages.map(message => `${message.is_sender ? "Me" : "Lead"}: ${message.text}`).join("\n").slice(-16000) } });
      setClassification(result.classification); setSentiment(result.sentiment); setSentimentReason(result.sentiment_reason);
      await saveMeta({ data: { ...meta(), classification: result.classification, sentiment: result.sentiment, sentimentReason: result.sentiment_reason } });
      await qc.invalidateQueries({ queryKey: ["li-inbox", accountId] });
      if (mode === "reply") setText(result.suggested_reply);
      toast.success(mode === "reply" ? "Reply draft ready" : `Sentiment: ${result.sentiment}`);
    } catch (error) { toast.error((error as Error).message); } finally { setAssisting(false); }
  };
  const settings = <>
    <label className="block space-y-1.5 text-xs text-muted-foreground"><span>Reply knowledge</span><Select value={projectId || 'workspace'} onValueChange={v => setProjectId(v === 'workspace' ? '' : v)}><SelectTrigger className="w-full text-foreground"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="workspace">Workspace offering</SelectItem>{(projectsQuery.data?.projects ?? []).filter(p => !['archived','failed'].includes(p.status)).map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent></Select></label>
    <label className="block space-y-1.5 text-xs text-muted-foreground"><span>Linked contact</span><Select value={contactId || "none"} onValueChange={value => setContactId(value === "none" ? "" : value)}><SelectTrigger className="w-full text-foreground"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Not linked</SelectItem>{contacts.map(contact => <SelectItem key={contact.id} value={contact.id}>{[contact.first_name, contact.last_name].filter(Boolean).join(" ") || contact.email || "Contact"}</SelectItem>)}</SelectContent></Select></label>
    <label className="block space-y-1.5 text-xs text-muted-foreground"><span>Outcome</span><Select value={classification} onValueChange={setClassification}><SelectTrigger className="w-full text-foreground"><SelectValue /></SelectTrigger><SelectContent>{["unclassified", "interested", "not_interested", "later", "referral", "out_of_office", "booked"].map(value => <SelectItem key={value} value={value}>{value.replaceAll("_", " ")}</SelectItem>)}</SelectContent></Select></label>
    <label className="block space-y-1.5 text-xs text-muted-foreground"><span>Assigned to</span><Select value={assignee || "none"} onValueChange={value => setAssignee(value === "none" ? "" : value)}><SelectTrigger className="w-full text-foreground"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Unassigned</SelectItem>{profiles.map(profile => <SelectItem key={profile.id} value={profile.id}>{profile.full_name || profile.email || "Teammate"}</SelectItem>)}</SelectContent></Select></label>
    <label className="block space-y-1.5 text-xs text-muted-foreground"><span>Labels</span><Input value={labels} onChange={event => setLabels(event.target.value)} placeholder="Comma-separated labels" className="text-foreground" /></label>
    <label className="block space-y-1.5 text-xs text-muted-foreground"><span>Follow-up reminder</span><Input type="datetime-local" value={reminder} onChange={event => setReminder(event.target.value)} className="text-foreground" /></label>
    <Button className="w-full" size="sm" disabled={saving} onClick={save}>{saving ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}Save conversation</Button>
  </>;
  const details = <InboxContactDetails name={name} picture={picture} contact={linkedContact} company={company ? String(company.name) : undefined}>{settings}</InboxContactDetails>;
  return <div className="space-y-4">
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg bg-card px-4 py-3 sm:px-5">
      <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground"><span className={cn("size-2 shrink-0 rounded-full", chats.isError || accountsQuery.isError ? "bg-destructive" : chats.dataUpdatedAt ? "bg-success" : "bg-muted-foreground")} /><span className="truncate">{chats.isFetching ? "Refreshing conversations…" : chats.dataUpdatedAt ? `Refreshed at ${formatTime(new Date(chats.dataUpdatedAt).toISOString())}` : accountsQuery.isLoading ? "Loading accounts…" : accountId ? "Ready to refresh" : "No account connected"}</span></div>
      <div className="flex shrink-0 items-center gap-2"><Select value={accountId} onValueChange={id => { setAccountId(id); setSelected(null); setText(""); }}><SelectTrigger aria-label="LinkedIn account" className="h-8 w-32 border-0 bg-transparent text-xs sm:w-44"><SelectValue placeholder="LinkedIn account" /></SelectTrigger><SelectContent>{accounts.map(account => <SelectItem key={account.id} value={account.id}>{account.name || "LinkedIn account"}</SelectItem>)}</SelectContent></Select><Button size="sm" variant="ghost" className="gap-2 px-2 text-primary" title="Refresh inbox" aria-label="Refresh inbox" disabled={chats.isFetching || !accountId} onClick={() => { void qc.invalidateQueries({ queryKey: ["li-inbox", accountId] }); if (chatId) void qc.invalidateQueries({ queryKey: ["li-messages", accountId, chatId] }); }}><span className="hidden sm:inline">Refresh</span><RefreshCw className={cn("size-4", chats.isFetching && "animate-spin")} /></Button></div>
    </div>
    {(chats.error || accountsQuery.error) && <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">{chats.error?.message || accountsQuery.error?.message}</p>}
    <div className="inbox-layout">
      <section aria-label="Conversations" className={cn("inbox-list flex min-w-0 flex-col overflow-hidden rounded-lg bg-card", selected && "hidden md:flex")}>
        <div className="flex items-center gap-2 p-4"><div className="relative min-w-0 flex-1"><Search className="absolute left-3 top-3 size-4 text-muted-foreground" /><Input aria-label="Search conversations" className="h-10 bg-card pl-9 text-xs" placeholder="Search" value={search} onChange={event => setSearch(event.target.value)} /></div><Popover><PopoverTrigger asChild><Button size="icon" variant="outline" className={cn("size-10 shrink-0", sentimentFilter !== "all" && "bg-accent text-primary")} aria-label="Filter conversations" title="Filter conversations"><SlidersHorizontal className="size-4" /></Button></PopoverTrigger><PopoverContent align="end" className="w-64 space-y-3"><p className="text-sm font-semibold">Sentiment</p><Select value={sentimentFilter} onValueChange={setSentimentFilter}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{["all", "positive", "negative", "neutral", "unknown"].map(value => <SelectItem key={value} value={value}>{value === "all" ? "All sentiments" : value === "unknown" ? "Not analyzed" : value.charAt(0).toUpperCase() + value.slice(1)}</SelectItem>)}</SelectContent></Select>{sentimentFilter !== "all" && <Button size="sm" variant="ghost" onClick={() => setSentimentFilter("all")}>Clear filter</Button>}</PopoverContent></Popover></div>
        <div className="grid grid-cols-4 border-b px-3" role="tablist" aria-label="Conversation filter">{[{ value: "all", label: "All" }, { value: "unread", label: "Unread" }, { value: "mine", label: "Assigned to me" }, { value: "hot", label: "Hot" }].map(filter => <Button key={filter.value} role="tab" aria-selected={inboxFilter === filter.value} variant="ghost" className={cn("h-10 rounded-none border-b-2 border-transparent px-1 text-xs font-medium text-muted-foreground", inboxFilter === filter.value && "border-primary text-primary")} onClick={() => setInboxFilter(filter.value)}>{filter.label}{filter.value === "unread" && allChats.filter(chat => chat.unread_count > 0).length > 0 && <span className="text-[10px]">{allChats.filter(chat => chat.unread_count > 0).length}</span>}</Button>)}</div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {filteredChats.map(chat => {
            const contact = contacts.find(item => item.id === chat.contact_id);
            const cached = qc.getQueryData<{ pages: { items: { text: string; timestamp: string; is_sender: boolean }[] }[] }>(["li-messages", accountId, chat.id]);
            const cachedLatest = cached?.pages.flatMap(page => page.items).sort((a, b) => b.timestamp.localeCompare(a.timestamp))[0];
            const latest = cachedLatest && (!chat.preview_at || cachedLatest.timestamp >= chat.preview_at) ? cachedLatest : undefined;
            const previewText = latest?.text || String(chat.preview_text || "");
            const previewAt = latest?.timestamp || String(chat.preview_at || "");
            const previewMine = latest ? latest.is_sender : !!chat.preview_mine;
            return <Button key={chat.id} variant="ghost" className={cn("h-[88px] w-full justify-start gap-3 whitespace-normal rounded-none border-b border-l-2 border-l-transparent px-4 text-left", selected?.["id"] === chat.id && "border-l-primary bg-accent/40")} onClick={() => choose(chat)}><ConversationAvatar name={chatName(chat)} picture={chat.picture || String(contact?.profile_picture || "")} /><span className="min-w-0 flex-1 space-y-2"><span className="flex min-w-0 items-center gap-2"><span className="min-w-0 flex-1 truncate text-xs font-semibold">{chatName(chat)}</span>{previewAt && <time className="shrink-0 text-[10px] font-normal text-muted-foreground">{formatTime(previewAt)}</time>}</span><span className="flex min-w-0 items-center gap-2"><span className="min-w-0 flex-1 truncate text-xs font-normal text-muted-foreground">{previewText ? `${previewMine ? "You: " : ""}${previewText}` : 'No messages yet'}</span>{chat.unread_count > 0 ? <span className="grid min-w-5 shrink-0 place-items-center rounded bg-primary px-1 py-0.5 text-[10px] text-primary-foreground">{chat.unread_count}</span> : chat.sentiment !== "unknown" && <span className={cn("size-2 shrink-0 rounded-full", chat.sentiment === "positive" ? "bg-success" : chat.sentiment === "negative" ? "bg-destructive" : "bg-muted-foreground")} title={`${chat.sentiment} sentiment`} />}</span></span></Button>;
          })}
          {chats.isFetching && !allChats.length && <div className="flex items-center justify-center gap-2 p-8 text-xs text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading conversations…</div>}
          {!filteredChats.length && !chats.isFetching && <div className="px-6 py-14 text-center"><MessageSquare className="mx-auto mb-3 size-7 text-muted-foreground/50" /><p className="text-sm font-medium">{search || inboxFilter !== "all" || sentimentFilter !== "all" ? "No matching conversations" : "No conversations yet"}</p><p className="mt-2 text-xs text-muted-foreground">{accounts.length ? "Your conversations will appear here." : "Connect a LinkedIn account to get started."}</p></div>}
          {chats.hasNextPage && <Button variant="ghost" className="w-full text-xs" disabled={chats.isFetchingNextPage} onClick={() => chats.fetchNextPage()}>Load more</Button>}
        </div>
      </section>
      <section aria-label="Message thread" className={cn("inbox-thread flex min-w-0 flex-col overflow-hidden rounded-lg bg-card", !selected && "hidden md:flex")}>
        {selected ? <>
          <div className="flex min-w-0 items-center gap-3 px-5 py-4"><Button variant="ghost" size="icon" className="size-8 shrink-0 md:hidden" aria-label="Back to conversations" title="Back to conversations" onClick={() => setSelected(null)}><ArrowLeft className="size-4" /></Button><ConversationAvatar name={name} picture={picture} /><h2 className="min-w-0 flex-1 truncate font-sans text-sm font-semibold">{name}</h2><Button variant="ghost" size="icon" className="size-8 shrink-0 xl:hidden" aria-label="Contact details" title="Contact details" onClick={() => setDetailsOpen(true)}><UserRound className="size-4" /></Button></div>
          <div className="flex items-center justify-between border-b px-5"><span className="flex h-10 items-center gap-2 border-b-2 border-primary text-xs font-medium text-primary"><Linkedin className="size-3.5" />LinkedIn</span>{sentiment !== "unknown" && <SentimentBadge value={sentiment} />}</div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5" aria-label="Messages">
            {messages.error && <p role="alert" className="text-sm text-destructive">{messages.error.message}</p>}
            {messages.hasNextPage && <Button variant="ghost" className="mb-4 w-full text-xs" disabled={messages.isFetchingNextPage} onClick={() => messages.fetchNextPage()}>Older messages</Button>}
            {messages.isLoading && <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading messages…</div>}
            {allMessages.map((message, index) => <div key={message.id}>{formatDay(message.timestamp) !== formatDay(allMessages[index - 1]?.timestamp || "") && <div className="relative mb-5 mt-2 flex items-center gap-3"><span className="h-px flex-1 bg-border/40" /><span className="rounded-full bg-muted px-2.5 py-1 text-[10px] text-muted-foreground">{formatDay(message.timestamp)}</span><span className="h-px flex-1 bg-border/40" /></div>}<div className={cn("mb-3 w-fit max-w-[88%] break-words rounded-lg px-4 py-3 text-[13px] leading-6", message.is_sender ? "ml-auto bg-primary text-primary-foreground" : "mr-auto bg-muted text-foreground")}><p className="whitespace-pre-wrap">{message.text || "Attachment"}</p><time className={cn("mt-1 block text-right text-[10px] leading-4", message.is_sender ? "text-primary-foreground/65" : "text-muted-foreground")}>{formatTime(message.timestamp)}</time></div></div>)}
            {!messages.isLoading && !messages.error && !allMessages.length && <p className="py-10 text-center text-xs text-muted-foreground">No messages in this conversation.</p>}
            <div ref={threadEnd} />
          </div>
          <div className="shrink-0 space-y-2 px-4 pb-4 pt-2">
            <div className="flex items-center justify-between gap-2"><div className="flex min-w-0 items-center gap-1"><Button size="sm" variant="ghost" className="h-7 gap-1.5 px-2 text-[11px] text-primary" disabled={assisting || !allMessages.length} onClick={() => assistance("reply")}><Sparkles className="size-3.5" />Suggest reply</Button><Button size="sm" variant="ghost" className="h-7 px-2 text-[11px] text-muted-foreground" disabled={assisting || !allMessages.length} onClick={() => assistance("classify")}>{assisting ? <Loader2 className="size-3 animate-spin" /> : "Analyze sentiment"}</Button></div></div>
            {sentimentReason && <p className="line-clamp-2 px-2 text-[10px] text-muted-foreground" title={sentimentReason}>{sentimentReason}</p>}
            <div className="flex items-end gap-2 rounded-lg border border-primary/50 bg-card p-2 focus-within:ring-2 focus-within:ring-ring/15"><Textarea aria-label="Write a reply" className="max-h-32 min-h-10 resize-none border-0 bg-transparent px-2 py-2 text-xs shadow-none focus-visible:ring-0" value={text} onChange={event => setText(event.target.value)} maxLength={4000} rows={1} placeholder={canSend ? "Type your message here" : "Read-only conversation"} disabled={!canSend} /><Button size="icon" variant="ghost" className="size-9 shrink-0 rounded-full bg-accent text-primary" aria-label="Send reply" title="Send reply" disabled={!text.trim() || sending || !canSend} onClick={send}>{sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}</Button></div>
          </div>
        </> : <div className="flex h-full flex-col items-center justify-center px-8 text-center"><div className="mb-5 grid size-16 place-items-center rounded-full bg-accent"><MessageSquare className="size-7 text-primary" /></div><h2 className="text-base font-semibold">Your conversations, in focus</h2><p className="mt-2 max-w-64 text-xs leading-6 text-muted-foreground">{accounts.length ? "Select a conversation to read messages and reply." : "Connect your LinkedIn account to see your messages."}</p></div>}
      </section>
      <section aria-label="Contact details" className="inbox-details hidden min-w-0 overflow-y-auto overscroll-contain rounded-lg bg-card p-5 xl:block">{selected ? details : <div className="flex h-full flex-col items-center justify-center text-center text-muted-foreground"><UserRound className="mb-3 size-7 opacity-50" /><p className="text-xs">No contact selected</p></div>}</section>
    </div>
    <Sheet open={detailsOpen} onOpenChange={setDetailsOpen}><SheetContent className="w-[min(100%,360px)]"><SheetHeader className="mb-6 text-left"><SheetTitle>Contact details</SheetTitle><SheetDescription className="sr-only">Contact information and conversation settings</SheetDescription></SheetHeader>{selected && details}</SheetContent></Sheet>
  </div>;
}
function SentimentBadge({ value }: { value: string }) { return <span className={cn("rounded px-2 py-1 text-[10px] font-medium capitalize", value === "positive" ? "bg-success/10 text-success" : value === "negative" ? "bg-destructive/10 text-destructive" : "bg-muted text-muted-foreground")}>{value}</span>; }
