import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

// Native LinkedIn / Sales Navigator people search, run on the caller's own connected account.
async function ownAccount(userId: string, accountId: string) {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { data } = await supabaseAdmin.from('unipile_accounts').select('id, name, unipile_account_id, status').eq('id', accountId).eq('user_id', userId).maybeSingle();
  if (!data) throw new Error('Choose one of your own connected LinkedIn accounts.');
  return data;
}
async function client() {
  const u = await import('./unipile.server');
  const up = await u.loadUnipile();
  if (!up) throw new Error("LinkedIn search isn't enabled yet.");
  return { up, u };
}
async function hasSalesNav(up: { call: (p: string) => Promise<Record<string, unknown>> }, providerId: string) {
  try {
    const a = await up.call(`/accounts/${encodeURIComponent(providerId)}`);
    const f = ((a['connection_params'] as Record<string, Record<string, unknown>> | undefined)?.['im']?.['premiumFeatures'] ?? []) as string[];
    return f.includes('sales_navigator');
  } catch { return false; }
}

export const listSearchAccounts = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data } = await supabaseAdmin.from('unipile_accounts').select('id, name, unipile_account_id, status').eq('user_id', context.userId);
    if (!data?.length) return [];
    const { up } = await client();
    return Promise.all(data.map(async (a) => ({ id: a.id, name: a.name ?? 'LinkedIn account', ok: a.status === 'ok', salesNav: await hasSalesNav(up, a.unipile_account_id) })));
  });

export const lookupSearchParam = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ accountId: z.string().uuid(), type: z.string().regex(/^[A-Z_]+$/), keywords: z.string().max(100), salesNav: z.boolean() }).parse(v))
  .handler(async ({ data, context }) => {
    const acct = await ownAccount(context.userId, data.accountId);
    const { up } = await client();
    const qs = new URLSearchParams({ account_id: acct.unipile_account_id, type: data.type, limit: '15', service: data.salesNav ? 'SALES_NAVIGATOR' : 'CLASSIC' });
    if (data.keywords.trim()) qs.set('keywords', data.keywords.trim());
    const r = await up.call(`/linkedin/search/parameters?${qs}`);
    return ((r['items'] as Record<string, unknown>[] | undefined) ?? []).map((i) => ({ id: String(i['id']), title: String(i['title'] ?? i['name'] ?? i['id']) }));
  });

export type SearchPerson = { provider_id: string | null; public_id: string | null; name: string; first_name: string | null; last_name: string | null; headline: string | null; location: string | null; company: string | null; title: string | null; picture: string | null; linkedin_url: string | null; distance: string | null; premium: boolean };

export const runPeopleSearch = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    accountId: z.string().uuid(),
    url: z.string().url().max(4000).optional(),
    body: z.record(z.string(), z.unknown()).optional(),
    cursor: z.string().max(4000).optional(),
    limit: z.number().int().min(10).max(100).default(25),
    filterConfig: z.record(z.string(), z.unknown()).optional(),
  }).parse(v))
  .handler(async ({ data, context }) => {
    const acct = await ownAccount(context.userId, data.accountId);
    const { up } = await client();
    const salesNav = await hasSalesNav(up, acct.unipile_account_id);
    let payload: Record<string, unknown>;
    if (data.cursor) payload = { cursor: data.cursor };
    else if (data.url) {
      if (!/^https:\/\/(www\.)?linkedin\.com\//.test(data.url)) throw new Error('Paste a LinkedIn search link.');
      if (/\/sales\//.test(data.url) && !salesNav) throw new Error('This account has no Sales Navigator. Choose an account that has it to open Sales Navigator links.');
      payload = { url: data.url };
    } else {
      payload = { ...(data.body ?? {}), api: salesNav ? 'sales_navigator' : 'classic', category: 'people' };
    }
    // Regular LinkedIn returns only ~10 people per page, so keep following the cursor until the requested amount is loaded.
    const url = `/linkedin/search?account_id=${encodeURIComponent(acct.unipile_account_id)}&limit=${data.limit}`;
    const r = await up.call(url, { method: 'POST', body: JSON.stringify(payload) });
    const raw: Record<string, unknown>[] = [...((r['items'] as Record<string, unknown>[] | undefined) ?? [])];
    for (let page = 0; page < 5 && raw.length < data.limit && typeof r['cursor'] === 'string' && r['cursor']; page++) {
      const next = await up.call(url, { method: 'POST', body: JSON.stringify({ cursor: r['cursor'] }) });
      const got = (next['items'] as Record<string, unknown>[] | undefined) ?? [];
      raw.push(...got);
      r['cursor'] = next['cursor'] ?? null;
      if (next['paging']) r['paging'] = { ...(next['paging'] as object), total_count: ((r['paging'] ?? {}) as Record<string, unknown>)['total_count'] ?? (next['paging'] as Record<string, unknown>)['total_count'] };
      if (!got.length) break;
    }
    const s = (x: unknown) => (typeof x === 'string' && x ? x : null);
    const items: SearchPerson[] = raw.filter((i) => i['type'] === 'PEOPLE' || !i['type']).map((i) => {
      const pos = ((i['current_positions'] as Record<string, unknown>[] | undefined) ?? [])[0] ?? {};
      const pub = s(i['public_identifier']);
      return {
        provider_id: s(i['id']), public_id: pub, name: s(i['name']) ?? ([i['first_name'], i['last_name']].filter(Boolean).join(' ') || 'LinkedIn member'),
        first_name: s(i['first_name']), last_name: s(i['last_name']), headline: s(i['headline']), location: s(i['location']),
        company: s(pos['company']), title: s(pos['role']), picture: s(i['profile_picture_url']),
        linkedin_url: s(i['public_profile_url']) ?? (pub ? `https://www.linkedin.com/in/${pub}` : s(i['profile_url'])),
        distance: s(i['network_distance']), premium: i['premium'] === true,
      };
    });
    const paging = (r['paging'] ?? {}) as Record<string, unknown>;
    const total = typeof paging['total_count'] === 'number' ? paging['total_count'] : null;
    let historySaved = true;
    if (!data.cursor) {
      const { error: historyError } = await context.supabase.from('people_search_history').insert({ account_id: data.accountId, label: data.url ? 'LinkedIn search link' : String(data.body?.['keywords'] ?? 'People search').slice(0, 100), config: (data.filterConfig ?? { url: data.url ?? '', body: data.body ?? {} }) as NonNullable<import("@/integrations/supabase/types").Json>, result_count: total });
      historySaved = !historyError;
    }
    return { items, total, cursor: s(r['cursor']), salesNav, historySaved };
  });

const personSchema = z.object({ provider_id: z.string().nullable(), public_id: z.string().nullable(), name: z.string().max(200), first_name: z.string().nullable(), last_name: z.string().nullable(), headline: z.string().nullable(), location: z.string().nullable(), company: z.string().nullable(), title: z.string().nullable(), picture: z.string().nullable(), linkedin_url: z.string().nullable() }).passthrough();

export const addSearchPeople = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ people: z.array(personSchema).min(1).max(500), listId: z.string().uuid().nullable() }).parse(v))
  .handler(async ({ data, context }) => {
    const sb = context.supabase;
    let added = 0, existing = 0; const ids: string[] = [];
    for (const p of data.people) {
      let id: string | undefined;
      if (p.provider_id) id = (await sb.from('contacts').select('id').eq('linkedin_provider_id', p.provider_id).limit(1).maybeSingle()).data?.id;
      if (!id && p.public_id) id = (await sb.from('contacts').select('id').eq('linkedin_public_id', p.public_id).limit(1).maybeSingle()).data?.id;
      if (!id && p.linkedin_url) id = (await sb.from('contacts').select('id').eq('linkedin_url', p.linkedin_url).limit(1).maybeSingle()).data?.id;
      if (id) { existing++; ids.push(id); continue; }
      const [first, ...rest] = p.name.split(' ');
      const { data: c, error } = await sb.from('contacts').insert({ first_name: p.first_name || first || p.name, last_name: p.last_name || rest.join(' ') || null, headline: p.headline, job_title: p.title ?? p.headline, city: p.location, linkedin_url: p.linkedin_url, linkedin_public_id: p.public_id, linkedin_provider_id: p.provider_id, profile_picture: p.picture, source: 'linkedin', owner_id: context.userId, custom_fields: p.company ? { company_name: p.company } : {}, tags: ['lead-finder'] }).select('id').single();
      if (error) throw new Error(error.message);
      ids.push(c.id); added++;
    }
    if (data.listId && ids.length) {
      const { data: list } = await sb.from('contact_lists').select('contact_ids').eq('id', data.listId).single();
      await sb.from('contact_lists').update({ contact_ids: Array.from(new Set([...(list?.contact_ids ?? []), ...ids])) }).eq('id', data.listId);
    }
    return { added, existing };
  });
