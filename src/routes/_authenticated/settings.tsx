import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { z } from 'zod';
import { useState } from 'react';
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
import { SettingsPage, SettingsRow, SettingsSection, StatusText } from '@/components/crm/SettingsLayout';
import { EntityPage } from '@/components/crm/EntityPage';
import { OutreachSettings } from '@/components/crm/OutreachOperations';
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
  if (active === 'workspace') return <SettingsPage title="Workspace" description="Company details and sending defaults."><SettingsSection title="Company" description="The AI uses this when it writes and replies for you."><WorkspaceForm /></SettingsSection><OutreachSettings /></SettingsPage>;
  if (active === 'profile') return <SettingsPage title="Profile & security" description="Your name, email and sign-in."><ProfileSettings /></SettingsPage>;
  if (active === 'billing') return <SettingsPage wide title="Billing & usage" description="Your plan and what your outreach costs." actions={<Button variant="outline" asChild><Link to="/cost-controls">Spending limits<ArrowRight /></Link></Button>}><SaasBilling /></SettingsPage>;
  return <SettingsPage title="Templates & fields" description="Reusable campaign steps and extra prospect fields.">
    <SettingsSection title="Step templates" description="Start new campaign steps from these."><div className="py-4"><EntityPage table="outreach_templates" embedded compact /></div></SettingsSection>
    <SettingsSection title="Custom fields" description="Extra details kept on each prospect."><div className="py-4"><EntityPage table="custom_fields" embedded compact /></div></SettingsSection>
  </SettingsPage>;
}

function Bar({ label, used, limit }: { label: string; used: number; limit: number }) {
  return <div className="min-w-0"><div className="flex items-center justify-between gap-3 text-sm"><span className="truncate text-muted-foreground">{label}</span><span className="shrink-0 font-semibold tabular-nums">{used} / {limit}</span></div><div className="mt-1.5 h-1.5 rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, limit ? (100 * used) / limit : 0)}%` }} /></div></div>;
}

/** Channels: every sending account in one place. Details live on each channel's own page (Manage). */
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
  const whatsappOk = !!data?.whatsapp;
  const now = new Date().toISOString();
  const startConnect = async () => { setBusy(true); try { window.location.href = (await connect()).url; } catch (e) { toast.error((e as Error).message); setBusy(false); } };
  const title = (Icon: typeof Mail, name: string) => <span className="inline-flex items-center gap-2"><Icon className="size-4 text-muted-foreground" />{name}</span>;

  return (
    <SettingsPage title="Channels" description="The accounts your campaigns send from.">
      <SettingsSection title={title(Linkedin, 'LinkedIn')} description={accounts.length ? `${accounts.length} connected · counts restart at ${countResetsAt()}` : 'Not connected'}
        actions={data && !data.unipile ? <Button variant="outline" size="sm" asChild><Link to="/connections">Set up</Link></Button> : <><Button variant="outline" size="sm" asChild><Link to="/linkedin">Manage</Link></Button><Button size="sm" disabled={busy} onClick={startConnect}><Plus />Add account</Button></>}>
        {accounts.length > 0 && <div>{accounts.map(a => { const sent = board?.sentToday.get(a.id) ?? { invite: 0, message: 0 }; const held = a.invites_paused_until && a.invites_paused_until > now; return (
          <div key={a.id} className="grid items-center gap-4 py-4 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)]">
            <div className="flex min-w-0 items-center gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-xs font-semibold text-primary">{initials(a.name || 'LinkedIn')}</span><div className="min-w-0"><p className="truncate text-sm font-medium">{a.name || 'LinkedIn account'}</p><StatusText tone={a.status !== 'ok' || a.paused || held ? 'warn' : 'ok'}>{a.status !== 'ok' ? 'Needs reconnecting' : a.paused ? 'Paused' : held ? 'Requests paused (weekly limit)' : `Healthy${a.last_checked_at ? ` · checked ${ago(a.last_checked_at)}` : ''}`}</StatusText></div></div>
            <Bar label="Requests today" used={sent.invite} limit={dailyCap(a.daily_invites, a)} />
            <Bar label="Messages today" used={sent.message} limit={dailyCap(a.daily_messages, a)} />
          </div>
        ); })}</div>}
      </SettingsSection>

      <SettingsSection title={title(Mail, 'Email')} description={mailboxes.length ? `${mailboxes.length} ${mailboxes.length === 1 ? 'mailbox' : 'mailboxes'} connected` : 'Not connected'}
        actions={<Button variant="outline" size="sm" asChild><Link to="/email-accounts">{mailboxes.length ? 'Manage' : 'Connect mailbox'}</Link></Button>}>
        <div>
          {mailboxes.map(m => <div key={m.id} className="flex items-center justify-between gap-3 py-3 text-sm"><span className="truncate font-medium">{m.email}</span><StatusText tone={m.paused || m.status !== 'ok' ? 'warn' : 'ok'}>{m.paused ? 'Paused' : m.status === 'ok' ? 'Active' : 'Needs reconnecting'}</StatusText></div>)}
          <div className="flex items-center justify-between gap-3 py-3 text-sm"><span className="min-w-0"><span className="block font-medium">Domains & senders</span><span className="block text-muted-foreground">For newsletters and bulk email</span></span><Button variant="ghost" size="sm" asChild><Link to="/email-accounts" search={{ tab: 'domains' }}>Manage<ArrowRight /></Link></Button></div>
        </div>
      </SettingsSection>

      <SettingsSection title={title(MessageCircle, 'WhatsApp Business')} description={whatsappOk ? 'Connected' : 'Not connected'}
        actions={<Button variant="outline" size="sm" asChild>{whatsappOk ? <Link to="/whatsapp">Manage</Link> : <Link to="/whatsapp/connect">Connect</Link>}</Button>} />
    </SettingsPage>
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
  return <>
    <form key={profile?.full_name ?? 'profile'} onSubmit={async e => { e.preventDefault(); if (!user) return; const name = String(new FormData(e.currentTarget).get('name')).trim(); setBusy(true); const { error } = await supabase.from('profiles').update({ full_name: name }).eq('id', user.id); if (error) toast.error(error.message); else { const result = await supabase.auth.updateUser({ data: { full_name: name } }); if (result.error) toast.error(result.error.message); else toast.success('Profile saved'); qc.invalidateQueries({ queryKey: ['my-profile'] }); } setBusy(false); }}>
      <SettingsSection title="Profile" footer={<Button disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button>}>
        <SettingsRow label="Full name" htmlFor="profile-name"><Input id="profile-name" name="name" maxLength={200} defaultValue={profile?.full_name ?? String(user?.user_metadata?.['full_name'] ?? '')} /></SettingsRow>
        <SettingsRow label="Email" hint="Used to sign in."><Input readOnly value={user?.email ?? ''} /></SettingsRow>
        <SettingsRow label="Role"><p className="pt-2 text-sm capitalize">{role ?? '…'}</p></SettingsRow>
      </SettingsSection>
    </form>
    <SettingsSection title="Session" description="Sign out of RevoLogic on this device." actions={<Button type="button" variant="outline" onClick={signOut}><LogOut className="size-4" />Sign out</Button>} />
  </>;
}
