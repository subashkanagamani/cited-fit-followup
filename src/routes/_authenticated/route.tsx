import { useWebsiteChatCounts } from '@/components/crm/WebsiteChatInbox';
import { AppLogo } from "@/components/crm/AppLogo";
import { usePlatformSettings } from '@/lib/plan-catalog';
import { createFileRoute, Link, Outlet, redirect, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useWorkspace, useWorkspaceRole } from "@/lib/workspace";
import { BarChart3, ChevronDown, Home, Inbox, Kanban, ListChecks, Loader2, Menu, Send, Settings, Users } from "lucide-react";
import { SECTIONS, sectionFor } from "@/lib/navigation";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { WorkspaceHeader } from "@/components/crm/WorkspaceHeader";
import { SettingsNav, settingsLabel } from "@/components/crm/SettingsNav";
import { useSession } from "@/hooks/useAuth";
import { listUnipileAccounts } from "@/lib/integrations.functions";
import { useInboxSync, useUnreadReplies } from "@/lib/inbox-queries";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location, context }) => {
    const session = await context.queryClient.ensureQueryData({
      queryKey: ["session"],
      queryFn: async () => {
        const { data } = await supabase.auth.getSession();
        return data.session || null;
      },
    });
    if (!session) throw redirect({ to: "/auth", search: { redirect: location.pathname } });
    const workspaceId = await context.queryClient.ensureQueryData({
      queryKey: ['workspace-provisioning', session.user.id],
      staleTime: Infinity,
      queryFn: async () => {
        const { data, error } = await supabase.rpc('ensure_current_workspace');
        if (error) throw error;
        return data;
      },
    });
    if (!workspaceId && location.pathname !== '/onboarding') throw redirect({ to: '/onboarding' });
  },
  component: AppLayout,
});

const ICONS = { home: Home, inbox: Inbox, campaigns: Send, prospects: Users, pipeline: Kanban, tasks: ListChecks, reports: BarChart3, settings: Settings } as const;

function SendingStatus({ enabled }: { enabled: boolean }) {
  const { data: accounts = [], isSuccess } = useQuery({ queryKey: ['unipile-accounts'], queryFn: () => listUnipileAccounts(), enabled, staleTime: 60000 });
  const { data: queued = 0 } = useQuery({ queryKey: ['queued-today'], enabled, staleTime: 60000, queryFn: async () => { const end = new Date(); end.setHours(23, 59, 59, 999); const { count, error } = await supabase.from('linkedin_tasks').select('id', { count: 'exact', head: true }).eq('status', 'pending').lte('due_at', end.toISOString()); if (error) throw error; return count ?? 0; } });
  // Whether the platform's LinkedIn sender is actually running (job_health via sending_health()); without this the card
  // said "Sending healthy" for hours while nothing was sent (16 Dec 2026).
  const { data: health } = useQuery({ queryKey: ['sending-health'], enabled, staleTime: 60000, refetchInterval: 120000, queryFn: async () => { const { data, error } = await supabase.rpc('sending_health'); if (error) throw error; return data as { runner_ok?: boolean } | null; } });
  // Say nothing until the accounts have loaded, so the card never flashes a false "No sending account".
  if (!enabled || !isSuccess) return null;
  const now = new Date().toISOString();
  const trouble = accounts.filter(a => a.status !== 'ok' || a.paused || (a.invites_paused_until && a.invites_paused_until > now)).length;
  const state = !accounts.length ? { dot: 'bg-muted-foreground', title: 'No sending account', line: 'Connect LinkedIn to start sending' } : health && health.runner_ok === false ? { dot: 'bg-destructive', title: 'Sending delayed', line: `We're on it — ${queued} queued ${queued === 1 ? 'step goes' : 'steps go'} out once sending resumes` } : trouble ? { dot: 'bg-warning', title: 'Sending needs attention', line: `${trouble} of ${accounts.length} LinkedIn ${accounts.length === 1 ? 'account' : 'accounts'} paused or disconnected` } : { dot: 'bg-success', title: 'Sending healthy', line: `${accounts.length} LinkedIn ${accounts.length === 1 ? 'account' : 'accounts'} · ${queued} ${queued === 1 ? 'step' : 'steps'} waiting to send` };
  return <Link to="/settings" search={{ tab: 'accounts' }} className="mx-3 mb-3 block rounded-lg bg-muted/70 p-3 transition-colors hover:bg-accent"><p className="flex items-center gap-2 text-xs font-semibold text-foreground"><span className={`size-2 shrink-0 rounded-full ${state.dot}`} />{state.title}</p><p className="mt-1 text-xs leading-5 text-muted-foreground">{state.line}</p></Link>;
}

function SidebarNav({ onNavigate, ready }: { onNavigate?: () => void; ready: boolean }) {
  const path = useRouterState({ select: s => s.location.pathname });
  const current = sectionFor(path)?.key;
  const { user } = useSession();
  const { data: workspace } = useWorkspace();
  useInboxSync(ready);
  const chats = useWebsiteChatCounts();
  // Unread campaign replies plus website chats waiting for (or unread by) the team.
  const waiting = useUnreadReplies(ready).data.length + (chats.data ? Math.max(chats.data.waiting, chats.data.unread) : 0);
  const name = String(user?.user_metadata?.['full_name'] || user?.email?.split('@')[0] || 'You');
  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <Link to="/home" aria-label="RevoLogic home" className="flex h-16 shrink-0 items-center px-5"><AppLogo className="h-8" /></Link>
      <nav aria-label="Main navigation" className="sidebar-scroll flex-1 space-y-1 overflow-y-auto px-3 pb-4 pt-2">
        {SECTIONS.filter(s => s.key !== 'settings').map(s => { const Icon = ICONS[s.key]; return (
          <Link key={s.key} to={s.to} preload="intent" onClick={onNavigate} aria-current={current === s.key ? 'page' : undefined} className="nav-item"><Icon className="size-[18px] shrink-0" /><span className="min-w-0 flex-1 truncate">{s.label}</span>{s.key === 'inbox' && waiting > 0 && <span className="nav-badge" aria-label={`${waiting} unread ${waiting === 1 ? "reply" : "replies"}`}>{waiting}</span>}</Link>
        ); })}
      </nav>
      <SendingStatus enabled={ready} />
      <nav aria-label="Settings" className="shrink-0 px-3 pb-2"><Link to="/settings" preload="intent" onClick={onNavigate} aria-current={current === 'settings' ? 'page' : undefined} className="nav-item"><Settings className="size-[18px] shrink-0" />Settings</Link></nav>
      <Link to="/settings" search={{ tab: 'profile' }} onClick={onNavigate} className="mx-3 mb-3 flex shrink-0 items-center gap-3 border-t border-sidebar-border px-1 pt-3" aria-label="Your profile">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-ink text-sm font-semibold text-ink-foreground">{name.slice(0, 1).toUpperCase()}</span>
        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-foreground">{name}</span><span className="block truncate text-xs text-muted-foreground">{workspace?.company_name ? `${workspace.company_name} workspace` : 'Your workspace'}</span></span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
      </Link>
    </div>
  );
}

function AppLayout() {
  const [open, setOpen] = useState(false);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const tab = useRouterState({ select: s => (s.location.search as Record<string, unknown>)['tab'] as string | undefined });
  const pending = useRouterState({ select: (s) => s.status === 'pending' });
  const workspace = useWorkspace();
  const role = useWorkspaceRole();
  const isOwner = role.isSuccess && role.data === 'owner';
  const needsOnboarding = isOwner && workspace.isSuccess && !workspace.data?.onboarding_completed;
  const ready = !!workspace.data?.onboarding_completed;
  const navigate = useNavigate();
  useEffect(() => {
    if (needsOnboarding && path !== '/onboarding' && !path.startsWith('/settings')) navigate({ to: '/onboarding', replace: true });
  }, [needsOnboarding, path, navigate]);
  const section = sectionFor(path);
  const inSettings = section?.key === 'settings';
  const title = inSettings ? `Settings / ${settingsLabel(path, tab)}` : section?.label ?? (path === '/notifications' ? 'Notifications' : 'RevoLogic');
  const onboarding = path === '/onboarding';
  // Full-screen editors (email design, preview, WhatsApp template builder) bring their own top bar.
  const focus = /^\/email\/[^/]+\/(design|preview)$/.test(path) || /^\/whatsapp\/(connect|templates\/[^/]+|broadcast\/[^/]+)$/.test(path);
  const flush = path === '/inbox';
  const loading = !onboarding && !path.startsWith('/settings') && (workspace.isPending || role.isPending || needsOnboarding);
  if (focus) return <main className="min-h-screen bg-background">{loading ? <div className="grid min-h-screen place-items-center"><Loader2 className="size-6 animate-spin text-primary" /></div> : <Outlet />}</main>;
  return (
    <div className="flex min-h-screen bg-background">
      <aside className={`app-sidebar sticky top-0 hidden h-dvh w-[220px] shrink-0 border-sidebar-border ${onboarding ? '' : 'md:block'}`}><SidebarNav ready={ready} /></aside>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="app-sidebar w-64 border-0 p-0"><SidebarNav ready={ready} onNavigate={() => setOpen(false)} /></SheetContent>
      </Sheet>
      <main className="min-w-0 flex-1">
        <div className={`sticky top-0 z-20 h-16 items-center gap-3 border-b bg-card px-4 md:px-7 lg:px-9 ${onboarding ? 'hidden' : 'flex'}`}>
          <Button size="icon" variant="ghost" className="md:hidden" onClick={() => setOpen(true)} aria-label="Open menu" title="Open menu"><Menu className="size-5 text-muted-foreground" /></Button>
          <WorkspaceHeader title={title} />
        </div>
        {!onboarding && <AnnouncementBar />}
        {pending && <div role="status" aria-label="Opening page" className="fixed bottom-4 right-4 z-40 flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm shadow-soft"><Loader2 className="size-4 animate-spin text-primary" />Opening page…</div>}
        {loading ? <div className="grid min-h-[60vh] place-items-center"><Loader2 className="size-6 animate-spin text-primary" /></div>
          : flush ? <div className="product-content flush"><Outlet /></div>
          : inSettings ? <div className="product-content settings-shell mx-auto max-w-[1440px] p-4 md:p-7 lg:px-9"><SettingsNav /><div className="settings-content min-w-0"><Outlet /></div></div>
          : <div className="product-content mx-auto max-w-[1440px] p-4 md:p-7 lg:px-9"><Outlet /></div>}
      </main>
    </div>
  );
}

/** Platform-wide notice set by admins in Platform administration → Settings. */
function AnnouncementBar() {
  const { data } = usePlatformSettings();
  const text = data?.announcement?.trim();
  if (!text) return null;
  return <div role="status" className="border-b bg-accent px-4 py-2 text-center text-sm md:px-7">{text}</div>;
}
