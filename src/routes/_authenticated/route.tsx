import { createFileRoute, Link, Outlet, redirect, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  Bot, Building2, CheckSquare, Handshake, LayoutDashboard, Linkedin, ListChecks, LogOut, Mail,
  MessageCircle, SlidersHorizontal, Users, UserCog, Filter, Menu, Plug, Sparkles,
} from "lucide-react";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useMyRole, useSession } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/auth", search: { redirect: location.pathname } });
  },
  component: AppLayout,
});

const NAV = [
  { group: "Sales", items: [
    { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { to: "/lead-finder", label: "Lead finder", icon: Sparkles },
    { to: "/contacts", label: "Contacts", icon: Users },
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
      <Link to="/dashboard" className="flex items-center gap-2 px-5 py-5 font-display text-lg font-semibold text-sidebar-accent-foreground">
        <span className="grid size-8 place-items-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">R</span>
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
                <i.icon className="size-4" />{i.label}
              </Link>
            ))}
          </div>
        ))}
      </nav>
      <div className="border-t border-sidebar-border p-4">
        <p className="truncate text-sm text-sidebar-accent-foreground">{user?.email}</p>
        <p className="text-xs capitalize opacity-60">{role}</p>
        <button onClick={signOut} className="mt-3 flex items-center gap-2 text-sm opacity-80 hover:opacity-100"><LogOut className="size-4" />Sign out</button>
      </div>
    </div>
  );
}

function AppLayout() {
  const [open, setOpen] = useState(false);
  const path = useRouterState({ select: (s) => s.location.pathname });
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 md:block"><SidebarNav /></aside>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-64 border-0 p-0"><SidebarNav onNavigate={() => setOpen(false)} /></SheetContent>
      </Sheet>
      <main className="min-w-0 flex-1">
        <div className="flex items-center gap-2 border-b bg-card px-4 py-3 md:hidden">
          <Button size="icon" variant="ghost" onClick={() => setOpen(true)} aria-label="Menu"><Menu className="size-5" /></Button>
          <span className="font-display font-semibold">RevoLogic</span>
        </div>
        <div key={path} className="mx-auto max-w-7xl p-4 md:p-8"><Outlet /></div>
      </main>
    </div>
  );
}
