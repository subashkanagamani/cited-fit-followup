import { useEffect, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Bell, Search, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { useSession } from '@/hooks/useAuth';
import { fullName, useRows } from '@/lib/crm-data';
import { useWorkspace } from '@/lib/workspace';
import { askWorkspace } from '@/lib/workspace.functions';
import { listWorkspaceNotifications } from '@/lib/agency-rollout.functions';
import { useOutreachBoard } from '@/lib/outreach-board';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';

const PAGES = [
  { label: 'Home', to: '/home' }, { label: 'Inbox', to: '/inbox' }, { label: 'Campaigns', to: '/campaigns' }, { label: 'Prospects', to: '/prospects' },
  { label: 'Companies', to: '/companies' }, { label: 'Lists', to: '/lists' }, { label: 'Imports', to: '/imports' }, { label: 'Find leads', to: '/lead-finder' },
  { label: 'Pipeline', to: '/pipeline' }, { label: 'Tasks', to: '/tasks' }, { label: 'Reports', to: '/reports' }, { label: 'Settings', to: '/settings' },
  { label: 'LinkedIn accounts', to: '/linkedin' }, { label: 'Mailboxes', to: '/email-accounts' }, { label: 'Team', to: '/team' }, { label: 'Automations', to: '/automations' },
  { label: 'Notifications', to: '/notifications' }, { label: 'Billing & usage', to: '/cost-controls' },
] as const;

/** Top bar: where you are, a search that jumps to any prospect, campaign or page (Ctrl/⌘ K), and alerts. */
export function WorkspaceHeader({ title }: { title: string }) {
  const { user } = useSession(); const { data: workspace } = useWorkspace();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(''); const [answer, setAnswer] = useState(''); const [busy, setBusy] = useState(false);
  const ask = useServerFn(askWorkspace);
  const { data: contacts = [] } = useRows('contacts', 'created_at', { enabled: open });
  const { data: board } = useOutreachBoard();
  const { data: notices } = useQuery({ queryKey: ['workspace-notifications'], queryFn: () => listWorkspaceNotifications(), refetchInterval: 60000, enabled: !!user && !!workspace?.onboarding_completed });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(o => !o); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const go = (run: () => void) => { setOpen(false); setQuery(''); setAnswer(''); run(); };
  const askAi = async () => { setBusy(true); try { setAnswer((await ask({ data: { question: query } })).answer); } catch (err) { toast.error((err as Error).message); } finally { setBusy(false); } };
  const q = query.trim().toLowerCase();
  const people = q ? contacts.filter(c => `${fullName(c)} ${c.email ?? ''}`.toLowerCase().includes(q)).slice(0, 6) : [];
  return <>
    <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
      <p className="truncate text-sm font-semibold">{title}</p>
      <div className="flex shrink-0 items-center gap-2">
        <button type="button" onClick={() => setOpen(true)} className="flex h-10 items-center gap-2 rounded-lg bg-muted px-3 text-sm text-muted-foreground transition-colors hover:bg-accent sm:w-72 lg:w-[400px]" aria-label="Search prospects, campaigns or pages">
          <Search className="size-4 shrink-0" /><span className="hidden min-w-0 flex-1 truncate text-left sm:block">Search prospects, campaigns or pages…</span><kbd className="hidden rounded border bg-card px-1.5 py-0.5 text-[10px] font-medium sm:block">⌘K</kbd>
        </button>
        <WorkspaceSwitcher />
        <Button variant="outline" size="icon" aria-label="Notifications" title="Notifications" asChild className="relative size-10"><Link to="/notifications"><Bell />{notices?.events.some(e => !e.read) && <span className="absolute right-2 top-2 size-2 rounded-full bg-destructive" />}</Link></Button>
      </div>
    </div>
    <CommandDialog open={open} onOpenChange={o => { setOpen(o); if (!o) { setQuery(''); setAnswer(''); } }}>
      <CommandInput placeholder="Search prospects, campaigns or pages…" value={query} onValueChange={v => { setQuery(v); setAnswer(''); }} />
      <CommandList>
        <CommandEmpty>Nothing matches “{query}”.</CommandEmpty>
        {people.length > 0 && <CommandGroup heading="Prospects">{people.map(c => <CommandItem key={c.id} value={`prospect ${fullName(c)} ${c.email ?? ''} ${c.id}`} onSelect={() => go(() => navigate({ to: '/prospects/$id', params: { id: c.id } }))}>{fullName(c)}<span className="ml-2 truncate text-xs text-muted-foreground">{c.job_title || c.email || ''}</span></CommandItem>)}</CommandGroup>}
        <CommandGroup heading="Campaigns">{(board?.campaigns ?? []).map(c => <CommandItem key={c.id} value={`campaign ${c.name} ${c.id}`} onSelect={() => go(() => navigate({ to: '/campaign-details/$campaignId', params: { campaignId: c.id } }))}>{c.name}</CommandItem>)}</CommandGroup>
        <CommandGroup heading="Pages">{PAGES.map(p => <CommandItem key={p.to} value={`page ${p.label}`} onSelect={() => go(() => navigate({ to: p.to }))}>{p.label}</CommandItem>)}</CommandGroup>
        {q.length > 3 && <CommandGroup heading="Ask"><CommandItem value={`ask ${query}`} disabled={busy} onSelect={askAi}><Sparkles className="text-primary" />{busy ? 'Reviewing your pipeline…' : `Ask about “${query}”`}</CommandItem></CommandGroup>}
      </CommandList>
      {answer && <p className="max-h-60 overflow-y-auto whitespace-pre-wrap border-t p-4 text-sm leading-relaxed">{answer}</p>}
    </CommandDialog>
  </>;
}
