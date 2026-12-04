/**
 * The whole menu: seven screens plus Settings. Every other page belongs to one of them and
 * appears as a tab under it, so a menu label always matches the page it opens.
 */
export const SECTIONS = [
  { key: 'home', label: 'Home', to: '/dashboard', extra: ['/recommendations'], tabs: [] },
  { key: 'inbox', label: 'Inbox', to: '/inbox', extra: [], tabs: [] },
  { key: 'campaigns', label: 'Campaigns', to: '/campaigns', extra: ['/campaign-details'], tabs: [
    { to: '/campaigns', label: 'LinkedIn' },
    { to: '/sequences', label: 'Email' },
    { to: '/email', label: 'Email newsletter' },
    { to: '/whatsapp', label: 'WhatsApp' },
    { to: '/ai-outreach', label: 'Write with AI' },
    { to: '/campaign-review', label: 'Approvals' },
    { to: '/automations', label: 'Automations' },
  ] },
  { key: 'prospects', label: 'Prospects', to: '/contacts', extra: [], tabs: [
    { to: '/contacts', label: 'People' },
    { to: '/companies', label: 'Companies' },
    { to: '/lists', label: 'Lists' },
    { to: '/segments', label: 'Smart lists' },
    { to: '/imports', label: 'Imports' },
    { to: '/lead-finder', label: 'Find leads' },
  ] },
  { key: 'pipeline', label: 'Pipeline', to: '/deals', extra: [], tabs: [
    { to: '/deals', label: 'Deals' },
    { to: '/lead-pipeline', label: 'Prospect stages' },
  ] },
  { key: 'tasks', label: 'Tasks', to: '/tasks', extra: [], tabs: [] },
  { key: 'reports', label: 'Reports', to: '/analytics', extra: [], tabs: [
    { to: '/analytics', label: 'Overview' },
    { to: '/report-builder', label: 'Custom' },
    { to: '/agency-reports', label: 'Clients' },
  ] },
  { key: 'settings', label: 'Settings', to: '/settings', extra: ['/connections', '/custom-fields', '/platform-admin', '/agency-integrations'], tabs: [
    { to: '/settings', label: 'General' },
    { to: '/linkedin', label: 'LinkedIn accounts' },
    { to: '/email-accounts', label: 'Mailboxes' },
    { to: '/integrations', label: 'Integrations' },
    { to: '/notifications', label: 'Notifications' },
    { to: '/cost-controls', label: 'Billing & usage' },
    { to: '/team', label: 'Team' },
    { to: '/agency', label: 'Agency clients' },
    { to: '/projects', label: 'Client projects' },
  ] },
] as const;

export type Section = (typeof SECTIONS)[number];

const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

/** The menu item a page belongs to. */
export function sectionFor(path: string): Section | undefined {
  return SECTIONS.find(s => under(path, s.to) || s.extra.some(p => under(path, p)) || s.tabs.some(t => under(path, t.to)));
}

export const isUnder = under;
