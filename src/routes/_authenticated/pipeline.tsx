import { useMemo, useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, MoreHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { PageHeader } from '@/components/crm/PageHeader';
import { supabase } from '@/integrations/supabase/client';
import { listUnipileAccounts } from '@/lib/integrations.functions';
import { fullName, useRows } from '@/lib/crm-data';
import { useOutreachBoard, type ProspectProgress } from '@/lib/outreach-board';
import { BOARD_STAGES, STAGE_LABEL, type Stage } from '@/lib/prospect-stage';
import { initials, shortWhen } from '@/lib/dates';
import { pageHead } from '@/lib/page-head';

export const Route = createFileRoute('/_authenticated/pipeline')({
  head: () => pageHead('Pipeline', 'Where every contacted prospect stands, updated automatically from campaigns and the Inbox.'),
  component: PipelinePage,
});

const EMPTY: Partial<Record<Stage, string>> = {
  contacted: 'Prospects appear here as soon as a campaign sends them a request or message',
  connected: 'Prospects who accept your connection request move here',
  replied: 'Anyone who replies moves here automatically',
  interested: 'Mark a reply as Interested in the Inbox and it lands here',
  meeting: 'Meetings booked from the Inbox appear here',
  won: 'Move a prospect here when the deal closes',
};
const AVATAR = ['bg-accent text-primary', 'bg-success-soft text-success', 'bg-warning-soft text-highlight-foreground', 'bg-coral-soft text-destructive'];
const since = (iso: string | null) => { if (!iso) return ''; const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000); return new Date(iso).toDateString() === new Date().toDateString() ? 'today' : d < 1 ? '1d' : `${d}d`; };

function status(stage: Stage, p: ProspectProgress): { text: string; urgent?: boolean } {
  if (stage === 'contacted') return { text: `Request sent · ${since(p.invitedAt ?? p.at)}` };
  if (stage === 'connected') return { text: `Accepted · ${since(p.connectedAt)}` };
  if (stage === 'replied') return p.lastMine === false ? { text: `Needs reply · ${shortWhen(p.at)}`, urgent: true } : { text: `You replied · ${shortWhen(p.at)}` };
  return { text: `Updated · ${shortWhen(p.at)}` };
}

function PipelinePage() {
  const qc = useQueryClient();
  const { data: board, isPending } = useOutreachBoard();
  const { data: contacts = [] } = useRows('contacts');
  const { data: companies = [] } = useRows('companies');
  const { data: accounts = [] } = useQuery({ queryKey: ['unipile-accounts'], queryFn: () => listUnipileAccounts() });
  const [campaign, setCampaign] = useState('all');
  const [account, setAccount] = useState('all');
  const [more, setMore] = useState<Partial<Record<Stage, number>>>({});
  const person = useMemo(() => new Map(contacts.map(c => [c.id, c])), [contacts]);
  const companyName = useMemo(() => new Map(companies.map(c => [c.id, String(c.name ?? '')])), [companies]);
  const cards = [...(board?.byContact.entries() ?? [])].filter(([, p]) => p.stage !== 'not_contacted' && (campaign === 'all' || p.campaignId === campaign) && (account === 'all' || p.accountId === account)).sort((a, b) => (b[1].at ?? '').localeCompare(a[1].at ?? ''));
  const inProgress = cards.filter(([, p]) => p.stage !== 'lost').length;
  const lost = cards.length - inProgress;
  const setOutcome = async (enrollmentId: string, outcome: 'won' | 'lost' | 'unqualified') => {
    const { error } = await supabase.from('linkedin_enrollments').update({ outcome }).eq('id', enrollmentId);
    if (error) toast.error(error.message); else { toast.success(outcome === 'won' ? 'Marked as won' : outcome === 'unqualified' ? 'Moved back' : 'Marked as lost'); void qc.invalidateQueries({ queryKey: ['outreach-board'] }); }
  };

  return (
    <div className="space-y-5">
      <PageHeader title="Pipeline" subtitle={`${inProgress} ${inProgress === 1 ? 'prospect' : 'prospects'} in progress · stages update automatically from campaigns and Inbox${lost ? ` · ${lost} not interested` : ''}`}>
        <Select value={campaign} onValueChange={setCampaign}><SelectTrigger className="h-10 w-auto max-w-64 gap-2 bg-card" aria-label="Campaign"><SelectValue /></SelectTrigger><SelectContent align="end"><SelectItem value="all">All campaigns</SelectItem>{(board?.campaigns ?? []).map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select>
        <Select value={account} onValueChange={setAccount}><SelectTrigger className="h-10 w-auto gap-2 bg-card" aria-label="Sending account"><SelectValue /></SelectTrigger><SelectContent align="end"><SelectItem value="all">All accounts</SelectItem>{accounts.map(a => <SelectItem key={a.id} value={a.id}>{a.name || 'LinkedIn account'}</SelectItem>)}</SelectContent></Select>
      </PageHeader>
      <div className="grid auto-cols-[minmax(220px,1fr)] grid-flow-col gap-4 overflow-x-auto pb-2">
        {BOARD_STAGES.map(stage => {
          const column = cards.filter(([, p]) => p.stage === stage);
          const limit = more[stage] ?? 4;
          return (
            <section key={stage} aria-label={STAGE_LABEL[stage]} className="flex min-h-[60vh] min-w-0 flex-col rounded-2xl bg-muted/70 p-3">
              <h2 className="flex items-center justify-between px-1.5 pb-3 pt-1 text-[15px] font-semibold">{STAGE_LABEL[stage]}<span className="rounded-full bg-card px-2.5 py-0.5 text-xs font-semibold tabular-nums">{isPending ? '…' : column.length}</span></h2>
              <div className="space-y-3">
                {column.slice(0, limit).map(([id, p], i) => { const c = person.get(id); const name = fullName(c) || 'Prospect'; const st = status(stage, p); return (
                  <article key={id} className="group relative rounded-xl border bg-card p-3.5 shadow-soft">
                    <Link to="/prospects/$id" params={{ id }} className="block">
                      <div className="flex items-center gap-2.5 pr-6">{c?.profile_picture ? <img src={c.profile_picture} alt="" referrerPolicy="no-referrer" className="size-8 shrink-0 rounded-full object-cover" /> : <span className={`grid size-8 shrink-0 place-items-center rounded-full text-[11px] font-bold ${AVATAR[i % AVATAR.length]}`}>{initials(name)}</span>}<p className="min-w-0 text-[15px] font-semibold leading-snug">{name}</p></div>
                      <p className="mt-2 truncate text-sm text-muted-foreground">{stage === 'contacted' ? companyName.get(c?.company_id) || board?.campaignName.get(p.campaignId) : board?.campaignName.get(p.campaignId)}</p>
                      <p className={`mt-1.5 flex items-center gap-1.5 text-[13px] font-medium ${st.urgent ? 'text-highlight-foreground' : 'text-muted-foreground'}`}><Clock className="size-3.5 shrink-0" />{st.text}</p>
                    </Link>
                    {['replied', 'interested', 'meeting', 'won'].includes(stage) && <DropdownMenu><DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="absolute right-1.5 top-1.5 size-7" aria-label={`Move ${name}`}><MoreHorizontal className="size-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end">{stage !== 'won' && <DropdownMenuItem onSelect={() => setOutcome(p.enrollmentId, 'won')}>Mark as won</DropdownMenuItem>}{stage === 'won' && <DropdownMenuItem onSelect={() => setOutcome(p.enrollmentId, 'unqualified')}>Move back</DropdownMenuItem>}<DropdownMenuItem onSelect={() => setOutcome(p.enrollmentId, 'lost')}>Mark as lost</DropdownMenuItem></DropdownMenuContent></DropdownMenu>}
                  </article>
                ); })}
                {column.length > limit && <button type="button" className="px-1.5 text-sm font-semibold text-primary hover:underline" onClick={() => setMore(m => ({ ...m, [stage]: limit + 20 }))}>+ {column.length - limit} more</button>}
                {!isPending && !column.length && <p className="rounded-xl border border-dashed px-4 py-5 text-center text-sm leading-5 text-muted-foreground">{EMPTY[stage]}</p>}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
