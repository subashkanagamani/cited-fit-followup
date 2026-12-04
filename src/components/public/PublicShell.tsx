import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { AppLogo } from '@/components/crm/AppLogo';
import { Button } from '@/components/ui/button';
import { useSession } from '@/hooks/useAuth';
export function PublicNavigation() {
 const { session } = useSession();
 return <header className="relative mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-6"><Link to="/" aria-label="RevoLogic home" className="rounded-lg bg-card px-3 py-2"><AppLogo /></Link><nav aria-label="Website navigation" className="flex flex-wrap items-center gap-4 text-sm"><Link to="/pricing">Pricing</Link><Link to="/integrations-overview">Integrations</Link><Link to="/contact">Contact</Link><Button asChild size="sm"><Link to={session ? '/dashboard' : '/auth'}>{session ? 'Workspace' : 'Sign in'}</Link></Button></nav></header>;
}
export function PublicShell({ children }: { children: ReactNode }) { return <div className="min-h-screen bg-background"><PublicNavigation /><main className="mx-auto max-w-6xl px-6 py-10">{children}</main><footer className="mt-12 border-t px-6 py-8 text-center text-sm text-muted-foreground">RevoLogic · Sales workspace</footer></div>; }
