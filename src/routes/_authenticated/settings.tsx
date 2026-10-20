import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { z } from 'zod';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Linkedin, LogOut, Mail, MessageCircle, Building2, UserRound, CreditCard, FileText, SlidersHorizontal, Settings2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { WorkspaceForm } from '@/components/crm/WorkspaceForm';
import { PageHeader } from '@/components/crm/PageHeader';
import { EntityPage } from '@/components/crm/EntityPage';
import { OutreachSettings } from '@/components/crm/OutreachOperations';
import { getIntegrationStatus, listUnipileAccounts, unipileConnectStart } from '@/lib/integrations.functions';
import { useMyRole, useSession } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { SaasBilling } from '@/components/crm/SaasBilling';

export const Route = createFileRoute('/_authenticated/settings')({ validateSearch: z.object({ tab: z.enum(['accounts', 'workspace', 'profile', 'billing', 'templates', 'custom-fields', 'preferences']).optional() }), head: () => ({ meta: [{ title: 'Settings — RevoLogic' }, { name: 'description', content: 'Manage your connected accounts, workspace, profile and templates.' }, { property: 'og:title', content: 'Settings — RevoLogic' }, { property: 'og:description', content: 'Workspace and account settings for your sales team.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' }] }), component: Settings });
function Settings() {
  const { tab } = Route.useSearch(); const navigate = Route.useNavigate();
  const {data:platformAdmin}=useQuery({queryKey:['platform-admin-access'],queryFn:async()=>{const {data,error}=await supabase.rpc('is_platform_admin');if(error)throw error;return data;}});
  return <div className="space-y-6"><PageHeader title="Settings">{platformAdmin&&<Button variant="outline" asChild><Link to="/platform-admin">Platform administration</Link></Button>}<Button variant="outline" asChild><Link to="/team"><Users />Manage team</Link></Button></PageHeader><Tabs value={tab ?? 'workspace'} onValueChange={v => navigate({ search: { tab: v as 'accounts' } })} className="settings-layout"><TabsList className="settings-navigation h-auto justify-start">{['accounts', 'workspace', 'profile', 'billing', 'templates', 'custom-fields', 'preferences'].map(t => <TabsTrigger key={t} value={t} className="capitalize">{(() => { const Icon = { accounts: Linkedin, workspace: Building2, profile: UserRound, billing: CreditCard, templates: FileText, 'custom-fields': SlidersHorizontal, preferences: Settings2 }[t] ?? Settings2; return <Icon className="mr-2 size-4 shrink-0" />; })()}{t.replace('-', ' ')}</TabsTrigger>)}</TabsList><TabsContent value="accounts"><AccountSettings /></TabsContent><TabsContent value="workspace"><div className="max-w-xl"><WorkspaceForm /></div></TabsContent><TabsContent value="profile"><ProfileSettings /></TabsContent><TabsContent value="billing"><SaasBilling /></TabsContent><TabsContent value="templates"><EntityPage table="outreach_templates" /></TabsContent><TabsContent value="custom-fields"><EntityPage table="custom_fields" /></TabsContent><TabsContent value="preferences"><OutreachSettings /></TabsContent></Tabs></div>;
}
function AccountSettings() {
  const status = useServerFn(getIntegrationStatus); const list = useServerFn(listUnipileAccounts); const connect = useServerFn(unipileConnectStart);
  const { data } = useQuery({ queryKey: ['integrations'], queryFn: () => status() });
  const { data: accounts = [] } = useQuery({ queryKey: ['unipile-accounts'], queryFn: () => list() });
  const [busy, setBusy] = useState(false);
  return <div className="space-y-5"><div className="border-b pb-4 text-sm"><span className="font-medium">Connected sending accounts</span><p className="mt-1 text-xs text-muted-foreground">{accounts.length} LinkedIn · {data?.resend ? 1 : 0} email sender · {data?.whatsapp ? 1 : 0} WhatsApp Business</p></div>{[{ title: 'LinkedIn', icon: Linkedin, connected: accounts.length > 0, text: 'Connection requests, messages and profile visits from your LinkedIn account.' }, { title: 'Email', icon: Mail, connected: !!data?.resend, text: 'Send email campaigns and consent-checked sequence steps.' }, { title: 'WhatsApp Business', icon: MessageCircle, connected: !!data?.whatsapp, text: 'Approved templates and delivery tracking through Meta.' }].map((item, i) => <article key={item.title} className="channel-card rounded-lg border bg-card p-5 shadow-soft"><div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4"><div className="flex min-w-0 items-center gap-3"><span className="channel-icon grid size-11 shrink-0 place-items-center rounded-lg bg-accent text-primary"><item.icon className="size-5" /></span><div className="min-w-0"><h2 className="text-sm font-semibold">{item.title}</h2><p className="mt-1 text-xs text-muted-foreground">{item.text}</p></div></div>{i === 0 && data?.unipile ? <Button disabled={busy} onClick={async () => { setBusy(true); try { window.location.href = (await connect()).url; } catch (e) { toast.error((e as Error).message); setBusy(false); } }}>Connect</Button> : <Button asChild variant="outline"><Link to="/connections">{item.connected ? 'Manage' : 'Connect'}</Link></Button>}</div><div className="mt-5 bg-muted/60 p-4 text-xs text-muted-foreground">{item.connected ? i === 0 ? accounts.map(a => `${a.name || 'LinkedIn'} · ${a.status === 'ok' ? 'Connected' : 'Needs attention'}`).join(' / ') : 'Provider connected' : 'Not connected'}</div>{i === 0 && accounts.length > 0 && <Button variant="link" className="mt-2 p-0" asChild><Link to="/linkedin">Manage sending limits</Link></Button>}</article>)}<div className="border-t py-4 text-sm text-muted-foreground">SMTP/IMAP and Gmail/Outlook two-way mail are not connected or implemented in this workspace; the email sender above does not receive inbox replies.</div></div>;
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