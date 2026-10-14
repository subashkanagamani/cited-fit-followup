import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Building2, ExternalLink, Loader2, Plus, Sparkles, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/crm/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useRows } from "@/lib/crm-data";
import { addFoundCompanies, addFoundLeads, runLeadFinder } from "@/lib/lead-finder.functions";
import { useWorkspace } from '@/lib/workspace';
import { usePagination } from "@/hooks/usePagination";
import { ListPagination } from "@/components/crm/ListPagination";
import { SalesNavSearch } from "@/components/crm/SalesNavSearch";

export const Route = createFileRoute("/_authenticated/lead-finder")({
  head: () => ({ meta: [{ title: "Lead finder — RevoLogic" }, { name: "description", content: "Describe your ideal customer and let AI find matching companies and decision makers on LinkedIn." }, { property: "og:title", content: "Lead finder — RevoLogic" }, { property: "og:description", content: "AI-powered company and lead discovery from your ideal customer profile." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: LeadFinderPage,
});

const FIELDS = [
  ["name", "Search name", "e.g. SaaS founders in India", false],
  ["offering", "What does your company offer?", "Describe your product or service, the problem it solves and who benefits most", true],
  ["industries", "Target industries", "e.g. SaaS, fintech, e-commerce", false],
  ["company_size", "Company size", "e.g. 11-200 employees", false],
  ["locations", "Locations", "e.g. Bengaluru, Chennai, Dubai", false],
  ["titles", "Decision-maker job titles", "e.g. Founder, Head of Sales, VP Marketing", false],
  ["keywords", "Extra keywords", "e.g. B2B, Series A, hiring SDRs", false],
  ["exclusions", "Exclude", "e.g. agencies, students, competitors", false],
] as const;

type Search = { id: string; name: string; status: string; last_error: string | null; plan: unknown; created_at: string } & Record<string, unknown>;

function IcpForm({ initial, onSaved }: { initial?: Search; onSaved: (id: string) => void }) {
  const [busy, setBusy] = useState(false);
  const { data: workspace } = useWorkspace();
  return (
    <form key={initial?.id ?? workspace?.updated_at ?? "new"} className="grid gap-4 md:grid-cols-2" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true);
      const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
      const row = { name: f["name"] || "Untitled search", offering: f["offering"] ?? "", industries: f["industries"] ?? "", company_size: f["company_size"] ?? "", locations: f["locations"] ?? "", titles: f["titles"] ?? "", keywords: [f["keywords"], workspace?.ideal_customer].filter(Boolean).join('\n'), exclusions: f["exclusions"] ?? "" };
      const q = initial ? supabase.from("lead_finder_searches").update(row).eq("id", initial.id).select("id").single() : supabase.from("lead_finder_searches").insert(row).select("id").single();
      const { data, error } = await q; setBusy(false);
      if (error) return void toast.error(error.message);
      toast.success("Profile saved"); onSaved(data.id);
    }}>
      {FIELDS.map(([k, label, ph, long]) => (
        <label key={k} className={long ? "text-sm font-medium md:col-span-2" : "text-sm font-medium"}>{label}
          {long ? <Textarea name={k} required rows={4} placeholder={ph} defaultValue={(initial?.[k] as string) ?? workspace?.offer ?? ""} className="mt-1.5" />
            : <Input name={k} placeholder={ph} defaultValue={(initial?.[k] as string) ?? ""} className="mt-1.5" />}
        </label>
      ))}
      <div className="md:col-span-2"><Button disabled={busy}>{busy && <Loader2 className="size-4 animate-spin" />}Save profile</Button></div>
    </form>
  );
}

function Results({ search }: { search: Search }) {
  const qc = useQueryClient();
  const run = useServerFn(runLeadFinder); const addLeads = useServerFn(addFoundLeads); const addCos = useServerFn(addFoundCompanies);
  const { data: lists = [] } = useRows("contact_lists");
  const [kind, setKind] = useState<"person" | "company">("person");
  const [minScore, setMinScore] = useState(50);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [listId, setListId] = useState("none");
  const [running, setRunning] = useState(false);
  const { data: results = [] } = useQuery({ queryKey: ["lead_finder_results", search.id], queryFn: async () => (await supabase.from("lead_finder_results").select("*").eq("search_id", search.id).order("fit_score", { ascending: false })).data ?? [] });
  const shown = results.filter((r) => r.kind === kind && r.fit_score >= minScore);
  const pagination = usePagination(shown, JSON.stringify([kind, minScore, search.id]));
  const plan = search.plan as { summary?: string; ideal_company?: string; company_queries?: string[]; people_queries?: { keywords: string; title: string }[] } | null;

  const find = async () => {
    setRunning(true);
    try { const r = await run({ data: { id: search.id, perQuery: 15 } }); toast.success(`Found ${r.companies} companies and ${r.people} people`); }
    catch (e) { toast.error((e as Error).message); }
    setRunning(false); qc.invalidateQueries();
  };
  const add = async () => {
    try {
      const ids = [...sel];
      if (kind === "person") { const r = await addLeads({ data: { ids, listId: listId === "none" ? null : listId } }); toast.success(`${r.added} added to contacts${r.existing ? `, ${r.existing} already there` : ""}`); }
      else { const r = await addCos({ data: { ids } }); toast.success(`${r.added} companies added`); }
      setSel(new Set()); qc.invalidateQueries();
    } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={find} disabled={running}>{running ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}{running ? "Finding leads… (up to a minute)" : results.length ? "Find more" : "Find companies & leads"}</Button>
        {search.last_error && <p className="text-sm text-destructive">{search.last_error}</p>}
      </div>
      {plan?.summary && (
        <Card><CardContent className="space-y-2 p-4 text-sm">
          <p className="font-medium">AI search strategy</p><p className="text-muted-foreground">{plan.summary}</p>
          {plan.ideal_company && <p><span className="font-medium">Ideal company:</span> {plan.ideal_company}</p>}
          <div className="flex flex-wrap gap-1.5">{plan.company_queries?.map((q) => <Badge key={q} variant="outline"><Building2 className="mr-1 size-3" />{q}</Badge>)}{plan.people_queries?.map((q) => <Badge key={q.keywords + q.title} variant="secondary">{q.title ? `${q.title} · ` : ""}{q.keywords}</Badge>)}</div>
        </CardContent></Card>
      )}
      {results.length > 0 && <>
        <div className="flex flex-wrap items-center gap-3">
          <Tabs value={kind} onValueChange={(v) => { setKind(v as "person"); setSel(new Set()); }}><TabsList>
            <TabsTrigger value="person">People ({results.filter((r) => r.kind === "person").length})</TabsTrigger>
            <TabsTrigger value="company">Companies ({results.filter((r) => r.kind === "company").length})</TabsTrigger>
          </TabsList></Tabs>
          <Select value={String(minScore)} onValueChange={(v) => setMinScore(Number(v))}><SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>{[0, 30, 50, 70, 85].map((n) => <SelectItem key={n} value={String(n)}>{n === 0 ? "All matches" : `Fit ${n}+`}</SelectItem>)}</SelectContent></Select>
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={shown.length > 0 && shown.every((r) => sel.has(r.id))} onCheckedChange={(c) => setSel(c ? new Set(shown.filter((r) => !r.added_contact_id).map((r) => r.id)) : new Set())} />Select all</label>
          {sel.size > 0 && <div className="ml-auto flex flex-wrap items-center gap-2">
            {kind === "person" && <Select value={listId} onValueChange={setListId}><SelectTrigger className="w-48"><SelectValue placeholder="Add to list" /></SelectTrigger>
              <SelectContent><SelectItem value="none">No list</SelectItem>{lists.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent></Select>}
            <Button onClick={add}><UserPlus className="size-4" />Add {sel.size} to {kind === "person" ? "contacts" : "companies"}</Button>
          </div>}
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          {pagination.pageRows.map((r) => (
            <Card key={r.id}><CardContent className="flex gap-3 p-4">
              <Checkbox className="mt-1" checked={sel.has(r.id)} disabled={!!r.added_contact_id} onCheckedChange={(c) => setSel((s) => { const n = new Set(s); if (c) n.add(r.id); else n.delete(r.id); return n; })} aria-label={`Select ${r.name}`} />
              {r.picture ? <img src={r.picture} alt="" className="size-10 rounded-full object-cover" /> : <div className="grid size-10 place-items-center rounded-full bg-muted text-sm font-semibold">{r.name[0]}</div>}
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-start gap-2"><p className="flex-1 truncate font-medium">{r.name}</p>
                  <Badge variant={r.fit_score >= 70 ? "default" : r.fit_score >= 40 ? "secondary" : "outline"}>Fit {r.fit_score}</Badge></div>
                {r.headline && <p className="line-clamp-2 text-sm text-muted-foreground">{r.headline}</p>}
                <p className="text-xs text-muted-foreground">{[r.industry, r.location].filter(Boolean).join(" · ")}</p>
                {r.reason && <p className="text-xs">{r.reason}</p>}
                <div className="flex items-center gap-2 pt-1">
                  {r.linkedin_url && <a href={r.linkedin_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-primary"><ExternalLink className="size-3" />LinkedIn</a>}
                  {r.added_contact_id && <Badge variant="outline">In CRM</Badge>}
                </div>
              </div>
            </CardContent></Card>
          ))}
        </div>
        <ListPagination {...pagination} />
        {shown.length === 0 && <p className="text-sm text-muted-foreground">No matches at this fit level. Lower the filter.</p>}
      </>}
    </div>
  );
}

function LeadFinderPage() {
  const qc = useQueryClient();
  const [active, setActive] = useState<string | "new" | null>(null);
  const [editing, setEditing] = useState(false);
  const { data: searches = [] } = useQuery({ queryKey: ["lead_finder_searches"], queryFn: async () => ((await supabase.from("lead_finder_searches").select("*").order("created_at", { ascending: false })).data ?? []) as Search[] });
  const current = searches.find((s) => s.id === active) ?? (active === null ? searches[0] : undefined);
  const isNew = active === "new" || searches.length === 0;
  const [mode, setMode] = useState<"sn" | "ai">("sn");
  return (
    <div className="space-y-6">
      <PageHeader title="Lead finder" description="Search leads with every Sales Navigator filter, or describe your ideal customer and let AI find buyers." />
      <Tabs value={mode} onValueChange={(v) => setMode(v as "sn")}><TabsList><TabsTrigger value="sn">Sales Navigator search</TabsTrigger><TabsTrigger value="ai">AI ideal-customer finder</TabsTrigger></TabsList></Tabs>
      {mode === "sn" ? <SalesNavSearch /> :
      <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
        <div className="space-y-2">
          <Button variant="outline" className="w-full" onClick={() => { setActive("new"); setEditing(true); }}><Plus className="size-4" />New ideal customer</Button>
          {searches.map((s) => (
            <Button variant="ghost" key={s.id} onClick={() => { setActive(s.id); setEditing(false); }} className={`h-auto w-full flex-col items-start gap-2 whitespace-normal rounded-md border p-3 text-left text-sm transition-colors ${current?.id === s.id && !isNew ? "border-primary/30 bg-accent" : "border-transparent hover:bg-muted"}`}>
              <p className="truncate font-medium">{s.name}</p>
              <p className="text-xs text-muted-foreground">{s.status === "done" ? "Results ready" : s.status === "running" ? "Searching…" : s.status === "failed" ? "Needs attention" : "Draft"}</p>
            </Button>
          ))}
        </div>
        <div className="space-y-6">
          {isNew ? (
            <section className="min-w-0 border-l border-border pl-0 lg:pl-6"><h3 className="mb-6 flex items-center gap-3 font-semibold"><span className="grid size-9 place-items-center rounded-md bg-success-soft text-success"><Sparkles className="size-5" /></span>Ideal customer profile</h3><IcpForm onSaved={(id) => { qc.invalidateQueries({ queryKey: ["lead_finder_searches"] }); setActive(id); setEditing(false); }} /></section>
          ) : current && <>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="flex-1 text-xl font-semibold">{current.name}</h2>
              <Button variant="outline" size="sm" onClick={() => setEditing((e) => !e)}>{editing ? "Close profile" : "Edit profile"}</Button>
              <Button variant="ghost" size="icon" aria-label="Delete search" onClick={async () => { if (!confirm("Delete this search and its results? Contacts already added stay in the CRM.")) return; const { error } = await supabase.from("lead_finder_searches").delete().eq("id", current.id); if (error) return void toast.error(error.message); setActive(null); qc.invalidateQueries(); }}><Trash2 className="size-4 text-destructive" /></Button>
            </div>
            {editing && <Card><CardContent className="p-5"><IcpForm initial={current} onSaved={() => { qc.invalidateQueries({ queryKey: ["lead_finder_searches"] }); setEditing(false); }} /></CardContent></Card>}
            <Results key={current.id} search={current} />
          </>}
        </div>
      </div>}
    </div>
  );
}
