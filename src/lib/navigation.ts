/**
 * The whole menu: seven screens plus Settings. Every other page belongs to one of them, so a menu
 * label always matches the page it opens. `tabs` are the tabs shown under a page title; `extra`
 * lists pages that belong to the section without being a tab (older addresses included).
 */
export const SECTIONS = [
  { key: 'home', label: 'Home', to: '/home', extra: ['/dashboard', '/recommendations'], tabs: [] },
  { key: 'inbox', label: 'Inbox', to: '/inbox', extra: ['/chats'], tabs: [] },
  { key: 'campaigns', label: 'Campaigns', to: '/campaigns', extra: ['/campaign-details', '/sequences', '/email', '/whatsapp/broadcast', '/ai-outreach', '/campaign-review'], tabs: [] },
  { key: 'prospects', label: 'Prospects', to: '/prospects', extra: ['/contacts', '/segments', '/lead-finder', '/find-people'], tabs: [
    { to: '/prospects', label: 'People' },
    { to: '/companies', label: 'Companies' },
    { to: '/lists', label: 'Lists' },
    { to: '/imports', label: 'Imports' },
  ] },
  { key: 'pipeline', label: 'Pipeline', to: '/pipeline', extra: ['/deals', '/lead-pipeline'], tabs: [] },
  { key: 'tasks', label: 'Tasks', to: '/tasks', extra: [], tabs: [] },
  { key: 'reports', label: 'Reports', to: '/reports', extra: ['/analytics', '/report-builder', '/agency-reports'], tabs: [] },
  { key: 'settings', label: 'Settings', to: '/settings', extra: ['/linkedin', '/whatsapp', '/website-chat', '/email-accounts', '/connections', '/team', '/custom-fields', '/automations', '/integrations', '/cost-controls', '/agency', '/projects', '/platform-admin', '/agency-integrations'], tabs: [] },
] as const;

export type Section = (typeof SECTIONS)[number];

const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

/** The menu item a page belongs to. */
export function sectionFor(path: string): Section | undefined {
  return SECTIONS.find(s => under(path, s.to) || s.extra.some(p => under(path, p)) || s.tabs.some(t => under(path, t.to)));
}

export const isUnder = under;
