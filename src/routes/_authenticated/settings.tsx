import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { z } from 'zod';
import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Linkedin, LogOut, Mail, MessageCircle, ArrowRight, Plus } from 'lucide-react';
import { useOutreachBoard } from '@/lib/outreach-board';
import { countResetsAt, dailyCap } from '@/lib/sending-limits';
import { ago, initials } from '@/lib/dates';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { WorkspaceForm } from '@/components/crm/WorkspaceForm';
import { PageHeader } from '@/components/crm/PageHeader';
import { EntityPage } from '@/components/crm/EntityPage';
import { OutreachSettings } from '@/components/crm/OutreachOperations';
import { EmailSenderDomain } from '@/components/crm/EmailSenderDomain';
import { getIntegrationStatus, listUnipileAccounts, unipileConnectStart } from '@/lib/integrations.functions';
import { listMailboxes } from '@/lib/mailboxes.functions';
import { useMyRole, useSession } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { SaasBilling } from '@/components/crm/SaasBilling';

const TABS = ['accounts', 'workspace', 'profile', 'billing', 'templates', 'custom-fields', 'preferences'] as const;

export const Route = createFileRoute('/_authenticated/settings')({
  validateSearch: z.object({ tab: z.enum(TABS).optional() }),
  head: () => ({ meta: [{ title: 'Settings — RevoLogic' }, { name: 'description', content: 'Manage your connected accounts, workspace, profile and templates.' }, { property: 'og:title', content: 'Settings — RevoLogic' }, { property: 'og:description', content: 'Workspace and account settings for your sales team.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' }] }),
  component: Settings,
});

function Settings() {
  const { tab } = Route.useSearch();
  const active = tab === 'custom-fields' ? 'templates' : tab === 'preferences' ? 'workspace' : tab ?? 'accounts';
  if (active === 'accounts') return <Channels />;
  if (active === 'workspace') return <div className="space-y-8"><PageHeader title="Workspace" subtitle="Company details and the defaults your outreach uses." /><div className="max-w-xl"><WorkspaceForm /></div><div className="border-t pt-8"><OutreachSettings /></div></div>;
  if (active === 'profile') return <div className="space-y-6"><PageHeader title="Profile & security" subtitle="Your name, email and sign-in." /><ProfileSettings /></div>;
  if (active === 'billing') return <div className="space-y-6"><PageHeader title="Billing & usage" subtitle="Your plan, and how much your outreach is spending."><Button variant="outline" className="h-10" asChild><Link to="/cost-controls">Usage and spending limits<ArrowRight /></Link></Button></PageHeader><SaasBilling /></div>;
  return <div className="space-y-10"><EntityPage table="outreach_templates" description="Reusable step templates for new campaigns." /><div className="border-t pt-8"><EntityPage table="custom_fields" description="Extra details you want to keep on each prospect." /></div></div>;
}

function Bar({ label, used, limit }: { label: string; used: number; limit: number }) {
  return <div className="min-w-0"><div className="flex items-center justify-between gap-3 text-sm"><span className="truncate text-muted-foreground">{label}</span><span className="shrink-0 font-semibold tabular-nums">{used} / {limit}</span></div><div className="mt-1.5 h-1.5 rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, limit ? (100 * used) / limit : 0)}%` }} /></div></div>;
}

/** Channels: every sending account in one place, per the one-menu Settings design. */
function Channels() {
  const status = useServerFn(getIntegrationStatus);
  const list = useServerFn(listUnipileAccounts);
  const connect = useServerFn(unipileConnectStart);
  const mailboxesFn = useServerFn(listMailboxes);
  const { data } = useQuery({ queryKey: ['integrations'], queryFn: () => status() });
  const { data: accounts = [] } = useQuery({ queryKey: ['unipile-accounts'], queryFn: () => list() });
  const { data: mailboxes = [] } = useQuery({ queryKey: ['mailboxes'], queryFn: () => mailboxesFn() });
  const { data: board } = useOutreachBoard();
  const [busy, setBusy] = useState(false);
  const [domainOpen, setDomainOpen] = useState(false);
  const whatsappOk = !!data?.whatsapp;
  const now = new Date().toISOString();
  const pill = (ok: boolean, okText: string, badText: string) => ok ? <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-1 text-[13px] font-semibold text-success"><span className="size-1.5 rounded-full bg-success" />{okText}</span> : <span className="inline-flex shrink-0 rounded-full bg-muted px-2.5 py-1 text-[13px] font-semibold">{badText}</span>;
  const head = (Icon: typeof Mail, tone: string, title: string, purpose: string, right: ReactNode) => <div className="flex flex-wrap items-center gap-4 p-6"><span className={`grid size-12 shrink-0 place-items-center rounded-xl ${tone}`}><Icon className="size-6" /></span><div className="min-w-0 flex-1"><h2 className="text-lg font-semibold leading-tight">{title}</h2><p className="mt-0.5 text-sm text-muted-foreground">{purpose}</p></div>{right}</div>;
  const startConnect = async () => { setBusy(true); try { window.location.href = (await connect()).url; } catch (e) { toast.error((e as Error).message); setBusy(false); } };

  return (
    <div className="space-y-6">
      <PageHeader title="Channels" subtitle="Connect each channel once. Every campaign uses these accounts automatically." />
      <article className="surface">
        {head(Linkedin, 'bg-primary text-primary-foreground', 'LinkedIn', 'Connection requests, profile views and messages from your own LinkedIn accounts', pill(accounts.length > 0, `${accounts.length} connected`, 'Not connected'))}
        {accounts.map(a => { const sent = board?.sentToday.get(a.id) ?? { invite: 0, message: 0 }; const held = a.invites_paused_until && a.invites_paused_until > now; const ok = a.status === 'ok' && !a.paused; return (
          <div key={a.id} className="grid items-center gap-4 border-t px-6 py-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
            <div className="flex min-w-0 items-center gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-sm font-bold text-primary">{initials(a.name || 'LinkedIn')}</span><div className="min-w-0"><p className="truncate font-semibold">{a.name || 'LinkedIn account'}</p><p className="flex items-center gap-1.5 truncate text-sm text-muted-foreground"><span className={`size-1.5 shrink-0 rounded-full ${ok && !held ? 'bg-success' : 'bg-warning'}`} />{a.status !== 'ok' ? 'Needs reconnecting' : a.paused ? 'Paused' : held ? 'Requests paused by LinkedIn’s weekly limit' : 'Healthy'}{a.last_checked_at ? ` · checked ${ago(a.last_checked_at)}` : ''}</p></div></div>
            <Bar label="Requests today" used={sent.invite} limit={dailyCap(a.daily_invites, a)} />
            <Bar label="Messages today" used={sent.message} limit={dailyCap(a.daily_messages, a)} />
            <Button variant="outline" asChild><Link to="/linkedin">Manage</Link></Button>
          </div>
        ); })}
        {accounts.length > 0 && <p className="border-t px-6 py-3 text-sm text-muted-foreground">Today’s limits already include the weekend and warm-up reductions. The daily count starts again at {countResetsAt()}.</p>}
        <div className="border-t px-6 py-4">{data && !data.unipile ? <p className="text-sm text-muted-foreground">LinkedIn sending isn’t switched on for this workspace yet. <Link to="/connections" className="font-semibold text-primary hover:underline">Set it up</Link></p> : <button type="button" disabled={busy} onClick={startConnect} className="inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline disabled:opacity-50"><Plus className="size-4" />Add LinkedIn account</button>}</div>
      </article>

      <article className="surface">
        {head(Mail, 'bg-coral-soft text-destructive', 'Email', 'Send email steps and newsletters from your own mailbox and domain', pill(mailboxes.length > 0, `${mailboxes.length} connected`, 'Not connected'))}
        {mailboxes.map(m => <div key={m.id} className="flex items-center justify-between gap-3 border-t px-6 py-3 text-sm"><span className="truncate font-medium">{m.email}</span><span className="shrink-0 text-muted-foreground">{m.paused ? 'Paused' : m.status === 'ok' ? 'Active' : 'Needs reconnecting'}</span></div>)}
        <div className="grid items-center gap-4 border-t p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
          <Link to="/email-accounts" className="flex items-center gap-3 rounded-xl border border-primary/30 bg-accent/50 p-4 transition-colors hover:border-primary"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">1</span><span className="min-w-0"><span className="block font-semibold">Connect a mailbox</span><span className="block truncate text-sm text-muted-foreground">Gmail, Outlook or any SMTP mailbox</span></span></Link>
          <button type="button" onClick={() => setDomainOpen(o => !o)} aria-expanded={domainOpen} className="flex items-center gap-3 rounded-xl border bg-muted/40 p-4 text-left transition-colors hover:border-primary/40"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-muted text-xs font-bold">2</span><span className="min-w-0"><span className="block font-semibold">Verify your sending domain</span><span className="block truncate text-sm text-muted-foreground">Add DNS records so emails stay out of spam</span></span></button>
          <Button className="h-10" asChild><Link to="/email-accounts">{mailboxes.length ? 'Manage mailboxes' : 'Connect mailbox'}</Link></Button>
        </div>
        {domainOpen && <div className="border-t p-6"><EmailSenderDomain /></div>}
      </article>

      <article className="surface">
        {head(MessageCircle, 'bg-success-soft text-success', 'WhatsApp Business', 'Send approved template messages to prospects who opted in', <div className="flex items-center gap-3">{whatsappOk && pill(true, 'Connected', '')}<Button variant="outline" className="h-10" asChild><Link to="/connections">{whatsappOk ? 'Manage' : 'Connect'}</Link></Button></div>)}
      </article>
    </div>
  );
}

function ProfileSettings() {
  const { user } = useSession(); const { data: role } = useMyRole(user?.id); const qc = useQueryClient(); const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const signOut = async () => {
    await qc.cancelQueries(); qc.clear();
    await supabase.auth.signOut();
    navigate({ to: '/auth', replace: true });
  };
  const { data: profile } = useQuery({ queryKey: ['my-profile', user?.id], enabled: !!user, queryFn: async () => { if (!user) return null; const { data, error } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(); if (error) throw error; return data; } });
  return <form key={profile?.full_name ?? 'profile'} className="max-w-xl space-y-5" onSubmit={async e => { e.preventDefault(); if (!user) return; const name = String(new FormData(e.currentTarget).get('name')).trim(); setBusy(true); const { error } = await supabase.from('profiles').update({ full_name: name }).eq('id', user.id); if (error) toast.error(error.message); else { const result = await supabase.auth.updateUser({ data: { full_name: name } }); if (result.error) toast.error(result.error.message); else toast.success('Profile saved'); qc.invalidateQueries({ queryKey: ['my-profile'] }); } setBusy(false); }}><h2 className="text-base font-semibold">Your profile</h2><label className="block text-sm">Full name<Input className="mt-2" name="name" maxLength={200} defaultValue={profile?.full_name ?? String(user?.user_metadata?.['full_name'] ?? '')} /></label><label className="block text-sm">Email<Input className="mt-2" readOnly value={user?.email ?? ''} /></label><p className="text-sm capitalize text-muted-foreground">Role: {role ?? '…'}</p><div className="flex items-center gap-2"><Button disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</Button><Button type="button" variant="ghost" onClick={signOut}><LogOut className="size-4" />Sign out</Button></div></form>;
}
