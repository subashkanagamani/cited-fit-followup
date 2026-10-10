import { createFileRoute, Link, Outlet, redirect, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  Bot, Building2, CheckSquare, Handshake, LayoutDashboard, Linkedin, ListChecks, LogOut, Mail,
  MessageCircle, SlidersHorizontal, Users, UserCog, Filter, Menu, Plug, Sparkles, Inbox, Send, Settings,
} from "lucide-react";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useMyRole, useSession } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { WorkspaceHeader } from "@/components/crm/WorkspaceHeader";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/auth", search: { redirect: location.pathname } });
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
  const { user } = useSession();
  const { data: role } = useMyRole(user?.id);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const signOut = async () => {
    await qc.cancelQueries(); qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  };
  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <Link to="/dashboard" className="flex items-center gap-2 px-5 py-6 font-display text-2xl font-semibold text-foreground">
        RevoLogic
      </Link>
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-4">
        {NAV.map((g) => (
          <div key={g.group}>
            <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider opacity-50">{g.group}</p>
            {g.items.map((i) => (
              <Link key={i.to} to={i.to} onClick={onNavigate}
                className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                activeProps={{ className: "bg-sidebar-accent text-sidebar-accent-foreground font-medium" }}>
                <i.icon className="size-4 shrink-0" />{i.label}
              </Link>
            ))}
          </div>
        ))}
      </nav>
      <div className="border-t border-sidebar-border p-4">
        <p className="truncate text-sm text-sidebar-accent-foreground">{user?.email}</p>
        <p className="text-xs capitalize opacity-60">{role}</p>
        <Button variant="ghost" onClick={signOut} className="mt-3 h-8 px-0 text-xs"><LogOut className="size-4" />Sign out</Button>
      </div>
    </div>
  );
}

function AppLayout() {
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const path = useRouterState({ select: (s) => s.location.pathname });
  return (
    <div className="flex min-h-screen">
      <aside className={`sticky top-0 hidden h-screen w-60 shrink-0 ${collapsed || path === '/onboarding' ? '' : 'md:block'}`}><SidebarNav /></aside>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-64 border-0 p-0"><SidebarNav onNavigate={() => setOpen(false)} /></SheetContent>
      </Sheet>
      <main className="min-w-0 flex-1">
        <div className={`sticky top-0 z-20 grid-cols-[auto_minmax(0,1fr)] items-center gap-3 border-b bg-card px-4 py-3 md:px-6 ${path === '/onboarding' ? 'hidden' : 'grid'}`}>
          <Button size="icon" variant="outline" onClick={() => { if (window.innerWidth < 768) setOpen(true); else setCollapsed(!collapsed); }} aria-label="Toggle navigation" title="Toggle navigation"><Menu className="size-5" /></Button>
          <WorkspaceHeader />
        </div>
        <div key={path} className="mx-auto max-w-[1440px] p-4 md:p-8 lg:px-10"><Outlet /></div>
      </main>
    </div>
  );
}
