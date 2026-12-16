import { Link, useRouterState } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { Bell, Building2, CreditCard, FileText, Handshake, Link2, MessageSquare, Send, ShieldCheck, UserRound, Users, Zap, FolderKanban, type LucideIcon } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { listAgencyData } from '@/lib/agency.functions';

type Item = { key: string; label: string; icon: LucideIcon; paths: string[]; tab?: string };
const GROUPS: { label: string; items: Item[] }[] = [
  { label: 'Workspace', items: [
    { key: 'channels', label: 'Channels', icon: Send, paths: ['/settings', '/linkedin', '/email-accounts', '/connections'], tab: 'accounts' },
    { key: 'workspace', label: 'Workspace', icon: Building2, paths: ['/settings'], tab: 'workspace' },
    { key: 'website-chat', label: 'Website chat', icon: MessageSquare, paths: ['/website-chat'] },
    { key: 'team', label: 'Team', icon: Users, paths: ['/team'] },
    { key: 'templates', label: 'Templates & fields', icon: FileText, paths: ['/settings', '/custom-fields'], tab: 'templates' },
  ] },
  { label: 'Automation', items: [
    { key: 'automations', label: 'Automations', icon: Zap, paths: ['/automations'] },
    { key: 'integrations', label: 'Integrations', icon: Link2, paths: ['/integrations', '/agency-integrations'] },
    { key: 'notifications', label: 'Notifications', icon: Bell, paths: ['/notifications'] },
  ] },
  { label: 'Account', items: [
    { key: 'billing', label: 'Billing & usage', icon: CreditCard, paths: ['/settings', '/cost-controls'], tab: 'billing' },
    { key: 'profile', label: 'Profile & security', icon: UserRound, paths: ['/settings'], tab: 'profile' },
  ] },
];
const AGENCY: Item[] = [
  { key: 'agency', label: 'Agency clients', icon: Handshake, paths: ['/agency'] },
  { key: 'projects', label: 'Client projects', icon: FolderKanban, paths: ['/projects'] },
];

/** Which settings page is open, also used for the "Settings / Channels" title in the top bar. */
export function settingsLabel(path: string, tab?: string) {
  const all = [...GROUPS.flatMap(g => g.items), ...AGENCY];
  const page = all.find(i => path === '/settings' ? i.paths[0] === '/settings' && i.tab === (tab === 'custom-fields' ? 'templates' : tab === 'preferences' ? 'workspace' : tab ?? 'accounts') : i.paths.some(p => path === p || path.startsWith(`${p}/`)));
  return path.startsWith('/platform-admin') ? 'Platform administration' : page?.label ?? 'Settings';
}

/** The only Settings menu: one grouped list on the left. Agency pages appear only when agency mode is in use. */
export function SettingsNav() {
  const path = useRouterState({ select: s => s.location.pathname });
  const tab = useRouterState({ select: s => (s.location.search as Record<string, unknown>)['tab'] as string | undefined });
  const current = settingsLabel(path, tab);
  const { data: agency } = useQuery({ queryKey: ['agency-data'], queryFn: () => listAgencyData(), staleTime: 300000 });
  const { data: platformAdmin } = useQuery({ queryKey: ['platform-admin-access'], queryFn: async () => { const { data, error } = await supabase.rpc('is_platform_admin'); if (error) throw error; return data; } });
  // "Agency clients" is always listed so an agency can get started; client projects appear once an agency exists.
  const groups = [...GROUPS, { label: 'Agency', items: agency?.agencies.length ? AGENCY : AGENCY.slice(0, 1) }];
  const link = (i: Item) => {
    const props = { 'aria-current': current === i.label ? 'page' as const : undefined, className: 'settings-link' };
    const body = <><i.icon className="size-[18px] shrink-0" />{i.label}</>;
    switch (i.key) {
      case 'channels': return <Link to="/settings" search={{ tab: 'accounts' }} {...props}>{body}</Link>;
      case 'workspace': return <Link to="/settings" search={{ tab: 'workspace' }} {...props}>{body}</Link>;
      case 'templates': return <Link to="/settings" search={{ tab: 'templates' }} {...props}>{body}</Link>;
      case 'billing': return <Link to="/settings" search={{ tab: 'billing' }} {...props}>{body}</Link>;
      case 'profile': return <Link to="/settings" search={{ tab: 'profile' }} {...props}>{body}</Link>;
      case 'team': return <Link to="/team" {...props}>{body}</Link>;
      case 'website-chat': return <Link to="/website-chat" {...props}>{body}</Link>;
      case 'automations': return <Link to="/automations" {...props}>{body}</Link>;
      case 'integrations': return <Link to="/integrations" {...props}>{body}</Link>;
      case 'notifications': return <Link to="/notifications" {...props}>{body}</Link>;
      case 'agency': return <Link to="/agency" {...props}>{body}</Link>;
      default: return <Link to="/projects" {...props}>{body}</Link>;
    }
  };
  return (
    <nav aria-label="Settings pages" className="settings-nav">
      <h1 className="mb-5 hidden text-[1.75rem] font-semibold leading-tight lg:block">Settings</h1>
      {groups.map(g => <div key={g.label} className="settings-group"><p className="settings-group-label">{g.label}</p>{g.items.map(i => <span key={i.key} className="contents">{link(i)}</span>)}</div>)}
      {platformAdmin && <div className="settings-group"><p className="settings-group-label">Platform</p><Link to="/platform-admin" aria-current={current === 'Platform administration' ? 'page' : undefined} className="settings-link"><ShieldCheck className="size-[18px] shrink-0" />Platform administration</Link></div>}
    </nav>
  );
}
