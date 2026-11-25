import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Bell, Search, Send, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { useSession } from '@/hooks/useAuth';
import { useRows } from '@/lib/crm-data';
import { useWorkspace } from '@/lib/workspace';
import { askWorkspace } from '@/lib/workspace.functions';
import { listWorkspaceNotifications } from '@/lib/agency-rollout.functions';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';

export function WorkspaceHeader() {
  const { user } = useSession(); const { data: workspace } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState(''); const [answer, setAnswer] = useState(''); const [busy, setBusy] = useState(false);
  const ask = useServerFn(askWorkspace);
  const { data: contacts = [] } = useRows('contacts', 'created_at', { enabled: open });
  const { data: notices } = useQuery({ queryKey: ['workspace-notifications'], queryFn: () => listWorkspaceNotifications(), refetchInterval:60000, enabled:!!user && !!workspace?.onboarding_completed });
  const matches = question.trim() ? contacts.filter(c => `${c.first_name} ${c.last_name} ${c.email ?? ''}`.toLowerCase().includes(question.toLowerCase())).slice(0, 5) : [];
  const initials = String(user?.user_metadata?.['full_name'] || user?.email || 'R').slice(0, 1).toUpperCase();
  return <>
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
      <Button variant="ghost" className="min-w-0 justify-start bg-muted/60 font-normal text-muted-foreground sm:w-72" onClick={() => setOpen(true)}><Search className="text-primary" /><span className="truncate">Search or ask your workspace…</span></Button>
      <div className="flex shrink-0 items-center gap-2"><WorkspaceSwitcher /><Button variant="outline" size="icon" aria-label="Notifications" title="Notifications" asChild className="relative"><Link to="/notifications"><Bell />{notices?.events.some(e=>!e.read) && <span className="absolute right-1 top-1 size-2 rounded-full bg-destructive" />}</Link></Button><Button variant="ghost" asChild className="px-1"><Link to="/settings" search={{ tab: 'profile' }} aria-label="Your profile"><span className="grid size-8 place-items-center rounded-full bg-ink text-ink-foreground">{initials}</span><span className="hidden max-w-28 truncate text-xs lg:inline">{user?.user_metadata?.['full_name'] || user?.email?.split('@')[0]}</span></Link></Button></div>
    </div>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-w-xl"><DialogTitle className="flex items-center gap-2"><Sparkles className="size-5 text-primary" />Workspace assistant</DialogTitle><form onSubmit={async e => { e.preventDefault(); setBusy(true); try { const result = await ask({ data: { question } }); setAnswer(result.answer); } catch (err) { toast.error((err as Error).message); } finally { setBusy(false); } }} className="flex gap-2"><Input aria-label="Ask about your pipeline" placeholder="Search a prospect or ask about your pipeline" value={question} onChange={e => { setQuestion(e.target.value); setAnswer(''); }} /><Button size="icon" aria-label="Ask AI" title="Ask AI" disabled={busy || !question.trim()}><Send /></Button></form>{matches.map(c => <Button key={c.id} asChild variant="ghost" className="justify-start"><Link to="/contacts/$id" params={{ id: c.id }} onClick={() => setOpen(false)}><Search />{c.first_name} {c.last_name}</Link></Button>)}{busy && <p className="text-sm text-muted-foreground">Reviewing your pipeline…</p>}{answer && <p className="max-h-96 overflow-y-auto whitespace-pre-wrap text-sm leading-relaxed">{answer}</p>}</DialogContent></Dialog>
  </>;
}