import { useMemo, useRef, useState, type ReactNode } from "react";
import { Download, MoreHorizontal, Pencil, Plus, Search, Trash2, Upload, Users } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ENTITIES, labelOf, type FieldDef, type TableName } from "@/lib/crm-config";
import { Checkbox } from "@/components/ui/checkbox";
import { money, refLabel, useBulkInsert, useBulkRemove, useRemove, useRows, useSave, type Row } from "@/lib/crm-data";
import { download, parseCsv, toCsv } from "@/lib/csv";
import { EntityForm } from "./EntityForm";
import { PageHeader } from "./PageHeader";
import { useProspectCounts } from "@/lib/prospect-counts";
import { ProspectFilters, emptyProspectFilters, filterProspect } from './ProspectFilters';
import { LIFECYCLE } from '@/lib/crm-config';
import { usePagination } from '@/hooks/usePagination';
import { ListPagination } from './ListPagination';
import { SavedConfigurations } from './SavedConfigurations';

function useRefMap(field: FieldDef["ref"]) {
  const { data = [] } = useRows(field ?? "contacts");
  return useMemo(() => new Map(data.map((r) => [r.id, refLabel(r)])), [data]);
}

function Cell({ f, row, maps }: { f: FieldDef; row: Row; maps: Record<string, Map<string, string>> }) {
  const v = row[f.key];
  if (v == null || v === "") return <span className="text-muted-foreground">—</span>;
  switch (f.type) {
    case "select": return <Badge variant={['active', 'customer', 'won', 'connected', 'done'].includes(String(v)) ? 'success' : ['lost', 'not_interested', 'failed'].includes(String(v)) ? 'coral' : ['invited', 'pending', 'paused'].includes(String(v)) ? 'warning' : 'secondary'}>{labelOf(f.options ?? [], v)}</Badge>;
    case "bool": return <Badge variant={v ? "default" : "outline"}>{v ? "Yes" : "No"}</Badge>;
    case "ref": return <>{(f.ref ? maps[f.ref]?.get(v) : undefined) ?? "—"}</>;
    case "date":
    case "datetime": { const d = new Date(v); return Number.isNaN(d.getTime()) ? <span className="text-muted-foreground">—</span> : <>{format(d, f.type === "date" ? "d MMM yyyy" : "d MMM yyyy, HH:mm")}</>; }
    case "tags": return <>{(v as string[]).join(", ")}</>;
    case "number": return <>{f.key === "amount" ? money(v) : v}</>;
    case "textarea": return <span className="line-clamp-1 max-w-xs">{v}</span>;
    default: return <span className="line-clamp-1 max-w-xs">{String(v)}</span>;
  }
}

export function EntityPage({ table, description, rowActions, onRowClick, importable, extraFields, filter, headerExtra, onCreate, embedded, compact }: {
  table: TableName; description?: string; rowActions?: (r: Row) => ReactNode; onRowClick?: (r: Row) => void;
  importable?: boolean; extraFields?: FieldDef[]; filter?: (r: Row) => boolean; headerExtra?: ReactNode;
  onCreate?: (() => void) | undefined;
  /** Inside another page's header and tabs: show the actions only, no second title. */
  embedded?: boolean;
  /** Short settings lists: no saved views or record count. */
  compact?: boolean;
}) {
  const cfg = ENTITIES[table];
  // Companies and Lists are tabs of Prospects: same title and tab counts as People and Imports.
  const inProspects = table === 'contacts' || table === 'companies' || table === 'contact_lists';
  const { data: tabCounts } = useProspectCounts();
  const nameKey = cfg.fields[0]?.key ?? 'name';
  const { data = [], isLoading } = useRows(table);
  const save = useSave(table, cfg.logAs, nameKey);
  const remove = useRemove(table);
  const bulk = useBulkInsert(table);
  const [q, setQ] = useState("");
  const [view, setView] = useState('table');
  const [prospectFilters, setProspectFilters] = useState(emptyProspectFilters);
  const { data: contactLists = [] } = useRows('contact_lists');
  const [editing, setEditing] = useState<Row | null>(null);
  const [open, setOpen] = useState(false);
  const [toDelete, setToDelete] = useState<Row | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const bulkRemove = useBulkRemove(table);
  const fileRef = useRef<HTMLInputElement>(null);

  const maps = {
    contacts: useRefMap("contacts"), companies: useRefMap("companies"),
    deals: useRefMap("deals"), contact_lists: useRefMap("contact_lists"),
  };
  const cols = cfg.fields.filter((f) => f.list);
  const rows = data
    .filter((r) => (filter ? filter(r) : true))
    .filter((r) => !q || cfg.searchKeys.some((k) => String(r[k] ?? "").toLowerCase().includes(q.toLowerCase())) || table === 'contacts' && String(maps.companies.get(r.company_id) ?? '').toLowerCase().includes(q.toLowerCase()))
    .filter(r => table !== 'contacts' || filterProspect(r, prospectFilters, contactLists));

  const pagination = usePagination(rows, JSON.stringify([q, prospectFilters, table, view]));
  const visibleIds = pagination.pageRows.map((r) => r.id as string);
  const selIds = rows.map(r => r.id as string).filter(id => selected.has(id));
  const allSel = visibleIds.length > 0 && visibleIds.every(id => selected.has(id));
  const pageSelected = visibleIds.some(id => selected.has(id));
  const toggleAll = () => setSelected(current => { const next = new Set(current); visibleIds.forEach(id => allSel ? next.delete(id) : next.add(id)); return next; });
  const toggleOne = (id: string) => setSelected((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const onImport = async (file: File) => {
    const parsed = parseCsv(await file.text());
    const keys = new Set(cfg.fields.map((f) => f.key));
    const alias: Record<string, string> = { firstname: "first_name", lastname: "last_name", companyname: "name", company_name: "name", dealname: "name" };
    const rowsIn = parsed.map((r) => {
      const o: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(r)) {
        const key = alias[k.replace(/_/g, "")] ?? alias[k] ?? k;
        if (keys.has(key) && v !== "") {
          const f = cfg.fields.find((x) => x.key === key);
          if (!f) continue;
          o[key] = f.type === "number" ? Number(v) : f.type === "tags" ? v.split(";").map((s) => s.trim()) : f.type === "bool" ? /^(1|true|yes)$/i.test(v) : f.type === "ref" ? undefined : v;
        }
      }
      if (table === "contacts") o["source"] = o["source"] ?? "import";
      return o;
    }).filter((o) => o[nameKey]);
    if (!rowsIn.length) return;
    bulk.mutate(rowsIn);
  };

  return (
    <div className="space-y-6">
      {embedded ? <div className="flex flex-wrap items-center justify-end gap-2">
        {headerExtra}
        {importable && <input ref={fileRef} type="file" accept=".csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onImport(f); e.target.value = ""; }} />}
        <DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" size="icon" className="size-10" aria-label="More actions"><MoreHorizontal /></Button></DropdownMenuTrigger><DropdownMenuContent align="end">
          {importable && <DropdownMenuItem disabled={bulk.isPending} onSelect={() => fileRef.current?.click()}><Upload />Import CSV</DropdownMenuItem>}
          <DropdownMenuItem onSelect={() => download(`${table}.csv`, toCsv(rows, cfg.fields.map((f) => f.key)))}><Download />Export</DropdownMenuItem>
        </DropdownMenuContent></DropdownMenu>
        <Button className="h-10" onClick={() => { if (onCreate) { onCreate(); return; } setEditing(null); setOpen(true); }}><Plus className="size-4" />{onCreate ? "Create campaign" : `New ${cfg.singular}`}</Button>
      </div> : <PageHeader title={inProspects ? 'Prospects' : cfg.title} subtitle={inProspects ? description : undefined} description={description} counts={inProspects ? tabCounts : undefined}>
        {headerExtra}
        {importable && <input ref={fileRef} type="file" accept=".csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onImport(f); e.target.value = ""; }} />}
        <DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" size="icon" className="size-10" aria-label="More actions"><MoreHorizontal /></Button></DropdownMenuTrigger><DropdownMenuContent align="end">
          {importable && <DropdownMenuItem disabled={bulk.isPending} onSelect={() => fileRef.current?.click()}><Upload />Import CSV</DropdownMenuItem>}
          <DropdownMenuItem onSelect={() => download(`${table}.csv`, toCsv(rows, cfg.fields.map((f) => f.key)))}><Download />Export</DropdownMenuItem>
        </DropdownMenuContent></DropdownMenu>
        <Button className="h-10" onClick={() => { if (onCreate) { onCreate(); return; } setEditing(null); setOpen(true); }}><Plus className="size-4" />{onCreate ? "Create campaign" : `New ${cfg.singular}`}</Button>
      </PageHeader>}

      <div className="flex flex-wrap items-center justify-between gap-3"><div className="relative w-full max-w-sm">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input className="pl-9" placeholder={`Search ${cfg.title.toLowerCase()}…`} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>{!compact && <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground"><span className="size-1.5 rounded-full bg-success" />{rows.length} records</span>}</div>

      {table === 'contacts' && <ProspectFilters value={prospectFilters} onChange={setProspectFilters} rows={data} lists={contactLists} />}
      {!compact && <SavedConfigurations kind="view" entity={table} config={{q,view,filters:prospectFilters}} onApply={value=>{if(!value||typeof value!=='object'||Array.isArray(value))return;setQ(typeof value['q']==='string'?value['q']:'');setView('table');const f=value['filters'];if(f&&typeof f==='object'&&!Array.isArray(f))setProspectFilters(Object.fromEntries(Object.entries(emptyProspectFilters).map(([key,defaultValue])=>[key,typeof f[key]==='string'?f[key]:defaultValue])) as typeof emptyProspectFilters);setSelected(new Set());}} />}

      {selIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-2.5">
          <span className="text-sm font-medium">{selIds.length} selected</span>
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear</Button>
          <Button size="sm" variant="destructive" className="ml-auto" disabled={bulkRemove.isPending} onClick={() => setBulkOpen(true)}><Trash2 className="size-4" />Delete selected</Button>
        </div>
      )}

      {table === 'contacts' && view === 'board' ? <div className="flex gap-4 overflow-x-auto pb-4">{LIFECYCLE.map(stage => <section key={stage.value} className="w-64 shrink-0"><h2 className="mb-3 flex justify-between text-xs font-semibold">{stage.label}<span className="text-muted-foreground">{rows.filter(r => r.lifecycle_stage === stage.value).length}</span></h2><div className="space-y-3">{rows.filter(r => r.lifecycle_stage === stage.value).map(r => <article key={r.id} className="space-y-3 rounded-lg border bg-card p-4"><div className="flex items-center gap-2"><Checkbox checked={selected.has(r.id)} onCheckedChange={() => toggleOne(r.id)} aria-label="Select row" /><Button variant="link" className="h-auto min-w-0 whitespace-normal p-0 text-left text-foreground" onClick={() => onRowClick?.(r)}>{r.first_name} {r.last_name}</Button></div><p className="text-xs text-muted-foreground">{r.job_title || 'No job title'}</p><p className="text-xs text-muted-foreground">{maps.companies.get(r.company_id) ?? ''}</p><div className="flex items-center justify-between"><Badge variant="secondary">Score {r.lead_score}</Badge><Button size="icon" variant="ghost" aria-label="Edit" onClick={() => { setEditing(r); setOpen(true); }}><Pencil /></Button><Button size="icon" variant="ghost" aria-label="Delete" onClick={() => setToDelete(r)}><Trash2 className="text-destructive" /></Button></div></article>)}{!rows.some(r => r.lifecycle_stage === stage.value) && <div className="border border-dashed p-8 text-center text-xs text-muted-foreground">No prospects</div>}</div></section>)}</div> : <div className="surface overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10"><Checkbox checked={allSel ? true : pageSelected ? "indeterminate" : false} onCheckedChange={toggleAll} aria-label="Select current page" /></TableHead>
              {cols.map((c) => <TableHead key={c.key}>{c.label}</TableHead>)}
              <TableHead className="sticky right-0 w-0 border-l bg-card text-right shadow-[-8px_0_8px_-8px_var(--border)]">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && <TableRow><TableCell colSpan={cols.length + 2} className="py-10 text-center text-muted-foreground">Loading…</TableCell></TableRow>}
            {!isLoading && rows.length === 0 && (
              <TableRow><TableCell colSpan={cols.length + 2} className="py-16 text-center text-muted-foreground"><Users className="mx-auto mb-4 size-9 opacity-40" /><p className="font-medium text-foreground">{data.length ? 'No matching records' : `No ${table === 'contacts' ? 'prospects' : cfg.title.toLowerCase()} yet`}</p>{!data.length && <p className="mx-auto mt-1 max-w-sm text-sm">{description ?? `Each ${cfg.singular} you add appears here.`}</p>}{!data.length && !onCreate && <Button className="mt-4" onClick={() => { setEditing(null); setOpen(true); }}><Plus className="size-4" />New {cfg.singular}</Button>}</TableCell></TableRow>
            )}
            {pagination.pageRows.map((r) => (
              <TableRow key={r.id} className={onRowClick ? "cursor-pointer" : ""} onClick={() => onRowClick?.(r)}>
                <TableCell onClick={(e) => e.stopPropagation()}><Checkbox checked={selected.has(r.id)} onCheckedChange={() => toggleOne(r.id)} aria-label="Select row" /></TableCell>
                {cols.map((c) => <TableCell key={c.key}><Cell f={c} row={r} maps={maps} /></TableCell>)}
                <TableCell className="sticky right-0 border-l bg-card text-right shadow-[-8px_0_8px_-8px_var(--border)]" onClick={(e) => e.stopPropagation()}>
                  <div className="flex justify-end gap-1">
                    {rowActions?.(r)}
                    <DropdownMenu><DropdownMenuTrigger asChild><Button size="icon" variant="ghost" aria-label="Row actions"><MoreHorizontal className="size-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuItem onSelect={() => { setEditing(r); setOpen(true); }}><Pencil />Edit</DropdownMenuItem><DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setToDelete(r)}><Trash2 />Delete</DropdownMenuItem></DropdownMenuContent></DropdownMenu>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>}

      {(table !== 'contacts' || view !== 'board') && <ListPagination {...pagination} />}
      <EntityForm
        open={open} onOpenChange={setOpen} fields={cfg.fields} initial={editing} extraFields={extraFields} listPicker={table === "contacts"}
        title={editing ? `Edit ${cfg.singular}` : `New ${cfg.singular}`} saving={save.isPending}
        onSubmit={(v) => save.mutate(v, { onSuccess: () => setOpen(false) })}
      />

      <AlertDialog open={bulkOpen} onOpenChange={setBulkOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {selIds.length} {selIds.length === 1 ? cfg.singular : cfg.title.toLowerCase()}?</AlertDialogTitle>
            <AlertDialogDescription>This can't be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => bulkRemove.mutate(selIds, { onSuccess: () => setSelected(new Set()) })}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this {cfg.singular}?</AlertDialogTitle>
            <AlertDialogDescription>This can't be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => toDelete && remove.mutate(toDelete.id)}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
