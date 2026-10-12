import { createFileRoute, Link, Outlet, redirect, useRouterState } from "@tanstack/react-router";
import {
  Bot, Building2, CheckSquare, Handshake, LayoutDashboard, Linkedin, ListChecks, Mail, Loader2,
  MessageCircle, SlidersHorizontal, Users, UserCog, Filter, Menu, Plug, Sparkles, Inbox, Send, Settings, Workflow, ChevronRight,
} from "lucide-react";
import { useState } from "react";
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
  },
  component: AppLayout,
});

const NAV = [
  { group: "Workspace", items: [
    { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { to: "/contacts", label: "Prospects", icon: Users },
    { to: "/lead-finder", label: "Intent & lead finder", icon: Sparkles },
    { to: "/campaigns", label: "Campaigns", icon: Send },
    { to: "/inbox", label: "Inbox", icon: Inbox },
    { to: "/integrations", label: "Integrations", icon: Plug },
    { to: "/settings", label: "Settings", icon: Settings },
  ]},
  { group: "CRM", items: [
    { to: "/companies", label: "Companies", icon: Building2 },
    { to: "/deals", label: "Deals", icon: Handshake },
    { to: "/tasks", label: "Tasks", icon: CheckSquare },
  ]},
  { group: "Audience", items: [
    { to: "/lists", label: "Lists", icon: ListChecks },
    { to: "/segments", label: "Segments", icon: Filter },
  ]},
  { group: "Outreach", items: [
    { to: "/email", label: "Email", icon: Mail },
    { to: "/whatsapp", label: "WhatsApp", icon: MessageCircle },
    { to: "/linkedin", label: "LinkedIn", icon: Linkedin },
    { to: "/automations", label: "Automations", icon: Bot },
  ]},
  { group: "Settings", items: [
    { to: "/connections", label: "Connections", icon: Plug },
    { to: "/custom-fields", label: "Custom fields", icon: SlidersHorizontal },
    { to: "/team", label: "Team", icon: UserCog },
  ]},
] as const;

function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <Link to="/dashboard" className="flex items-center gap-3 border-b border-sidebar-border px-5 py-5 font-display text-xl font-semibold text-sidebar-accent-foreground">
        <span className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground"><Workflow className="size-5" /></span>RevoLogic
      </Link>
      <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-5">
        {NAV.map((g) => (
          <div key={g.group}>
            <p className="px-3 pb-2 text-[10px] font-semibold uppercase text-sidebar-foreground/60">{g.group}</p>
            {g.items.map((i) => (
              <Link key={i.to} to={i.to} preload="intent" onClick={onNavigate}
                className="mb-1 flex min-h-10 items-center gap-3 rounded-md px-3 py-2 text-[13px] transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                activeProps={{ className: "bg-sidebar-accent text-sidebar-accent-foreground font-medium" }}>
                <i.icon className={`size-[18px] shrink-0 ${g.group === 'Outreach' ? 'text-sidebar-foreground' : ''}`} /><span className="flex-1">{i.label}</span>
              </Link>
            ))}
          </div>
        ))}
      </nav>
    </div>
  );
}

function AppLayout() {
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const pending = useRouterState({ select: (s) => s.status === 'pending' });
  return (
    <div className="flex min-h-screen bg-background">
      <aside className={`app-sidebar sticky top-0 hidden h-screen w-56 shrink-0 border-sidebar-border ${collapsed || path === '/onboarding' ? '' : 'md:block'}`}><SidebarNav /></aside>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="app-sidebar w-64 border-0 p-0"><SidebarNav onNavigate={() => setOpen(false)} /></SheetContent>
      </Sheet>
      <main className="min-w-0 flex-1">
        <div className={`sticky top-0 z-20 grid-cols-[auto_minmax(0,1fr)] items-center gap-3 border-b bg-card px-4 py-3 md:px-7 ${path === '/onboarding' ? 'hidden' : 'grid'}`}>
          <Button size="icon" variant="ghost" onClick={() => { if (window.innerWidth < 768) setOpen(true); else setCollapsed(!collapsed); }} aria-label="Toggle navigation" title="Toggle navigation"><Menu className="size-5 text-muted-foreground" /></Button>
          <WorkspaceHeader />
        </div>
        {pending && <div role="status" aria-label="Opening page" className="fixed bottom-4 right-4 z-40 flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm shadow-soft"><Loader2 className="size-4 animate-spin text-primary" />Opening page…</div>}
        <div className="product-content mx-auto max-w-[1440px] p-4 md:p-7 lg:px-9"><Outlet /></div>
      </main>
    </div>
  );
}
