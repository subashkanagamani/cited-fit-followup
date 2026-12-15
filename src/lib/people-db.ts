// Internal people database: field list, column auto-mapping (Apollo / Sheets exports), row normalising and CSV parsing.
// Shared by the browser (upload preview) and the server (Sheet sync).

export const PEOPLE_FIELDS = [
  'first_name', 'last_name', 'full_name', 'title', 'seniority', 'department', 'email', 'email_status', 'phone', 'linkedin_url',
  'company_name', 'company_domain', 'company_linkedin', 'industry', 'employees', 'city', 'state', 'country', 'keywords',
] as const;
export type PeopleField = typeof PEOPLE_FIELDS[number];
export type Mapping = Partial<Record<PeopleField, string>>; // field -> column header
/** Columns kept as custom attributes: column header -> attribute name (Brevo-style). */
export type CustomMap = Record<string, string>;
export type SheetTab = { gid: string; name: string };
/**
 * Saved with a source. Sheet sources can read several tabs: `_tabs` lists them, `_allTabs` re-reads the tab list on
 * every sync so new tabs are picked up, and `_tab` / `_rows` track progress through the tabs during a sync.
 */
export type StoredMapping = Mapping & { _headers?: string[]; _custom?: CustomMap; _tabs?: SheetTab[]; _allTabs?: boolean; _tab?: number; _rows?: number; _fails?: number };

/** Merges the header rows of several tabs/sheets: every column name once, in first-seen order. */
export function unionHeaders(lists: string[][]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const l of lists) for (const h of l) { const t = h.trim(); if (t && !seen.has(t)) { seen.add(t); out.push(t); } }
  return out;
}

/** Re-orders a row from its own tab's columns into the merged column order. */
export function alignRow(headers: string[], row: string[], target: string[]): string[] {
  const at = new Map(headers.map((h, i) => [h.trim(), i]));
  return target.map(h => { const i = at.get(h); return i === undefined ? '' : (row[i] ?? ''); });
}

/** Safe key for a custom attribute name, used in storage, search and prospect custom fields. */
export const customKey = (label: string) => label.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'attribute';

/** By default every column that isn't a standard field is kept as a custom attribute named after the column. */
export function defaultCustom(headers: string[], mapping: Mapping): CustomMap {
  const used = new Set(Object.values(mapping));
  return Object.fromEntries(headers.filter(h => h.trim() && !used.has(h)).map(h => [h, h.trim()]));
}

export const FIELD_LABEL: Record<PeopleField, string> = {
  first_name: 'First name', last_name: 'Last name', full_name: 'Full name', title: 'Job title', seniority: 'Seniority', department: 'Department',
  email: 'Email', email_status: 'Email status', phone: 'Phone', linkedin_url: 'LinkedIn URL', company_name: 'Company', company_domain: 'Company website',
  company_linkedin: 'Company LinkedIn', industry: 'Industry', employees: '# Employees', city: 'City', state: 'State', country: 'Country', keywords: 'Keywords',
};

// Header names seen in Apollo, Lusha, Sales Navigator and typical sheet exports, most specific first.
const ALIASES: Record<PeopleField, string[]> = {
  first_name: ['first name', 'firstname', 'first', 'given name'],
  last_name: ['last name', 'lastname', 'last', 'surname', 'family name'],
  full_name: ['full name', 'name', 'person name', 'contact name', 'lead name'],
  title: ['title', 'job title', 'designation', 'position', 'role', 'headline'],
  seniority: ['seniority', 'seniority level', 'level'],
  department: ['departments', 'department', 'function', 'sub departments'],
  email: ['email', 'work email', 'email address', 'business email', 'e-mail', 'mail', 'personal email'],
  email_status: ['email status', 'email verification', 'verification status', 'email confidence'],
  phone: ['mobile phone', 'mobile', 'phone', 'phone number', 'work direct phone', 'direct phone', 'contact number', 'corporate phone', 'other phone', 'home phone'],
  linkedin_url: ['person linkedin url', 'linkedin url', 'linkedin', 'linkedin profile', 'profile url', 'linkedin profile url'],
  company_name: ['company', 'company name', 'organization', 'organisation', 'account name', 'company name for emails', 'employer'],
  company_domain: ['website', 'company website', 'domain', 'company domain', 'website url'],
  company_linkedin: ['company linkedin url', 'company linkedin', 'organization linkedin url'],
  industry: ['industry', 'industries', 'sector'],
  employees: ['# employees', 'employees', 'employee count', 'company size', 'number of employees', 'headcount', 'size'],
  city: ['city', 'person city', 'location city', 'contact city'],
  state: ['state', 'person state', 'region', 'province'],
  country: ['country', 'person country', 'location country', 'contact country'],
  keywords: ['keywords', 'technologies', 'tags', 'skills', 'summary'],
};

const norm = (s: string) => s.toLowerCase().replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Guesses which column feeds each field from the header row. */
export function guessMapping(headers: string[]): Mapping {
  const out: Mapping = {};
  const used = new Set<string>();
  const byNorm = new Map(headers.map(h => [norm(h), h]));
  for (const field of PEOPLE_FIELDS) {
    for (const alias of ALIASES[field]) {
      const h = byNorm.get(alias);
      if (h && !used.has(h)) { out[field] = h; used.add(h); break; }
    }
  }
  return out;
}

export type PersonRecord = { [K in Exclude<PeopleField, 'employees'>]?: string | undefined } & { employees?: number | null | undefined; dedupe_key: string; extra: Record<string, string> };

const clean = (v: unknown) => { const s = String(v ?? '').trim(); return s && !/^(n\/a|na|null|none|-|—)$/i.test(s) ? s.slice(0, 500) : undefined; };
export const normLinkedin = (u?: string) => { if (!u) return undefined; const m = /linkedin\.com\/(in|pub|company)\/([^/?#\s]+)/i.exec(u); return m ? `https://www.linkedin.com/${m[1]!.toLowerCase()}/${decodeURIComponent(m[2]!).toLowerCase()}` : u; };
const domainOf = (u?: string) => u?.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[/?#]/)[0] || undefined;
function employeesOf(v?: string): number | null {
  if (!v) return null;
  const nums = v.replace(/,/g, '').match(/\d+/g)?.map(Number) ?? [];
  if (!nums.length) return null;
  return /\+$/.test(v.trim()) || nums.length === 1 ? nums[0]! : Math.round((nums[0]! + nums[1]!) / 2);
}

/** Turns one sheet row into a person, or null when there is nothing to identify them by. */
export function toPerson(headers: string[], row: string[], mapping: StoredMapping): PersonRecord | null {
  const val = (f: PeopleField) => { const h = mapping[f]; if (!h) return undefined; const i = headers.indexOf(h); return i < 0 ? undefined : clean(row[i]); };
  const p: PersonRecord = { dedupe_key: '', extra: {} };
  for (const f of PEOPLE_FIELDS) if (f !== 'employees') { const v = val(f); if (v) (p as Record<string, unknown>)[f] = v; }
  p.employees = employeesOf(val('employees'));
  if (!p.full_name && (p.first_name || p.last_name)) p.full_name = [p.first_name, p.last_name].filter(Boolean).join(' ');
  if (p.full_name && !p.first_name) { const [first, ...rest] = p.full_name.split(/\s+/); p.first_name = first; if (rest.length && !p.last_name) p.last_name = rest.join(' '); }
  if (p.email) p.email = p.email.toLowerCase().replace(/^mailto:/, '');
  if (p.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.email)) delete p.email;
  p.linkedin_url = normLinkedin(p.linkedin_url);
  p.company_linkedin = normLinkedin(p.company_linkedin);
  p.company_domain = domainOf(p.company_domain) ?? (p.email && !/@(gmail|yahoo|hotmail|outlook|icloud|rediffmail)\./.test(p.email) ? p.email.split('@')[1] : undefined);
  const custom = (mapping as StoredMapping)._custom;
  if (custom) {
    for (const [h, label] of Object.entries(custom)) { const i = headers.indexOf(h); const v = i < 0 ? undefined : clean(row[i]); if (v) p.extra[customKey(label)] = v; }
  } else {
    // Sources saved before custom attributes keep every unmapped column under its header.
    const mapped = new Set(Object.values(mapping));
    headers.forEach((h, i) => { if (h && !mapped.has(h)) { const v = clean(row[i]); if (v) p.extra[customKey(h)] = v; } });
  }
  const key = p.linkedin_url ? `li:${p.linkedin_url}` : p.email ? `em:${p.email}` : p.full_name && (p.company_name || p.company_domain) ? `nc:${p.full_name.toLowerCase()}|${(p.company_domain ?? p.company_name ?? '').toLowerCase()}` : '';
  if (!key) return null;
  p.dedupe_key = key.slice(0, 400);
  return p;
}

/** RFC 4180 CSV parser (quoted fields, embedded commas, quotes and newlines). */
export function parseCsv(text: string, keepBlank = false): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(field); rows.push(row); row = []; field = ''; }
    else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  if (!keepBlank) return rows.filter(r => r.some(v => v.trim()));
  // Keep blank rows inside the range (so row counting stays exact) but drop trailing ones.
  let end = rows.length;
  while (end > 0 && !rows[end - 1]!.some(v => v.trim())) end--;
  return rows.slice(0, end);
}

/** Reads the spreadsheet id and tab (gid) from any Google Sheets link. */
export function parseSheetLink(url: string): { sheetId: string; gid: string } | null {
  const m = /\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/.exec(url);
  if (!m) return null;
  const gid = /[#&?]gid=(\d+)/.exec(url)?.[1] ?? '0';
  return { sheetId: m[1]!, gid };
}

type Opt<T> = T | undefined;
export type CustomOp = 'contains' | 'not_contains' | 'has' | 'empty';
export type Presence = 'has' | 'missing';
/** Find people filters. "_not" lists exclude anyone matching any of their values. */
export type PeopleFilters = {
  q?: Opt<string>; names?: Opt<string[]>;
  titles?: Opt<string[]>; titles_not?: Opt<string[]>; seniority?: Opt<string[]>; seniority_not?: Opt<string[]>;
  departments?: Opt<string[]>; departments_not?: Opt<string[]>; locations?: Opt<string[]>; locations_not?: Opt<string[]>;
  companies?: Opt<string[]>; companies_not?: Opt<string[]>; industries?: Opt<string[]>; industries_not?: Opt<string[]>;
  keywords?: Opt<string[]>; keywords_not?: Opt<string[]>; email_status?: Opt<string[]>;
  employees_min?: number | null | undefined; employees_max?: number | null | undefined;
  email?: Opt<Presence>; phone?: Opt<Presence>; linkedin?: Opt<Presence>;
  custom?: Opt<{ key: string; op: CustomOp; value: string }[]>; sources?: Opt<string[]>; updated_days?: number | null | undefined;
  not_connected_to?: Opt<string[]>; connected_to?: Opt<string[]>; not_prospect?: Opt<boolean>;
};
