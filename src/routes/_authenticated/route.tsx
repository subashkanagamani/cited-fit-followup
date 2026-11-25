import { AppLogo } from "@/components/crm/AppLogo";
import { createFileRoute, Link, Outlet, redirect, useNavigate, useRouterState } from "@tanstack/react-router";
import { useWorkspace, useWorkspaceRole } from "@/lib/workspace";
import {
  AtSign, Building2, CheckSquare, Handshake, Inbox, LayoutDashboard, Linkedin, ListChecks, Loader2,
  Users, Filter, Menu, Plug, Send, Settings, Sparkles, Workflow, ChevronRight, Mail, MessageCircle, ChartNoAxesCombined, FileChartColumn, FolderKanban, Wallet, Bell, ClipboardCheck,
} from "lucide-react";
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

const NAV = [
  { group: "Workspace", icon: LayoutDashboard, items: [
    { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { to: "/tasks", label: "Tasks", icon: CheckSquare },
    { to: "/agency", label: "Agency clients", icon: Building2 },
    { to: "/agency-reports", label: "Agency reports", icon: FileChartColumn },
    { to: "/notifications", label: "Notifications", icon: Bell },
    { to: "/projects", label: "Client projects", icon: FolderKanban },
    { to: "/cost-controls", label: "Spending controls", icon: Wallet },
    { to: "/recommendations", label: "Weekly review", icon: ClipboardCheck },
  ]},
  { group: "Campaigns", icon: Send, items: [
    { to: '/campaign-review', label: 'Campaign review', icon: ClipboardCheck },
    { to: '/ai-outreach', label: 'AI outreach', icon: Sparkles },
    { to: '/campaigns', label: 'LinkedIn', icon: Linkedin },
    { to: '/email', label: 'Marketing email', icon: Mail },
    { to: '/sequences', label: 'Sales sequences', icon: Send },
    { to: '/email-accounts', label: 'Email accounts', icon: AtSign },
    { to: '/whatsapp', label: 'WhatsApp', icon: MessageCircle },
    { to: '/automations', label: 'Multichannel outreach', icon: Workflow },
    { to: '/inbox', label: 'Inbox', icon: Inbox },
  ]},
  { group: "CRM", icon: Users, items: [
    { to: "/contacts", label: "Leads", icon: Users },
    { to: "/imports", label: "Upload review", icon: ListChecks },
    { to: "/lead-pipeline", label: "Lead pipeline", icon: FolderKanban },
    { to: "/companies", label: "Companies", icon: Building2 },
    { to: "/lists", label: "List", icon: ListChecks },
    { to: "/segments", label: "Segments", icon: Filter },
    { to: "/deals", label: "Deals", icon: Handshake },
    { to: "/tasks", label: "Tasks", icon: CheckSquare },
  ]},
  { group: "More tools", icon: ChartNoAxesCombined, items: [
    { to: "/analytics", label: "Analytics", icon: ChartNoAxesCombined },
    { to: "/lead-finder", label: "Lead finder", icon: Sparkles },
    { to: "/report-builder", label: "Report Builder", icon: FileChartColumn },
    { to: "/integrations", label: "Integration", icon: Plug },
    { to: "/agency-integrations", label: "Integration preparation", icon: Plug },
  ]},
] as const;

function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const path = useRouterState({ select: s => s.location.pathname });
  const [expanded, setExpanded] = useState<Record<string, { path: string; open: boolean }>>({});
  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <Link to="/dashboard" className="flex items-center gap-3 px-5 py-6 font-display text-xl font-semibold text-sidebar-accent-foreground">
        <AppLogo />
      </Link>
      <nav aria-label="Main navigation" className="sidebar-scroll flex-1 space-y-2 overflow-y-auto px-3 pb-4 pt-2">
        {NAV.map((g) => {
          const active = g.items.some(item => path === item.to || path.startsWith(`${item.to}/`));
          const saved = expanded[g.group];
          const open = saved?.path === path ? saved.open : active;
          const id = `navigation-${g.group.toLowerCase().replaceAll(' ', '-')}`;
          return (
          <div key={g.group} role="group" aria-label={g.group}>
            <Button variant="ghost" aria-expanded={open} aria-controls={id} onClick={() => setExpanded(previous => ({ ...previous, [g.group]: { path, open: !open } }))} className={`h-auto min-h-11 w-full justify-start gap-3 rounded-md px-3 py-2 text-[13px] hover:bg-sidebar-accent hover:text-sidebar-accent-foreground ${active ? 'bg-sidebar-accent text-sidebar-accent-foreground' : 'text-sidebar-foreground'}`}>
              <g.icon className="size-[18px] shrink-0" /><span className="flex-1 text-left">{g.group}</span><ChevronRight className={`size-4 shrink-0 transition-transform motion-reduce:transition-none ${open ? 'rotate-90' : ''}`} />
            </Button>
            {open && <div id={id} className="ml-5 mt-1 space-y-1 border-l border-sidebar-border pl-2">
                  {g.items.map(item => <Link key={item.to} to={item.to} preload="intent" onClick={onNavigate} className="flex min-h-10 items-center gap-2.5 rounded-md px-3 py-2 text-xs text-sidebar-foreground/80 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground" activeProps={{ className: 'bg-sidebar-accent text-sidebar-accent-foreground font-medium' }}>
                    <item.icon className="size-4 shrink-0" /><span className="min-w-0">{item.label}{item.to === '/automations' && <span className="mt-0.5 block text-[10px] text-sidebar-foreground/60">Automation</span>}</span>
                  </Link>)}
            </div>}
          </div>
          );
        })}
      </nav>
      <div className="shrink-0 border-t border-sidebar-border p-3"><Link to="/settings" preload="intent" onClick={onNavigate} className="flex min-h-11 items-center gap-3 rounded-md px-3 text-[13px] hover:bg-sidebar-accent hover:text-sidebar-accent-foreground" activeProps={{ className: 'bg-sidebar-accent text-sidebar-accent-foreground' }}><Settings className="size-[18px]" />Settings</Link></div>
    </div>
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
        <div className="product-content mx-auto max-w-[1440px] p-4 md:p-7 lg:px-9">{path !== '/onboarding' && !path.startsWith('/settings') && (workspace.isPending || role.isPending || needsOnboarding) ? <div className="grid min-h-[60vh] place-items-center"><Loader2 className="size-6 animate-spin text-primary" /></div> : <Outlet />}</div>
      </main>
    </div>
  );
}
