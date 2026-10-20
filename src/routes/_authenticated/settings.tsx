import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { z } from 'zod';
import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Linkedin, LogOut, Mail, MessageCircle, Building2, UserRound, CreditCard, FileText, SlidersHorizontal, Settings2, Users, Send, CheckCircle2, AlertCircle, ArrowRight } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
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
const TAB_META: Record<(typeof TABS)[number], { label: string; icon: typeof Settings2; hint: string }> = {
  accounts: { label: 'Sending accounts', icon: Send, hint: 'Connect the accounts your outreach sends from' },
  workspace: { label: 'Workspace', icon: Building2, hint: 'Company details shared by your team' },
  profile: { label: 'Profile', icon: UserRound, hint: 'Your name, email and sign-in' },
  billing: { label: 'Billing', icon: CreditCard, hint: 'Plan and subscription' },
  templates: { label: 'Templates', icon: FileText, hint: 'Reusable message templates' },
  'custom-fields': { label: 'Custom fields', icon: SlidersHorizontal, hint: 'Extra fields on your leads' },
  preferences: { label: 'Preferences', icon: Settings2, hint: 'Sending hours and defaults' },
};

export const Route = createFileRoute('/_authenticated/settings')({
  validateSearch: z.object({ tab: z.enum(TABS).optional() }),
  head: () => ({ meta: [{ title: 'Settings — RevoLogic' }, { name: 'description', content: 'Manage your connected accounts, workspace, profile and templates.' }, { property: 'og:title', content: 'Settings — RevoLogic' }, { property: 'og:description', content: 'Workspace and account settings for your sales team.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' }] }),
  component: Settings,
});

function Settings() {
  const { tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  const active = tab ?? 'accounts';
  const { data: platformAdmin } = useQuery({ queryKey: ['platform-admin-access'], queryFn: async () => { const { data, error } = await supabase.rpc('is_platform_admin'); if (error) throw error; return data; } });
  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description={TAB_META[active].hint}>
        {platformAdmin && <Button variant="outline" asChild><Link to="/platform-admin">Platform administration</Link></Button>}
        <Button variant="outline" asChild><Link to="/team"><Users />Manage team</Link></Button>
      </PageHeader>
      <Tabs value={active} onValueChange={(v) => navigate({ search: { tab: v as (typeof TABS)[number] } })} className="settings-layout">
        <TabsList className="settings-navigation h-auto justify-start">
          {TABS.map((t) => { const Icon = TAB_META[t].icon; return <TabsTrigger key={t} value={t}><Icon className="mr-2 size-4 shrink-0" />{TAB_META[t].label}</TabsTrigger>; })}
        </TabsList>
        <TabsContent value="accounts"><SendingAccounts /></TabsContent>
        <TabsContent value="workspace"><div className="max-w-xl"><WorkspaceForm /></div></TabsContent>
        <TabsContent value="profile"><ProfileSettings /></TabsContent>
        <TabsContent value="billing"><SaasBilling /></TabsContent>
        <TabsContent value="templates"><EntityPage table="outreach_templates" /></TabsContent>
        <TabsContent value="custom-fields"><EntityPage table="custom_fields" /></TabsContent>
        <TabsContent value="preferences"><OutreachSettings /></TabsContent>
      </Tabs>
    </div>
  );
}

function ChannelCard({ icon: Icon, title, purpose, status, action, children }: {
  icon: typeof Mail; title: string; purpose: string; status: ReactNode; action?: ReactNode; children?: ReactNode;
}) {
  return (
    <article className="rounded-xl border bg-card p-5 shadow-soft">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-accent text-primary"><Icon className="size-5" /></span>
          <div className="min-w-0">
            <h2 className="flex flex-wrap items-center gap-2 text-sm font-semibold">{title}{status}</h2>
            <p className="mt-1 text-xs text-muted-foreground">{purpose}</p>
          </div>
        </div>
        {action}
      </div>
      {children && <div className="mt-4">{children}</div>}
    </article>
  );
}

function StatusPill({ ok, okText, badText }: { ok: boolean; okText: string; badText: string }) {
  return ok
    ? <Badge className="gap-1"><CheckCircle2 className="size-3" />{okText}</Badge>
    : <Badge variant="secondary" className="gap-1"><AlertCircle className="size-3" />{badText}</Badge>;
}

function SendingAccounts() {
  const status = useServerFn(getIntegrationStatus);
  const list = useServerFn(listUnipileAccounts);
  const connect = useServerFn(unipileConnectStart);
  const mailboxesFn = useServerFn(listMailboxes);
  const { data } = useQuery({ queryKey: ['integrations'], queryFn: () => status() });
  const { data: accounts = [] } = useQuery({ queryKey: ['unipile-accounts'], queryFn: () => list() });
  const { data: mailboxes = [] } = useQuery({ queryKey: ['mailboxes'], queryFn: () => mailboxesFn() });
  const [busy, setBusy] = useState(false);

  const linkedinOk = accounts.length > 0;
  const mailboxOk = mailboxes.length > 0;
  const whatsappOk = !!data?.whatsapp;

  return (
    <div className="max-w-3xl space-y-4">
      <p className="text-sm text-muted-foreground">
        These are the accounts your outreach is sent from. Connect each channel once — campaigns and sequences will use them automatically.
      </p>

      <ChannelCard
        icon={Linkedin} title="LinkedIn"
        purpose="Connection requests, messages and profile visits sent from your own LinkedIn account."
        status={<StatusPill ok={linkedinOk} okText={`${accounts.length} connected`} badText="Not connected" />}
        action={data?.unipile
          ? <Button disabled={busy} onClick={async () => { setBusy(true); try { window.location.href = (await connect()).url; } catch (e) { toast.error((e as Error).message); setBusy(false); } }}>{linkedinOk ? 'Add another' : 'Connect LinkedIn'}</Button>
          : undefined}
      >
        {linkedinOk && (
          <div className="space-y-1 rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">
            {accounts.map((a) => <p key={a.id}>{a.name || 'LinkedIn account'} · {a.status === 'ok' ? 'Connected' : 'Needs attention'}</p>)}
            <Button variant="link" className="h-auto p-0 text-xs" asChild><Link to="/linkedin">Manage sending limits</Link></Button>
          </div>
        )}
      </ChannelCard>

      <div>
        <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold"><Mail className="size-4 text-primary" />Email campaigns</h2>
        <p className="mb-3 text-xs text-muted-foreground">Bulk marketing emails to many leads at once. Requires a verified sender domain so emails stay out of spam.</p>
        <EmailSenderDomain />
      </div>

      <ChannelCard
        icon={Send} title="Email sequences"
        purpose="One-to-one sales emails sent from your own mailbox (Gmail, Outlook and others). Stops automatically when a lead replies."
        status={<StatusPill ok={mailboxOk} okText={`${mailboxes.length} connected`} badText="Not connected" />}
        action={<Button variant="outline" asChild><Link to="/email-accounts">{mailboxOk ? 'Manage mailboxes' : 'Connect a mailbox'}<ArrowRight className="size-4" /></Link></Button>}
      >
        {mailboxOk && (
          <div className="space-y-1 rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">
            {mailboxes.slice(0, 4).map((m) => <p key={m.id}>{m.email} · {m.paused ? 'Paused' : m.status === 'ok' ? 'Active' : 'Needs reconnect'}</p>)}
          </div>
        )}
      </ChannelCard>

      <ChannelCard
        icon={MessageCircle} title="WhatsApp Business"
        purpose="Approved template messages inside multichannel campaigns, with delivery and reply tracking."
        status={<StatusPill ok={whatsappOk} okText="Connected" badText="Not connected" />}
        action={<Button variant="outline" asChild><Link to="/connections">{whatsappOk ? 'Manage' : 'Connect'}<ArrowRight className="size-4" /></Link></Button>}
      />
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
