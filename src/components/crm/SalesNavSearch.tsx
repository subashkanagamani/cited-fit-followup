import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ExternalLink, Link2, Loader2, Search, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useRows } from "@/lib/crm-data";
import { SearchHistory } from "./SearchHistory";
import { SavedConfigurations } from "@/components/crm/SavedConfigurations";
import type { Json } from "@/integrations/supabase/types";
import { addSearchPeople, listSearchAccounts, lookupSearchParam, runPeopleSearch, type SearchPerson } from "@/lib/sales-nav.functions";

type Tok = { id: string; title: string; exclude?: boolean };
type Range = { min?: number; max?: number };
const HEADCOUNT: [string, Range][] = [["Self-employed", { min: 1, max: 1 }], ["1-10", { min: 1, max: 10 }], ["11-50", { min: 11, max: 50 }], ["51-200", { min: 51, max: 200 }], ["201-500", { min: 201, max: 500 }], ["501-1,000", { min: 501, max: 1000 }], ["1,001-5,000", { min: 1001, max: 5000 }], ["5,001-10,000", { min: 5001, max: 10000 }], ["10,000+", { min: 10001 }]];
const YEARS: [string, Range][] = [["Less than 1 year", { min: 0, max: 1 }], ["1 to 2 years", { min: 1, max: 2 }], ["3 to 5 years", { min: 3, max: 5 }], ["6 to 10 years", { min: 6, max: 10 }], ["More than 10 years", { min: 10 }]];
const SENIORITY: [string, string][] = [["Owner / Partner", "owner/partner"], ["CXO", "cxo"], ["Vice President", "vice_president"], ["Director", "director"], ["Experienced Manager", "experienced_manager"], ["Entry Level Manager", "entry_level_manager"], ["Strategic", "strategic"], ["Senior", "senior"], ["Entry Level", "entry_level"], ["In Training", "in_training"]];
const COMPANY_TYPE: [string, string][] = [["Public company", "public_company"], ["Privately held", "privately_held"], ["Non profit", "non_profit"], ["Educational institution", "educational_institution"], ["Partnership", "partnership"], ["Self employed", "self_employed"], ["Self owned", "self_owned"], ["Government agency", "government_agency"]];
const DISTANCE: [string, number | string][] = [["1st", 1], ["2nd", 2], ["3rd+", 3], ["Group members", "GROUP"]];
const SPOTLIGHT: [string, string][] = [["Changed jobs in last 90 days", "changed_jobs"], ["Posted on LinkedIn in past 30 days", "posted_on_linkedin"], ["Mentioned in the news", "mentionned_in_news"], ["Following your company", "following_your_company"], ["Viewed your profile recently", "viewed_your_profile_recently"], ["Past colleague", "past_colleague"], ["Shared experiences", "shared_experiences"], ["Viewed profile (you interacted)", "viewed_profile_recently"], ["Messaged (you interacted)", "messaged_recently"], ["All my saved leads", "include_saved_leads"], ["All my saved accounts", "include_saved_accounts"]];
const LANGS: [string, string][] = [["English", "en"], ["Hindi", "hi"], ["Arabic", "ar"], ["French", "fr"], ["German", "de"], ["Spanish", "es"], ["Portuguese", "pt"], ["Chinese", "zh"], ["Japanese", "ja"], ["Italian", "it"], ["Dutch", "nl"], ["Russian", "ru"]];

function Section({ title, count, children }: { title: string; count?: number; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return <Collapsible open={open} onOpenChange={setOpen} className="border-b py-2.5">
    <CollapsibleTrigger className="flex w-full items-center justify-between text-left text-sm font-medium">{title}<span className="flex items-center gap-2">{!!count && <Badge variant="secondary">{count}</Badge>}<span className="text-muted-foreground">{open ? "−" : "+"}</span></span></CollapsibleTrigger>
    <CollapsibleContent className="space-y-2 pt-2.5">{children}</CollapsibleContent>
  </Collapsible>;
}

function Lookup({ accountId, salesNav, type, value, onChange, allowText, allowExclude = true, placeholder }: { accountId: string; salesNav: boolean; type: string; value: Tok[]; onChange: (v: Tok[]) => void; allowText?: boolean; allowExclude?: boolean; placeholder: string }) {
  const lookup = useServerFn(lookupSearchParam);
  const [q, setQ] = useState(""); const [debounced, setDebounced] = useState("");
  useEffect(() => { const t = setTimeout(() => setDebounced(q), 300); return () => clearTimeout(t); }, [q]);
  const { data = [], isFetching } = useQuery({ queryKey: ["sn-param", accountId, type, salesNav, debounced], enabled: !!accountId && debounced.length > 1, queryFn: () => lookup({ data: { accountId, type, keywords: debounced, salesNav } }), staleTime: 3_600_000 });
  const add = (t: Tok) => { if (!value.some((v) => v.id === t.id)) onChange([...value, t]); setQ(""); };
  return <div className="space-y-1.5">
    <div className="relative"><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} onKeyDown={(e) => { if (e.key === "Enter" && allowText && q.trim()) { e.preventDefault(); add({ id: q.trim(), title: q.trim() }); } }} />
      {isFetching && <Loader2 className="absolute right-2 top-2.5 size-4 animate-spin text-muted-foreground" />}</div>
    {q.length > 1 && data.length > 0 && <div className="max-h-48 overflow-auto rounded-md border bg-popover">{data.map((d) => <button type="button" key={d.id} onClick={() => add(d)} className="block w-full px-3 py-1.5 text-left text-sm hover:bg-muted">{d.title}</button>)}</div>}
    {allowText && q.trim() && <p className="text-xs text-muted-foreground">Press Enter to use “{q.trim()}” as typed.</p>}
    <div className="flex flex-wrap gap-1.5">{value.map((v) => <Badge key={v.id} variant={v.exclude ? "destructive" : "secondary"} className="gap-1">
      {allowExclude ? <button type="button" title="Click to switch include / exclude" onClick={() => onChange(value.map((x) => x.id === v.id ? { ...x, exclude: !x.exclude } : x))}>{v.exclude ? "Exclude: " : ""}{v.title}</button> : v.title}
      <button type="button" aria-label={`Remove ${v.title}`} onClick={() => onChange(value.filter((x) => x.id !== v.id))}><X className="size-3" /></button></Badge>)}</div>
    {allowExclude && value.length > 0 && <p className="text-xs text-muted-foreground">Click a chip to switch between include and exclude.</p>}
  </div>;
}

function Checks<T extends string | number>({ items, value, onChange }: { items: [string, T][]; value: T[]; onChange: (v: T[]) => void }) {
  return <div className="grid gap-1.5">{items.map(([l, v]) => <label key={String(v)} className="flex items-center gap-2 text-sm"><Checkbox checked={value.includes(v)} onCheckedChange={(c) => onChange(c ? [...value, v] : value.filter((x) => x !== v))} />{l}</label>)}</div>;
}

const incExc = (t: Tok[]) => { const inc = t.filter((x) => !x.exclude).map((x) => x.id), exc = t.filter((x) => x.exclude).map((x) => x.id); return inc.length || exc.length ? { ...(inc.length ? { include: inc } : {}), ...(exc.length ? { exclude: exc } : {}) } : undefined; };

export function SalesNavSearch() {
  const qc = useQueryClient();
  const listAcc = useServerFn(listSearchAccounts), search = useServerFn(runPeopleSearch), addPeople = useServerFn(addSearchPeople);
  const { data: accounts = [], isLoading: accLoading } = useQuery({ queryKey: ["sn-accounts"], queryFn: () => listAcc(), staleTime: 300_000 });
  const { data: lists = [] } = useRows("contact_lists");
  const [accountId, setAccountId] = useState("");
  useEffect(() => { if (!accountId && accounts.length) { const firstAccount = accounts.find((a) => a.salesNav) ?? accounts[0]; if (firstAccount) setAccountId(firstAccount.id); } }, [accounts, accountId]);
  const acct = accounts.find((a) => a.id === accountId); const sn = !!acct?.salesNav;

  const [url, setUrl] = useState("");
  const [kw, setKw] = useState(""); const [first, setFirst] = useState(""); const [last, setLast] = useState("");
  const [tok, setTok] = useState<Record<string, Tok[]>>({});
  const [ranges, setRanges] = useState<Record<string, string[]>>({});
  const [seniority, setSeniority] = useState<Tok[]>([]);
  const [ctype, setCtype] = useState<string[]>([]); const [dist, setDist] = useState<(number | string)[]>([]); const [langs, setLangs] = useState<string[]>([]); const [spot, setSpot] = useState<string[]>([]);
  const T = (k: string) => tok[k] ?? []; const setT = (k: string) => (v: Tok[]) => setTok((s) => ({ ...s, [k]: v }));
  const R = (k: string) => ranges[k] ?? []; const setR = (k: string) => (v: string[]) => setRanges((s) => ({ ...s, [k]: v }));

  const [rows, setRows] = useState<SearchPerson[]>([]); const [total, setTotal] = useState<number | null>(null); const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false); const [sel, setSel] = useState<Set<number>>(new Set()); const [listId, setListId] = useState("none");

  const body = useMemo(() => {
    const b: Record<string, unknown> = {};
    if (kw.trim()) b["keywords"] = kw.trim();
    const pick = (src: [string, Range][], k: string) => { const v = R(k).map((l) => src.find(([n]) => n === l)?.[1]).filter(Boolean); return v.length ? v : undefined; };
    if (sn) {
      if (first.trim()) b["first_name"] = first.trim(); if (last.trim()) b["last_name"] = last.trim();
      const map: Record<string, string> = { location: "location", industry: "industry", company: "company", past_company: "past_company", company_location: "company_location", function: "function", role: "role", past_role: "past_role", school: "school", account_lists: "account_lists", lead_lists: "lead_lists" };
      for (const [k, f] of Object.entries(map)) { const v = incExc(T(k)); if (v) b[f] = v; }
      for (const k of ["groups", "persona"]) if (T(k).length) b[k] = T(k).map((x) => x.id);
      const sv = incExc(seniority); if (sv) b["seniority"] = sv;
      const hc = pick(HEADCOUNT, "headcount"); if (hc) b["company_headcount"] = hc;
      for (const [k, f] of [["tenure", "tenure"], ["tenure_at_company", "tenure_at_company"], ["tenure_at_role", "tenure_at_role"]]) { const v = pick(YEARS, k!); if (v) b[f!] = v; }
      if (ctype.length) b["company_type"] = ctype; if (dist.length) b["network_distance"] = dist; if (langs.length) b["profile_language"] = langs;
      for (const s of spot) b[s] = true;
    } else {
      for (const k of ["location", "industry", "company", "past_company", "school"]) if (T(k).length) b[k] = T(k).filter((x) => !x.exclude).map((x) => x.id);
      const adv: Record<string, string> = {}; if (first.trim()) adv["first_name"] = first.trim(); if (last.trim()) adv["last_name"] = last.trim(); const title = T("role").filter((x) => !x.exclude).map((x) => x.title).join(" OR "); if (title) adv["title"] = title;
      if (Object.keys(adv).length) b["advanced_keywords"] = adv;
      const d = dist.filter((x) => typeof x === "number"); if (d.length) b["network_distance"] = d; if (langs.length) b["profile_language"] = langs;
    }
    return b;
  }, [sn, kw, first, last, tok, ranges, seniority, ctype, dist, langs, spot]);

  const filterConfig = { url, kw, first, last, tok, ranges, seniority, ctype, dist, langs, spot };
  const applySearch = (v: Json) => { const c = v as { url?: string; kw?: string; first?: string; last?: string; tok?: Record<string, Tok[]>; ranges?: Record<string, string[]>; seniority?: Tok[]; ctype?: string[]; dist?: (number | string)[]; langs?: string[]; spot?: string[] }; setUrl(c.url ?? ""); setKw(c.kw ?? ""); setFirst(c.first ?? ""); setLast(c.last ?? ""); setTok(c.tok ?? {}); setRanges(c.ranges ?? {}); setSeniority(c.seniority ?? []); setCtype(c.ctype ?? []); setDist(c.dist ?? []); setLangs(c.langs ?? []); setSpot(c.spot ?? []); toast.success("Saved search loaded — click Search"); };

  const run = async (more = false) => {
    if (!accountId) return;
    setBusy(true);
    try {
      const r = await search({ data: more && cursor ? { accountId, cursor, limit: 50 } : url.trim() ? { accountId, url: url.trim(), limit: 50, filterConfig } : { accountId, body, limit: 50, filterConfig } });
      if (!more) { qc.invalidateQueries({ queryKey: ['people-search-history'] }); if (!r.historySaved) toast.warning('Search succeeded, but history could not be saved.'); }
      setRows((p) => more ? [...p, ...r.items] : r.items); setTotal(r.total); setCursor(r.cursor); if (!more) setSel(new Set());
    } catch (e) { toast.error((e as Error).message); }
    setBusy(false);
  };
  const clear = () => { setKw(""); setFirst(""); setLast(""); setTok({}); setRanges({}); setSeniority([]); setCtype([]); setDist([]); setLangs([]); setSpot([]); setUrl(""); };
  const add = async () => {
    try { const r = await addPeople({ data: { people: [...sel].map((i) => rows[i]!), listId: listId === "none" ? null : listId } }); toast.success(`${r.added} added to contacts${r.existing ? `, ${r.existing} already there` : ""}`); setSel(new Set()); qc.invalidateQueries({ queryKey: ["contacts"] }); }
    catch (e) { toast.error((e as Error).message); }
  };

  if (accLoading) return <p className="text-sm text-muted-foreground"><Loader2 className="mr-2 inline size-4 animate-spin" />Loading your LinkedIn accounts…</p>;
  if (!accounts.length) return <Card><CardContent className="p-6 text-sm">Connect your LinkedIn account first (Campaigns → LinkedIn → Accounts). Searches run on your own account, exactly like Sales Navigator.</CardContent></Card>;
  const L = (k: string, type: string, ph: string, text = false, exc = true) => <Lookup accountId={accountId} salesNav={sn} type={type} value={T(k)} onChange={setT(k)} placeholder={ph} allowText={text} allowExclude={exc && sn} />;

  return <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
    <aside className="space-y-3">
      <SearchHistory onApply={applySearch} />
      <SavedConfigurations kind="view" entity="lead_finder_search" config={{ url, kw, first, last, tok, ranges, seniority, ctype, dist, langs, spot } as unknown as Json} onApply={applySearch} />
      <Select value={accountId} onValueChange={(v) => { setAccountId(v); setRows([]); setTotal(null); }}><SelectTrigger><SelectValue /></SelectTrigger>
        <SelectContent>{accounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name} · {a.salesNav ? "Sales Navigator" : "LinkedIn"}</SelectItem>)}</SelectContent></Select>
      {!sn && <p className="rounded-md bg-warning-soft p-2.5 text-xs">This account has no Sales Navigator, so only regular LinkedIn filters are shown, and you'll get fewer results. Pick an account with Sales Navigator to get every filter and the same results.</p>}
      <div className="rounded-md border p-3">
        <p className="mb-1.5 flex items-center gap-1.5 text-sm font-medium"><Link2 className="size-4" />Paste a search link</p>
        <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.linkedin.com/sales/search/people?…" />
        <p className="mt-1 text-xs text-muted-foreground">Gives exactly the same results as your Sales Navigator search. When a link is pasted, the filters below are ignored.</p>
      </div>
      <div className="rounded-md border px-3">
        <div className="py-2.5"><Input value={kw} onChange={(e) => setKw(e.target.value)} placeholder="Keywords (supports AND, OR, NOT, quotes)" /></div>
        <p className="pt-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Company</p>
        <Section title="Current company" count={T("company").length}>{L("company", "COMPANY", "Search companies, or type a name", true)}</Section>
        {sn && <Section title="Company headcount" count={R("headcount").length}><Checks items={HEADCOUNT.map(([l]) => [l, l] as [string, string])} value={R("headcount")} onChange={setR("headcount")} /></Section>}
        <Section title="Past company" count={T("past_company").length}>{L("past_company", "COMPANY", "Search companies", sn)}</Section>
        {sn && <Section title="Company type" count={ctype.length}><Checks items={COMPANY_TYPE} value={ctype} onChange={setCtype} /></Section>}
        {sn && <Section title="Company headquarters location" count={T("company_location").length}>{L("company_location", "REGION", "Search locations")}</Section>}
        {sn && <Section title="Account lists" count={T("account_lists").length}>{L("account_lists", "ACCOUNT_LISTS", "Search your account lists")}</Section>}
        <p className="pt-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Role</p>
        {sn && <Section title="Function" count={T("function").length}>{L("function", "DEPARTMENT", "e.g. Sales, Marketing")}</Section>}
        <Section title="Current job title" count={T("role").length}>{L("role", "JOB_TITLE", "e.g. Founder — or type and press Enter", true)}</Section>
        {sn && <Section title="Seniority level" count={seniority.length}><div className="flex flex-wrap gap-1.5">{SENIORITY.map(([l, v]) => { const cur = seniority.find((s) => s.id === v); return <Badge key={v} role="button" variant={cur ? (cur.exclude ? "destructive" : "default") : "outline"} className="cursor-pointer" onClick={() => setSeniority(!cur ? [...seniority, { id: v, title: l }] : cur.exclude ? seniority.filter((s) => s.id !== v) : seniority.map((s) => s.id === v ? { ...s, exclude: true } : s))}>{cur?.exclude ? "Exclude: " : ""}{l}</Badge>; })}</div><p className="text-xs text-muted-foreground">Click once to include, twice to exclude, three times to clear.</p></Section>}
        {sn && <Section title="Past job title" count={T("past_role").length}>{L("past_role", "JOB_TITLE", "Search job titles")}</Section>}
        {sn && <Section title="Years in current company" count={R("tenure_at_company").length}><Checks items={YEARS.map(([l]) => [l, l] as [string, string])} value={R("tenure_at_company")} onChange={setR("tenure_at_company")} /></Section>}
        {sn && <Section title="Years in current position" count={R("tenure_at_role").length}><Checks items={YEARS.map(([l]) => [l, l] as [string, string])} value={R("tenure_at_role")} onChange={setR("tenure_at_role")} /></Section>}
        {sn && <Section title="Persona" count={T("persona").length}>{L("persona", "PERSONA", "Search your personas", false, false)}</Section>}
        <p className="pt-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Personal</p>
        <Section title="Geography" count={T("location").length}>{L("location", sn ? "REGION" : "LOCATION", "e.g. India, Chennai")}</Section>
        <Section title="Industry" count={T("industry").length}>{L("industry", sn ? "SALES_INDUSTRY" : "INDUSTRY", "e.g. Software Development")}</Section>
        <Section title="First / last name" count={(first ? 1 : 0) + (last ? 1 : 0)}><Input value={first} onChange={(e) => setFirst(e.target.value)} placeholder="First name" /><Input value={last} onChange={(e) => setLast(e.target.value)} placeholder="Last name" /></Section>
        <Section title="Profile language" count={langs.length}><Checks items={LANGS} value={langs} onChange={setLangs} /></Section>
        {sn && <Section title="Years of experience" count={R("tenure").length}><Checks items={YEARS.map(([l]) => [l, l] as [string, string])} value={R("tenure")} onChange={setR("tenure")} /></Section>}
        <Section title="School" count={T("school").length}>{L("school", "SCHOOL", "Search schools")}</Section>
        {sn && <Section title="Groups" count={T("groups").length}>{L("groups", "GROUPS", "Search your groups", false, false)}</Section>}
        <Section title="Connection" count={dist.length}><Checks items={sn ? DISTANCE : DISTANCE.slice(0, 3)} value={dist} onChange={setDist} /></Section>
        {sn && <><p className="pt-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Spotlights & workflow</p>
          <Section title="Spotlights / recent activity" count={spot.length}><Checks items={SPOTLIGHT} value={spot} onChange={setSpot} /></Section>
          <Section title="Lead lists" count={T("lead_lists").length}>{L("lead_lists", "LEAD_LISTS", "Search your lead lists")}</Section></>}
        <div className="h-2" />
      </div>
      <div className="flex gap-2"><Button className="flex-1" onClick={() => run()} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}Search</Button><Button variant="outline" onClick={clear}>Clear</Button></div>
    </aside>

    <section className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm font-medium">{total !== null ? `${total.toLocaleString()} results` : rows.length ? `Showing ${rows.length}${cursor ? " · more available" : ""}` : "Set filters and click Search"}{rows.length > 0 && total !== null && <span className="text-muted-foreground"> · showing {rows.length}</span>}</p>
        {rows.length > 0 && <label className="flex items-center gap-2 text-sm"><Checkbox checked={sel.size === rows.length} onCheckedChange={(c) => setSel(c ? new Set(rows.map((_, i) => i)) : new Set())} />Select all loaded</label>}
        {sel.size > 0 && <div className="ml-auto flex flex-wrap items-center gap-2">
          <Select value={listId} onValueChange={setListId}><SelectTrigger className="w-48"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">No list</SelectItem>{lists.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent></Select>
          <Button onClick={add}><UserPlus className="size-4" />Add {sel.size} to contacts</Button></div>}
      </div>
      {total !== null && total > 2500 && <p className="text-xs text-muted-foreground">Sales Navigator itself only lets you browse the first 2,500 results. Narrow the filters to reach the rest.</p>}
      <div className="divide-y rounded-lg border bg-card">{rows.map((r, i) => <div key={`${r.provider_id}-${i}`} className="flex gap-3 p-3">
        <Checkbox className="mt-1" checked={sel.has(i)} onCheckedChange={(c) => setSel((s) => { const n = new Set(s); if (c) n.add(i); else n.delete(i); return n; })} aria-label={`Select ${r.name}`} />
        {r.picture ? <img src={r.picture} alt="" className="size-10 rounded-full object-cover" /> : <div className="grid size-10 shrink-0 place-items-center rounded-full bg-muted text-sm font-semibold">{r.name[0]}</div>}
        <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><p className="truncate font-medium">{r.name}</p>{r.distance && <Badge variant="outline">{r.distance.replace("DISTANCE_", "")}</Badge>}{r.premium && <Badge variant="secondary">Premium</Badge>}</div>
          <p className="line-clamp-1 text-sm text-muted-foreground">{r.title && r.company ? `${r.title} · ${r.company}` : r.headline}</p>
          <p className="text-xs text-muted-foreground">{r.location}</p></div>
        {r.linkedin_url && <a href={r.linkedin_url} target="_blank" rel="noreferrer" className="self-center text-primary" aria-label="Open on LinkedIn"><ExternalLink className="size-4" /></a>}
      </div>)}</div>
      {cursor && rows.length > 0 && <Button variant="outline" className="w-full" disabled={busy} onClick={() => run(true)}>{busy && <Loader2 className="size-4 animate-spin" />}Load next 25</Button>}
    </section>
  </div>;
}
