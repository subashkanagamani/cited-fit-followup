import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { AppLogo } from '@/components/crm/AppLogo';
import { Button } from '@/components/ui/button';
import { useSession } from '@/hooks/useAuth';
export function PublicNavigation() {
 const { session } = useSession();
 const link = 'rounded-md px-2 py-1 text-muted-foreground transition hover:text-foreground';
 return <header className="relative mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-5"><Link to="/" aria-label="RevoLogic home"><AppLogo /></Link><nav aria-label="Website navigation" className="flex flex-wrap items-center gap-2 text-sm font-medium"><Link to="/pricing" className={link}>Pricing</Link><Link to="/integrations-overview" className={link}>Integrations</Link><Link to="/contact" className={link}>Contact</Link>{session ? <Button asChild size="sm" className="ml-2"><Link to="/home">Open workspace</Link></Button> : <><Link to="/auth" className={link}>Sign in</Link><Button asChild size="sm" className="ml-1"><Link to="/auth">Start free</Link></Button></>}</nav></header>;
}
export function PublicShell({ children }: { children: ReactNode }) { return <div className="min-h-screen bg-background"><PublicNavigation /><main className="mx-auto max-w-6xl px-6 py-10">{children}</main><footer className="mt-12 border-t px-6 py-8 text-center text-sm text-muted-foreground">RevoLogic · Sales workspace</footer></div>; }
