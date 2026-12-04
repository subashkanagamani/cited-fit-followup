import { AppLogo } from "@/components/crm/AppLogo";
import { createFileRoute, Link, Outlet, redirect, useNavigate, useRouterState } from "@tanstack/react-router";
import { useWorkspace, useWorkspaceRole } from "@/lib/workspace";
import { ChartNoAxesCombined, CheckSquare, Handshake, Inbox, LayoutDashboard, Loader2, Menu, Send, Settings, Users } from "lucide-react";
import { SECTIONS, isUnder, sectionFor } from "@/lib/navigation";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { WorkspaceHeader } from "@/components/crm/WorkspaceHeader";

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

const ICONS = { home: LayoutDashboard, inbox: Inbox, campaigns: Send, prospects: Users, pipeline: Handshake, tasks: CheckSquare, reports: ChartNoAxesCombined, settings: Settings } as const;
const itemClass = "flex min-h-11 items-center gap-3 rounded-md px-3 text-sm text-sidebar-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground";

function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const path = useRouterState({ select: s => s.location.pathname });
  const current = sectionFor(path)?.key;
  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <Link to="/dashboard" aria-label="RevoLogic home" className="flex items-center px-5 py-5"><AppLogo /></Link>
      <nav aria-label="Main navigation" className="sidebar-scroll flex-1 space-y-1 overflow-y-auto px-3 pb-4 pt-2">
        {SECTIONS.filter(s => s.key !== 'settings').map(s => { const Icon = ICONS[s.key]; return (
          <Link key={s.key} to={s.to} preload="intent" onClick={onNavigate} aria-current={current === s.key ? 'page' : undefined} className={itemClass}><Icon className="size-[18px] shrink-0" />{s.label}</Link>
        ); })}
      </nav>
      <nav aria-label="Settings" className="shrink-0 border-t border-sidebar-border p-3"><Link to="/settings" preload="intent" onClick={onNavigate} aria-current={current === 'settings' ? 'page' : undefined} className={itemClass}><Settings className="size-[18px] shrink-0" />Settings</Link></nav>
    </div>
  );
}

function SectionTabs({ path }: { path: string }) {
  const section = sectionFor(path);
  if (!section || section.tabs.length < 2) return null;
  return (
    <nav aria-label={`${section.label} pages`} className="section-tabs mb-5 flex gap-2 overflow-x-auto pb-1">
      {section.tabs.map(t => <Link key={t.to} to={t.to} preload="intent" aria-current={isUnder(path, t.to) ? 'page' : undefined} className="shrink-0 rounded-full border bg-card px-3.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground">{t.label}</Link>)}
    </nav>
  );
}

function AppLayout() {
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const pending = useRouterState({ select: (s) => s.status === 'pending' });
  const workspace = useWorkspace();
  const role = useWorkspaceRole();
  const isOwner = role.isSuccess && role.data === 'owner';
  const needsOnboarding = isOwner && workspace.isSuccess && !workspace.data?.onboarding_completed;
  const navigate = useNavigate();
  useEffect(() => {
    if (needsOnboarding && path !== '/onboarding' && !path.startsWith('/settings')) navigate({ to: '/onboarding', replace: true });
  }, [needsOnboarding, path, navigate]);
  return (
    <div className="flex min-h-screen bg-background">
      <aside className={`app-sidebar sticky top-0 hidden h-dvh w-60 shrink-0 border-sidebar-border ${collapsed || path === '/onboarding' ? '' : 'md:block'}`}><SidebarNav /></aside>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="app-sidebar w-64 border-0 p-0"><SidebarNav onNavigate={() => setOpen(false)} /></SheetContent>
      </Sheet>
      <main className="min-w-0 flex-1">
        <div className={`sticky top-0 z-20 grid-cols-[auto_minmax(0,1fr)] items-center gap-3 border-b bg-card px-4 py-3 md:px-7 ${path === '/onboarding' ? 'hidden' : 'grid'}`}>
          <Button size="icon" variant="ghost" onClick={() => { if (window.innerWidth < 768) setOpen(true); else setCollapsed(!collapsed); }} aria-label="Toggle navigation" title="Toggle navigation"><Menu className="size-5 text-muted-foreground" /></Button>
          <WorkspaceHeader />
        </div>
        {pending && <div role="status" aria-label="Opening page" className="fixed bottom-4 right-4 z-40 flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm shadow-soft"><Loader2 className="size-4 animate-spin text-primary" />Opening page…</div>}
        <div className="product-content mx-auto max-w-[1440px] p-4 md:p-7 lg:px-9">{path !== '/onboarding' && !path.startsWith('/settings') && (workspace.isPending || role.isPending || needsOnboarding) ? <div className="grid min-h-[60vh] place-items-center"><Loader2 className="size-6 animate-spin text-primary" /></div> : <>{path !== '/onboarding' && <SectionTabs path={path} />}<Outlet /></>}</div>
      </main>
    </div>
  );
}
