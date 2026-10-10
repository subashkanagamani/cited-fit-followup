import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ChevronDown } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import type { FieldDef } from "@/lib/crm-config";
import { refLabel, useRows, type Row } from "@/lib/crm-data";

const NONE = "__none__";

function RefSelect({ field, value, onChange }: { field: FieldDef; value: string | null; onChange: (v: string | null) => void }) {
  const { data = [] } = useRows(field.ref!);
  return (
    <Select value={value ?? NONE} onValueChange={(v) => onChange(v === NONE ? null : v)}>
      <SelectTrigger><SelectValue placeholder="None" /></SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>None</SelectItem>
        {data.map((r) => <SelectItem key={r.id} value={r.id}>{refLabel(r)}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

const toLocalInput = (v?: string | null) => {
  if (!v) return "";
  const d = new Date(v);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export function FieldInput({ field, value, onChange }: { field: FieldDef; value: unknown; onChange: (v: unknown) => void }) {
  switch (field.type) {
    case "textarea":
      return <Textarea rows={4} value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value)} />;
    case "number":
      return <Input type="number" value={(value as number) ?? ""} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} />;
    case "bool":
      return <div className="pt-1"><Switch checked={!!value} onCheckedChange={onChange} /></div>;
    case "date":
      return <Input type="date" value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value || null)} />;
    case "datetime":
      return <Input type="datetime-local" value={toLocalInput(value as string)} onChange={(e) => onChange(e.target.value ? new Date(e.target.value).toISOString() : null)} />;
    case "select":
      return (
        <Select value={(value as string) ?? ""} onValueChange={onChange}>
          <SelectTrigger><SelectValue placeholder="Choose" /></SelectTrigger>
          <SelectContent>{field.options!.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
        </Select>
      );
    case "ref":
      return <RefSelect field={field} value={(value as string) ?? null} onChange={onChange} />;
    case "tags":
      return <Input placeholder="comma, separated" value={((value as string[]) ?? []).join(", ")} onChange={(e) => onChange(e.target.value.split(",").map((s) => s.trim()).filter(Boolean))} />;
    default:
      return <Input type={field.type === "email" ? "email" : field.type === "url" ? "url" : "text"} value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value)} />;
  }
}

function ListPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const { data: lists = [] } = useRows("contact_lists");
  const [open, setOpen] = useState(false);
  const chosen = lists.filter((l: Row) => value.includes(l.id));
  const toggle = (id: string) =>
    onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <div className="space-y-1.5 sm:col-span-2">
      <Label>Add to lists</Label>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          data-testid="list-picker"
          className={cn(
            "flex h-9 w-full items-center justify-between whitespace-nowrap rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm ring-offset-background cursor-pointer data-[placeholder]:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50 [&>span]:line-clamp-1",
          )}
        >
          <span className={chosen.length ? "" : "text-muted-foreground"}>
            {lists.length === 0
              ? "No lists yet — create one on the Lists page"
              : chosen.length === 0
                ? "Choose lists"
                : chosen.length === 1
                  ? chosen[0].name
                  : `${chosen.length} lists selected`}
          </span>
          <ChevronDown className="h-4 w-4 opacity-50" />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] p-0">
          <ScrollArea className="max-h-56">
            <div className="p-1">
              {lists.map((l: Row) => (
                <label
                  key={l.id}
                  className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent"
                >
                  <Checkbox checked={value.includes(l.id)} onCheckedChange={() => toggle(l.id)} />
                  <span className="truncate">{l.name}</span>
                </label>
              ))}
              {chosen.length > 0 && (
                <button
                  type="button"
                  className="mt-1 w-full rounded-sm px-2 py-1.5 text-left text-xs text-muted-foreground hover:bg-accent"
                  onClick={() => onChange([])}
                >
                  Clear selection
                </button>
              )}
            </div>
          </ScrollArea>
        </PopoverContent>
      </Popover>
    </div>
  );
}

export function EntityForm({ open, onOpenChange, title, fields, initial, onSubmit, saving, extraFields, listPicker }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; fields: FieldDef[];
  initial?: Row | null | undefined; onSubmit: (v: Row) => void; saving?: boolean | undefined; extraFields?: FieldDef[] | undefined;
  listPicker?: boolean | undefined;
}) {
  const [values, setValues] = useState<Row>({} as Row);
  const { data: allLists = [] } = useRows("contact_lists");
  useEffect(() => {
    if (!open) return;
    const base: Row = { ...(initial ?? {}) } as Row;
    for (const f of fields) if (base[f.key] === undefined && f.default !== undefined) base[f.key] = f.default;
    if (listPicker) base._list_ids = initial?.id ? allLists.filter((l: Row) => (l.contact_ids ?? []).includes(initial.id)).map((l: Row) => l.id) : [];
    setValues(base);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initial, fields]);

  const set = (k: string, v: unknown) => setValues((s: Row) => ({ ...s, [k]: v }));
  const setCustom = (k: string, v: unknown) => setValues((s: Row) => ({ ...s, custom_fields: { ...(s.custom_fields ?? {}), [k]: v } }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const clean: Row = { ...values };
            for (const f of fields) if (clean[f.key] === "") clean[f.key] = null;
            onSubmit(clean);
          }}
        >
          {fields.filter((f) => !f.readOnly).map((f) => (
            <div key={f.key} className={f.type === "textarea" ? "space-y-1.5 sm:col-span-2" : "space-y-1.5"}>
              <Label>{f.label}{f.required && " *"}</Label>
              <FieldInput field={f} value={values[f.key]} onChange={(v) => set(f.key, v)} />
              {f.help && <p className="text-xs text-muted-foreground">{f.help}</p>}
            </div>
          ))}
          {extraFields?.map((f) => (
            <div key={f.key} className="space-y-1.5">
              <Label>{f.label}</Label>
              <FieldInput field={f} value={values.custom_fields?.[f.key]} onChange={(v) => setCustom(f.key, v)} />
            </div>
          ))}
          {listPicker && <ListPicker value={values._list_ids ?? []} onChange={(v) => set("_list_ids", v)} />}
          <DialogFooter className="sticky -bottom-5 -mx-5 border-t bg-card px-5 py-4 sm:col-span-2 sm:-bottom-6 sm:-mx-6 sm:px-6">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={saving || fields.some((f) => f.required && !values[f.key])}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
