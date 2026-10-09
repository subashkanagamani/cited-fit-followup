import { useMemo, useRef, useState, type ReactNode } from "react";
import { Download, Pencil, Plus, Search, Trash2, Upload } from "lucide-react";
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
import { money, refLabel, useBulkInsert, useRemove, useRows, useSave, type Row } from "@/lib/crm-data";
import { download, parseCsv, toCsv } from "@/lib/csv";
import { EntityForm } from "./EntityForm";
import { PageHeader } from "./PageHeader";

function useRefMap(field: FieldDef["ref"]) {
  const { data = [] } = useRows(field ?? "contacts");
  return useMemo(() => new Map(data.map((r) => [r.id, refLabel(r)])), [data]);
}

function Cell({ f, row, maps }: { f: FieldDef; row: Row; maps: Record<string, Map<string, string>> }) {
  const v = row[f.key];
  if (v == null || v === "") return <span className="text-muted-foreground">—</span>;
  switch (f.type) {
    case "select": return <Badge variant="secondary">{labelOf(f.options!, v)}</Badge>;
    case "bool": return <Badge variant={v ? "default" : "outline"}>{v ? "Yes" : "No"}</Badge>;
    case "ref": return <>{maps[f.ref!]?.get(v) ?? "—"}</>;
    case "date": return <>{format(new Date(v), "d MMM yyyy")}</>;
    case "datetime": return <>{format(new Date(v), "d MMM yyyy, HH:mm")}</>;
    case "tags": return <>{(v as string[]).join(", ")}</>;
    case "number": return <>{f.key === "amount" ? money(v) : v}</>;
    case "textarea": return <span className="line-clamp-1 max-w-xs">{v}</span>;
    default: return <span className="line-clamp-1 max-w-xs">{String(v)}</span>;
  }
}

export function EntityPage({ table, description, rowActions, onRowClick, importable, extraFields, filter, headerExtra }: {
  table: TableName; description?: string; rowActions?: (r: Row) => ReactNode; onRowClick?: (r: Row) => void;
  importable?: boolean; extraFields?: FieldDef[]; filter?: (r: Row) => boolean; headerExtra?: ReactNode;
}) {
  const cfg = ENTITIES[table];
  const nameKey = cfg.fields[0]!.key;
  const { data = [], isLoading } = useRows(table);
  const save = useSave(table, cfg.logAs, nameKey);
  const remove = useRemove(table);
  const bulk = useBulkInsert(table);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Row | null>(null);
  const [open, setOpen] = useState(false);
  const [toDelete, setToDelete] = useState<Row | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const maps = {
    contacts: useRefMap("contacts"), companies: useRefMap("companies"),
    deals: useRefMap("deals"), contact_lists: useRefMap("contact_lists"),
  };
  const cols = cfg.fields.filter((f) => f.list);
  const rows = data
    .filter((r) => (filter ? filter(r) : true))
    .filter((r) => !q || cfg.searchKeys.some((k) => String(r[k] ?? "").toLowerCase().includes(q.toLowerCase())));

  const onImport = async (file: File) => {
    const parsed = parseCsv(await file.text());
    const keys = new Set(cfg.fields.map((f) => f.key));
    const alias: Record<string, string> = { firstname: "first_name", lastname: "last_name", companyname: "name", company_name: "name", dealname: "name" };
    const rowsIn = parsed.map((r) => {
      const o: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(r)) {
        const key = alias[k.replace(/_/g, "")] ?? alias[k] ?? k;
        if (keys.has(key) && v !== "") {
          const f = cfg.fields.find((x) => x.key === key)!;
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
      <PageHeader title={cfg.title} description={description}>
        {headerExtra}
        {importable && (
          <>
            <input ref={fileRef} type="file" accept=".csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onImport(f); e.target.value = ""; }} />
            <Button variant="outline" onClick={() => fileRef.current?.click()} disabled={bulk.isPending}><Upload className="size-4" />Import CSV</Button>
          </>
        )}
        <Button variant="outline" onClick={() => download(`${table}.csv`, toCsv(rows, cfg.fields.map((f) => f.key)))}><Download className="size-4" />Export</Button>
        <Button onClick={() => { setEditing(null); setOpen(true); }}><Plus className="size-4" />New {cfg.singular}</Button>
      </PageHeader>

      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input className="pl-9" placeholder={`Search ${cfg.title.toLowerCase()}…`} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <div className="overflow-x-auto rounded-xl border bg-card shadow-soft">
        <Table>
          <TableHeader>
            <TableRow>
              {cols.map((c) => <TableHead key={c.key}>{c.label}</TableHead>)}
              <TableHead className="w-0 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && <TableRow><TableCell colSpan={cols.length + 1} className="py-10 text-center text-muted-foreground">Loading…</TableCell></TableRow>}
            {!isLoading && rows.length === 0 && (
              <TableRow><TableCell colSpan={cols.length + 1} className="py-12 text-center text-muted-foreground">No {cfg.title.toLowerCase()} yet. Create your first {cfg.singular}.</TableCell></TableRow>
            )}
            {rows.map((r) => (
              <TableRow key={r.id} className={onRowClick ? "cursor-pointer" : ""} onClick={() => onRowClick?.(r)}>
                {cols.map((c) => <TableCell key={c.key}><Cell f={c} row={r} maps={maps} /></TableCell>)}
                <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                  <div className="flex justify-end gap-1">
                    {rowActions?.(r)}
                    <Button size="icon" variant="ghost" aria-label="Edit" onClick={() => { setEditing(r); setOpen(true); }}><Pencil className="size-4" /></Button>
                    <Button size="icon" variant="ghost" aria-label="Delete" onClick={() => setToDelete(r)}><Trash2 className="size-4 text-destructive" /></Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <EntityForm
        open={open} onOpenChange={setOpen} fields={cfg.fields} initial={editing} extraFields={extraFields}
        title={editing ? `Edit ${cfg.singular}` : `New ${cfg.singular}`} saving={save.isPending}
        onSubmit={(v) => save.mutate(v, { onSuccess: () => setOpen(false) })}
      />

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
