import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { addDays, format } from "date-fns";
import { Check, Copy, ExternalLink, Linkedin, ListPlus, SkipForward, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/crm/PageHeader";
import { EntityPage } from "@/components/crm/EntityPage";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useMyRole, useSession } from "@/hooks/useAuth";
import { fullName, logActivity, useRows, type Row } from "@/lib/crm-data";
import { disconnectLinkedin, disconnectUnipile, getIntegrationStatus, linkedinStart, listLinkedinAccounts, listUnipileAccounts, publishLinkedinPost, resumeUnipileInvites, runLinkedinNow, unipileConnectStart, updateUnipileLimits } from "@/lib/integrations.functions";
import { Input } from "@/components/ui/input";
import { refreshLinkedinAccount, saveLinkedinAccountControls } from "@/lib/linkedin.functions";
import { OutreachEngagement } from "@/components/crm/OutreachEngagement";
import { OutreachReports, OutreachControls } from "@/components/crm/OutreachOperations";
import { reviewFailedTask } from "@/lib/outreach.functions";
import { usePagination } from "@/hooks/usePagination";
import { ListPagination } from "@/components/crm/ListPagination";
import { Switch } from "@/components/ui/switch";

export const Route = createFileRoute("/_authenticated/linkedin")({
  validateSearch: z.object({ li_connected: z.coerce.string().optional().catch(undefined), li_error: z.coerce.string().optional().catch(undefined), tab: z.enum(["campaigns", "inbox", "tasks", "reports"]).optional().catch(undefined) }),
  head: () => ({ meta: [{ title: "LinkedIn — RevoLogic" }, { name: "description", content: "LinkedIn campaigns, conditional sequences, inbox, lead reporting, and sending controls." }, { property: "og:title", content: "LinkedIn — RevoLogic" }, { property: "og:description", content: "LinkedIn campaigns, conditional sequences, inbox, lead reporting, and sending controls." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: LinkedinPage,
});

const ACTION_LABEL: Record<string, string> = {
  view_profile: "View profile", send_invitation: "Send connection request", send_invitation_plain: "Send connection request (no note)",
  send_message: "Send message", withdraw_invitation: "Withdraw request",
};

function AutomationAccounts() {
  const { user } = useSession();
  const { data: role } = useMyRole(user?.id);
  const canManage = role === "owner" || role === "admin";
  const qc = useQueryClient();
  const start = useServerFn(unipileConnectStart);
  const list = useServerFn(listUnipileAccounts);
  const disconnect = useServerFn(disconnectUnipile);
  const save = useServerFn(updateUnipileLimits);
  const controls = useServerFn(saveLinkedinAccountControls);
  const resumeInvites = useServerFn(resumeUnipileInvites);
  const refreshAccount = useServerFn(refreshLinkedinAccount);
  const status = useServerFn(getIntegrationStatus);
  const { data: integ } = useQuery({ queryKey: ["integrations"], queryFn: () => status() });
  const { data: accounts = [] } = useQuery({ queryKey: ["unipile-accounts"], queryFn: () => list(), refetchInterval: 15000 });
  const connect = async () => {
    try { window.location.href = (await start()).url; } catch (e) { toast.error((e as Error).message); }
  };
  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-semibold">Automation accounts</h3>
        <p className="text-sm text-muted-foreground">LinkedIn may restrict automated activity even within daily limits.</p>
      </div>
      {integ && !integ.unipile && (
        <div className="rounded-xl border border-warning bg-card p-4 text-sm">
          {canManage
            ? <>LinkedIn automation isn't enabled yet. <Link to="/connections" className="font-medium text-primary">Enable it in Connections</Link></>
            : "LinkedIn automation isn't enabled yet. Ask your workspace owner or an admin to enable it."}
        </div>
      )}
      <Button onClick={connect} disabled={!integ?.unipile}><Linkedin className="size-4" />Connect LinkedIn for automation</Button>
      <div className="grid gap-3 lg:grid-cols-2">
        {accounts.map((a) => (
          <Card key={a.id}><CardContent className="space-y-3 p-4">
            <div className="flex items-center gap-2">
              <p className="flex-1 truncate font-medium">{a.name}{a.user_id === user?.id && <span className="ml-1 text-xs text-muted-foreground">(you)</span>}</p>
              <Button size="icon" variant="ghost" aria-label="Disconnect" onClick={async () => { try { await disconnect({ data: { id: a.id } }); } catch (e) { toast.error((e as Error).message); } qc.invalidateQueries(); }}><Trash2 className="size-4 text-destructive" /></Button>
            </div>
            <div className="flex flex-wrap items-center gap-3"><Badge variant={a.status === "ok" ? "secondary" : "destructive"}>{a.paused ? "Paused" : a.status === "ok" ? "Connected" : "Needs attention"}</Badge><label className="flex items-center gap-2 text-xs" title="New accounts start at a quarter of their limits and build up over 14 days. Turn off for established accounts.">Warm-up<Switch checked={(a.ramp_days ?? 0) > 0} onCheckedChange={async (warmup) => { try { await save({ data: { id: a.id, daily_invites: a.daily_invites, daily_views: a.daily_views, daily_messages: a.daily_messages, warmup } }); toast.success(warmup ? "Warm-up on: limits build up over 14 days" : "Warm-up off: full daily limits apply"); qc.invalidateQueries(); } catch (error) { toast.error((error as Error).message); } }} /></label><label className="ml-auto flex items-center gap-2 text-xs">Paused<Switch checked={a.paused} onCheckedChange={async (paused) => { try { await controls({ data: { id: a.id, paused, min_interval_minutes: a.min_interval_minutes } }); qc.invalidateQueries(); } catch(error) { toast.error((error as Error).message); } }} /></label><Button size="sm" variant="outline" onClick={async () => { try { const result = await refreshAccount({ data: { id: a.id } }); toast[result.healthy ? "success" : "error"](result.healthy ? "Account connected" : "Account needs reconnecting"); qc.invalidateQueries(); } catch(error) { toast.error((error as Error).message); } }}>Check connection</Button></div>
            {a.invites_paused_until && new Date(a.invites_paused_until) > new Date() && (
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md border border-warning bg-warning-soft p-2 text-xs sm:flex">
                <p className="min-w-0 sm:flex-1">Connection requests paused until {format(new Date(a.invites_paused_until), "d MMM, h:mm a")} — LinkedIn reported the weekly invitation limit. Profile views and messages continue.</p>
                <Button size="sm" variant="outline" className="shrink-0" onClick={async () => { if (!window.confirm("Resume connection requests now? LinkedIn may refuse them again if the weekly limit hasn't reset.")) return; try { await resumeInvites({ data: { id: a.id } }); toast.success("Connection requests resumed"); qc.invalidateQueries(); } catch (error) { toast.error((error as Error).message); } }}>Resume requests</Button>
              </div>
            )}
            {a.last_error && <p className="text-xs text-destructive">{a.last_error}</p>}
            <form className="flex flex-wrap items-end gap-2" onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              try {
                await save({ data: { id: a.id, daily_invites: Number(f.get("i")), weekly_invites: Number(f.get("w")), daily_views: Number(f.get("v")), daily_messages: Number(f.get("m")) } });
                await controls({ data: { id: a.id, paused: a.paused, min_interval_minutes: Number(f.get("spacing")) } });
                toast.success("Sending controls saved"); qc.invalidateQueries();
              } catch (err) { toast.error((err as Error).message); }
            }}>
              {([["i", "Requests/day", a.daily_invites], ["w", "Requests/week", a.weekly_invites], ["v", "Views/day", a.daily_views], ["m", "Messages/day", a.daily_messages]] as const).map(([k, l, v]) => (
                <label key={k} className="text-xs text-muted-foreground">{l}<Input name={k} type="number" min={0} max={k === "w" ? 200 : undefined} defaultValue={v} className="mt-1 w-24" /></label>
              ))}
              <label className="text-xs text-muted-foreground">Spacing (minutes)<Input name="spacing" type="number" min={2} max={120} defaultValue={a.min_interval_minutes} className="mt-1 w-28" /></label><Button size="sm" variant="outline">Save</Button>
            </form>
          </CardContent></Card>
        ))}
        {accounts.length === 0 && <p className="text-sm text-muted-foreground">No automation accounts yet. After connecting, it can take a few seconds to appear.</p>}
      </div>
    </div>
  );
}

function Accounts() {
  const { user } = useSession();
  const qc = useQueryClient();
  const start = useServerFn(linkedinStart);
  const list = useServerFn(listLinkedinAccounts);
  const disconnect = useServerFn(disconnectLinkedin);
  const status = useServerFn(getIntegrationStatus);
  const { data: integ } = useQuery({ queryKey: ["integrations"], queryFn: () => status() });
  const { data: accounts = [] } = useQuery({ queryKey: ["li-accounts"], queryFn: () => list() });
  const connect = async () => {
    try { window.location.href = (await start()).url; } catch (e) { toast.error((e as Error).message); }
  };
  return (
    <div className="space-y-4">
      {integ && !integ.linkedin && (
        <div className="rounded-xl border border-warning bg-card p-4 text-sm">
          The LinkedIn app isn't set up yet. <Link to="/connections" className="font-medium text-primary">Add it in Connections</Link>
        </div>
      )}
      <div>
        <h3 className="font-semibold">Posting accounts</h3>
        <p className="text-sm text-muted-foreground">Used for publishing posts through LinkedIn's official app.</p>
      </div>
      <Button onClick={connect} disabled={!integ?.linkedin}><Linkedin className="size-4" />Connect my LinkedIn account</Button>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {accounts.map((a) => (
          <Card key={a.id}><CardContent className="flex items-center gap-3 p-4">
            {a.picture ? <img src={a.picture} alt="" className="size-10 rounded-full" /> : <div className="size-10 rounded-full bg-muted" />}
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{a.name}{a.user_id === user?.id && <span className="ml-1 text-xs text-muted-foreground">(you)</span>}</p>
              <p className="text-xs text-muted-foreground">{a.expires_at && new Date(a.expires_at) < new Date() ? "Expired, reconnect" : `Valid until ${a.expires_at ? format(new Date(a.expires_at), "d MMM yyyy") : "—"}`}</p>
            </div>
            <Button size="icon" variant="ghost" aria-label="Disconnect" onClick={async () => { await disconnect({ data: { id: a.id } }); qc.invalidateQueries(); }}><Trash2 className="size-4 text-destructive" /></Button>
          </CardContent></Card>
        ))}
        {accounts.length === 0 && <p className="text-sm text-muted-foreground">No LinkedIn accounts connected yet.</p>}
      </div>
    </div>
  );
}

function Posts() {
  const { user } = useSession();
  const qc = useQueryClient();
  const list = useServerFn(listLinkedinAccounts);
  const publish = useServerFn(publishLinkedinPost);
  const { data: accounts = [] } = useQuery({ queryKey: ["li-accounts"], queryFn: () => list() });
  const { data: posts = [] } = useQuery({ queryKey: ["linkedin_posts"], queryFn: async () => (await supabase.from("linkedin_posts").select("*").order("created_at", { ascending: false })).data ?? [] });
  const mine = accounts.filter((a) => a.user_id === user?.id);
  const [account, setAccount] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => { if (!account && mine[0]) setAccount(mine[0].id); }, [mine, account]);

  const doPublish = async (id: string) => {
    setBusy(id);
    try { await publish({ data: { postId: id } }); toast.success("Published to LinkedIn"); } catch (e) { toast.error((e as Error).message); }
    setBusy(null); qc.invalidateQueries();
  };
  const create = async (now: boolean) => {
    const { data, error } = await supabase.from("linkedin_posts").insert({ account_id: account, body }).select().single();
    if (error) return void toast.error(error.message);
    setBody("");
    qc.invalidateQueries();
    if (now) await doPublish(data.id);
  };

  return (
    <div className="space-y-4">
      <Card><CardContent className="space-y-3 p-4">
        {mine.length === 0 ? <p className="text-sm text-muted-foreground">Connect your LinkedIn account on the Accounts tab to publish posts.</p> : (
          <>
            <Select value={account} onValueChange={setAccount}>
              <SelectTrigger className="w-64"><SelectValue placeholder="Post as…" /></SelectTrigger>
              <SelectContent>{mine.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent>
            </Select>
            <Textarea rows={5} maxLength={3000} placeholder="What do you want to share?" value={body} onChange={(e) => setBody(e.target.value)} />
            <div className="flex gap-2">
              <Button disabled={!body.trim() || !account || !!busy} onClick={() => create(true)}>Publish now</Button>
              <Button variant="outline" disabled={!body.trim() || !account} onClick={() => create(false)}>Save draft</Button>
            </div>
          </>
        )}
      </CardContent></Card>
      {posts.map((p) => (
        <Card key={p.id}><CardContent className="space-y-2 p-4">
          <div className="flex items-center justify-between">
            <Badge variant={p.status === "failed" ? "destructive" : p.status === "published" ? "default" : "secondary"}>{p.status}</Badge>
            <span className="text-xs text-muted-foreground">{format(new Date(p.published_at ?? p.created_at), "d MMM yyyy, HH:mm")}</span>
          </div>
          <p className="whitespace-pre-wrap text-sm">{p.body}</p>
          {p.error && <p className="text-xs text-destructive">{p.error}</p>}
          {p.status !== "published" && p.owner_id === user?.id && <Button size="sm" variant="outline" disabled={busy === p.id} onClick={() => doPublish(p.id)}>{busy === p.id ? "Publishing…" : "Publish"}</Button>}
        </CardContent></Card>
      ))}
    </div>
  );
}

function ActionTasks() {
  const review = useServerFn(reviewFailedTask);
  const qc = useQueryClient();
  const { data: contacts = [] } = useRows("contacts");
  const [filter, setFilter] = useState("pending");
  const { data: tasks = [] } = useQuery({ queryKey: ["linkedin_tasks", "all"], queryFn: async () => (await supabase.from("linkedin_tasks").select("*").order("due_at").limit(1000)).data ?? [] });
  const shown = tasks.filter((t) => filter === "all" || t.status === filter);
  const pagination = usePagination(shown, filter);

  const finish = async (t: Row, status: "done" | "skipped") => {
    await supabase.from("linkedin_tasks").update({ status, done_at: new Date().toISOString() }).eq("id", t.id);
    if (status === "done" && t.contact_id) await logActivity("contact", t.contact_id, `linkedin_${t.action}`, `LinkedIn: ${ACTION_LABEL[t.action]}`);
    const counts = { send_invitation: "requests_sent" } as Record<string, string>;
    if (status === "done" && counts[t.action]) {
      const { count } = await supabase.from("linkedin_tasks").select("id", { count: "exact", head: true }).eq("campaign_id", t.campaign_id).eq("action", t.action).eq("status", "done");
      await supabase.from("linkedin_campaigns").update({ requests_sent: count ?? 0 }).eq("id", t.campaign_id);
    }
    qc.invalidateQueries();
  };
  const fill = (s: string, c?: Row) => s.replace(/\{\{\s*first_name\s*\}\}/g, c?.first_name ?? "");

  return (
    <div className="space-y-4">
      <Tabs value={filter} onValueChange={setFilter}><TabsList>
        <TabsTrigger value="pending">To do</TabsTrigger><TabsTrigger value="failed">Failed</TabsTrigger><TabsTrigger value="paused">Paused</TabsTrigger><TabsTrigger value="done">Done</TabsTrigger><TabsTrigger value="skipped">Skipped</TabsTrigger><TabsTrigger value="all">All</TabsTrigger>
      </TabsList></Tabs>
      
      {pagination.pageRows.map((t) => {
        const c = contacts.find((x) => x.id === t.contact_id);
        const overdue = t.status === "pending" && new Date(t.due_at) < new Date();
        return (
          <Card key={t.id}><CardContent className="flex flex-wrap items-center gap-3 p-4">
            <div className="min-w-0 flex-1">
              <p className="font-medium">{ACTION_LABEL[t.action] ?? t.action} · {fullName(c) || "Unknown contact"}{t.automated && <Badge variant="secondary" className="ml-2">Auto</Badge>}</p>
              {t.error && <p className="text-xs text-destructive">{t.error}</p>}
              <p className={overdue ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>Step {t.step_order} · due {format(new Date(t.due_at), "d MMM")}</p>
              {t.message && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{fill(t.message, c)}</p>}
            </div>
            {c?.linkedin_url ? <Button size="sm" variant="outline" asChild><a href={c.linkedin_url} target="_blank" rel="noreferrer"><ExternalLink className="size-3.5" />Open profile</a></Button>
              : <Badge variant="outline">No LinkedIn URL</Badge>}
            {t.message && <Button size="sm" variant="ghost" onClick={() => { navigator.clipboard.writeText(fill(t.message, c)); toast.success("Message copied"); }}><Copy className="size-3.5" />Copy</Button>}
            {t.status === "failed" && <Button variant="outline" size="sm" onClick={async()=>{const retry=confirm("Retry only if you checked LinkedIn and confirmed this action was NOT sent. OK = confirmed, Cancel = leave unchanged.");if(!retry)return;try{await review({data:{id:t.id,resolution:"retry",confirmedNotSent:true}});qc.invalidateQueries();}catch(e){toast.error((e as Error).message);}}}>Review & retry</Button>}
            {t.status === "pending" && !t.automated && <>
              <Button size="sm" onClick={() => finish(t, "done")}><Check className="size-3.5" />Done</Button>
              <Button size="sm" variant="ghost" onClick={() => finish(t, "skipped")}><SkipForward className="size-3.5" />Skip</Button>
            </>}
          </CardContent></Card>
        );
      })}
      <ListPagination {...pagination} />
      {shown.length === 0 && <p className="text-sm text-muted-foreground">Nothing here.</p>}
    </div>
  );
}

function LinkedinPage() {
  const search = Route.useSearch();
  useEffect(() => {
    if (search.li_connected) toast.success("LinkedIn account connected");
    if (search.li_error) toast.error(search.li_error);
  }, [search.li_connected, search.li_error]);
  return (
    <div className="space-y-6">
      <PageHeader title="Outreach tools" description="Sending activity, reporting, engagement and account safety." />
      <Tabs key={search.tab} defaultValue={search.li_connected || search.li_error ? "accounts" : search.tab ?? "tasks"} className="space-y-6">
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="tasks">Activity queue</TabsTrigger>
          <TabsTrigger value="engagement">Engagement</TabsTrigger><TabsTrigger value="reports">Reports</TabsTrigger><TabsTrigger value="controls">Safety & team</TabsTrigger><TabsTrigger value="posts">Posts</TabsTrigger><TabsTrigger value="accounts">Accounts</TabsTrigger>
        </TabsList>
        <TabsContent value="engagement"><OutreachEngagement /></TabsContent><TabsContent value="reports"><OutreachReports /></TabsContent><TabsContent value="controls"><OutreachControls /></TabsContent>
        <TabsContent value="inbox"><Button asChild><Link to="/inbox">Open inbox</Link></Button></TabsContent>
        <TabsContent value="tasks"><ActionTasks /></TabsContent>
        <TabsContent value="campaigns"><Button asChild><Link to="/campaigns">Open campaigns</Link></Button></TabsContent>
        <TabsContent value="posts"><Posts /></TabsContent>
        <TabsContent value="accounts" className="space-y-10"><AutomationAccounts /><Accounts /></TabsContent>
      </Tabs>
    </div>
  );
}
