import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ClipboardPaste, Download, FileUp, Upload, UploadCloud } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { download } from "@/lib/csv";

const FIELDS: { key: string; label: string; aliases: string[] }[] = [
  { key: "first_name", label: "First name", aliases: ["firstname", "first", "givenname", "name"] },
  { key: "last_name", label: "Last name", aliases: ["lastname", "last", "surname", "familyname"] },
  { key: "email", label: "Email", aliases: ["email", "emailaddress", "mail", "workemail"] },
  { key: "mobile", label: "Mobile", aliases: ["mobile", "mobilephone", "cell", "whatsapp", "sms"] },
  { key: "phone", label: "Phone", aliases: ["phone", "phonenumber", "workphone", "telephone", "corporatephone"] },
  { key: "linkedin_url", label: "LinkedIn URL", aliases: ["linkedinurl", "linkedin", "personlinkedinurl", "linkedinprofile", "profileurl"] },
  { key: "job_title", label: "Job title", aliases: ["title", "jobtitle", "position", "role"] },
  { key: "headline", label: "Headline", aliases: ["headline"] },
  { key: "company", label: "Company", aliases: ["company", "companyname", "organization", "organisation", "account"] },
  { key: "city", label: "City", aliases: ["city", "town"] },
  { key: "state", label: "State", aliases: ["state", "region", "province"] },
  { key: "country", label: "Country", aliases: ["country"] },
  { key: "outreach_context", label: "Outreach context / notes", aliases: ["notes", "context", "description", "painpoint", "research", "outreachcontext"] },
  { key: "time_zone", label: "Time zone", aliases: ["timezone", "tz"] },
  { key: "tags", label: "Tags (separated by ;)", aliases: ["tags", "labels"] },
];
const NONE = "__none";
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const autoMap = (h: string) => FIELDS.find((f) => f.aliases.includes(norm(h)) || norm(f.key) === norm(h))?.key ?? NONE;

type Grid = { headers: string[]; rows: string[][]; source: string };

async function parseFile(file: File): Promise<Grid> {
  const XLSX = await import("xlsx");
  const wb = file.name.toLowerCase().endsWith(".xlsx") || file.name.toLowerCase().endsWith(".xls")
    ? XLSX.read(await file.arrayBuffer(), { type: "array" })
    : XLSX.read(await file.text(), { type: "string", FS: (await file.text()).split("\n")[0]?.includes("\t") ? "\t" : undefined } as any);
  const firstSheet = wb.SheetNames[0];
  const ws = firstSheet ? wb.Sheets[firstSheet] : undefined;
  if (!ws) throw new Error('The file has no worksheet');
  const all = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, raw: false, defval: "" }) as string[][];
  return toGrid(all, file.name);
}
function parsePaste(text: string): Grid {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const sep = lines[0]?.includes("\t") ? "\t" : lines[0]?.includes(";") && !lines[0].includes(",") ? ";" : ",";
  return toGrid(lines.map((l) => l.split(sep).map((c) => c.trim().replace(/^"|"$/g, ""))), "Pasted data");
}
function toGrid(all: string[][], source: string): Grid {
  const [headers = [], ...rows] = all.filter((r) => r.some((c) => String(c).trim()));
  return { headers: headers.map((h, i) => String(h).trim() || `Column ${i + 1}`), rows: rows.map((r) => headers.map((_, i) => String(r[i] ?? "").trim())), source };
}

export function ContactImportDialog({ onImported, label = 'Import contacts' }: { onImported?: (ids: string[]) => void; label?: string } = {}) {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"pick" | "file" | "paste">("pick");
  const [paste, setPaste] = useState("");
  const [grid, setGrid] = useState<Grid | null>(null);
  const [map, setMap] = useState<string[]>([]);
  const [listMode, setListMode] = useState<"none" | "existing" | "new">("none");
  const [listId, setListId] = useState("");
  const [newList, setNewList] = useState("");
  const [skipDupes, setSkipDupes] = useState(true);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const { data: lists = [] } = useQuery({ queryKey: ["contact_lists", "import-picker"], enabled: open, queryFn: async () => (await supabase.from("contact_lists").select("id, name, contact_ids").order("name")).data ?? [] });

  const reset = () => { setMode("pick"); setPaste(""); setGrid(null); setMap([]); setListMode("none"); setListId(""); setNewList(""); };
  const load = (g: Grid) => {
    if (!g.headers.length || !g.rows.length) return void toast.error("No rows found. The first row must contain column names.");
    if (g.rows.length > 10000) return void toast.error("Please import at most 10,000 contacts at a time.");
    setGrid(g); setMap(g.headers.map(autoMap));
  };
  const onFile = async (f?: File) => {
    if (!f) return;
    if (f.size > 10 * 1024 * 1024) return void toast.error("File is larger than 10 MB.");
    try { load(await parseFile(f)); } catch { toast.error("Couldn't read that file. Use .csv, .xlsx or .txt."); }
  };
  const mapped = map.filter((m) => m !== NONE).length;
  const hasName = map.includes("first_name");

  const run = async () => {
    if (!grid) return;
    if (!hasName) return void toast.error("Map a column to First name.");
    if (listMode === "existing" && !listId) return void toast.error("Choose a list.");
    if (listMode === "new" && !newList.trim()) return void toast.error("Name the new list.");
    setBusy(true);
    try {
      const recs: any[] = grid.rows.map((r) => {
        const o: any = {};
        map.forEach((k, i) => {
          const v = r[i]?.slice(0, 1000);
          if (k === 'outreach_context' && v) o.custom_fields = { ...o.custom_fields, outreach_context: v };
          else if (k !== NONE && v) o[k] = k === "tags" ? v.split(/[;,]/).map((t) => t.trim()).filter(Boolean) : v;
        });
        if (o.email) o.email = String(o.email).toLowerCase();
        return o;
      }).filter((o) => o.first_name);
      // companies
      const names = [...new Set(recs.map((r) => r.company).filter(Boolean))] as string[];
      const compId = new Map<string, string>();
      if (names.length) {
        const { data: ex } = await supabase.from("companies").select("id, name");
        ex?.forEach((c) => compId.set(c.name.toLowerCase(), c.id));
        const missing = names.filter((n) => !compId.has(n.toLowerCase()));
        for (let i = 0; i < missing.length; i += 500) {
          const { data, error } = await supabase.from("companies").insert(missing.slice(i, i + 500).map((name) => ({ name }))).select("id, name");
          if (error) throw error;
          data?.forEach((c) => compId.set(c.name.toLowerCase(), c.id));
        }
      }
      // duplicates
      let existing = new Map<string, string>();
      if (skipDupes) {
        const { data } = await supabase.from("contacts").select("id, email, linkedin_url");
        data?.forEach((c) => { if (c.email) existing.set(c.email.toLowerCase(), c.id); if (c.linkedin_url) existing.set(c.linkedin_url.toLowerCase().replace(/\/$/, ""), c.id); });
      }
      const ids: string[] = []; const toInsert: any[] = []; let dupes = 0;
      for (const r of recs) {
        const hit = skipDupes && ((r.email && existing.get(r.email)) || (r.linkedin_url && existing.get(String(r.linkedin_url).toLowerCase().replace(/\/$/, ""))));
        if (hit) { dupes++; ids.push(hit); continue; }
        const { company, ...rest } = r;
        toInsert.push({ ...rest, source: "import", company_id: company ? compId.get(company.toLowerCase()) ?? null : null });
        if (r.email) existing.set(r.email, "pending");
      }
      for (let i = 0; i < toInsert.length; i += 500) {
        const { data, error } = await supabase.from("contacts").insert(toInsert.slice(i, i + 500)).select("id");
        if (error) throw error;
        data?.forEach((d) => ids.push(d.id));
      }
      const uniq = [...new Set(ids.filter((x) => x !== "pending"))];
      if (listMode === "existing") {
        const l = lists.find((x) => x.id === listId);
        if (!l) throw new Error('The selected list is no longer available');
        const { error } = await supabase.from("contact_lists").update({ contact_ids: [...new Set([...(l.contact_ids ?? []), ...uniq])] }).eq("id", listId);
        if (error) throw error;
      } else if (listMode === "new") {
        const { error } = await supabase.from("contact_lists").insert({ name: newList.trim(), contact_ids: uniq });
        if (error) throw error;
      }
      toast.success(`Imported ${toInsert.length} new contacts${dupes ? `, ${dupes} already existed` : ""}${listMode !== "none" ? " and added them to the list" : ""}.`);
      qc.invalidateQueries(); onImported?.(uniq); setOpen(false); reset();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };

  const Step = ({ n, title, done, active }: { n: number; title: string; done?: boolean; active?: boolean }) => (
    <h3 className={cn("flex min-w-0 items-center gap-2 text-base font-semibold sm:text-lg", !active && !done && "text-muted-foreground/60")}>
      {done ? <CheckCircle2 className="size-5 shrink-0 text-success" /> : <span className="grid size-6 shrink-0 place-items-center rounded-full border text-xs">{n}</span>}{title}
    </h3>
  );

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}><Upload className="size-4" />{label}</Button>
      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) reset(); }}>
        <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{mode === "pick" ? "Import contacts for bulk creation" : mode === "file" ? "Import contacts from a file" : "Copy-paste your contacts"}</DialogTitle>
            <DialogDescription>Create contacts in bulk. Make sure you have your contacts' consent before sending them campaigns.</DialogDescription>
          </DialogHeader>

          {mode === "pick" && (
            <div className="grid gap-4 sm:grid-cols-2">
              {[{ m: "file" as const, icon: FileUp, t: "Import from a file", d: "Import your contacts from a .csv, .xlsx or .txt file." },
                { m: "paste" as const, icon: ClipboardPaste, t: "Copy-paste", d: "Paste the contacts as text from a spreadsheet or a similar list." }].map((o) => (
                <Button variant="outline" key={o.m} onClick={() => setMode(o.m)} className="h-auto flex-col items-start whitespace-normal rounded-lg border p-5 text-left transition-colors hover:border-primary">
                  <o.icon className="size-7 text-primary" /><p className="mt-4 font-semibold">{o.t}</p><p className="mt-1 text-sm text-muted-foreground">{o.d}</p>
                </Button>
              ))}
            </div>
          )}

          {mode !== "pick" && (
            <div className="space-y-6">
              <section className="space-y-3 border-b pb-6">
                <div className="grid min-w-0 grid-cols-1 items-center gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                  <Step n={1} title={mode === "file" ? "Upload your file" : "Paste your contacts"} done={!!grid} active />
                  {grid ? <Button variant="link" onClick={() => setGrid(null)}>Edit</Button> :
                    <Button variant="link" className="h-auto min-w-0 justify-start whitespace-normal px-0 text-left sm:justify-end" onClick={() => download("contacts-example.csv", "first_name,last_name,email,mobile,job_title,company,linkedin_url\nPriya,Sharma,priya@example.com,+919800000000,Head of Sales,Acme,https://www.linkedin.com/in/priyasharma\n")}><Download className="size-4 shrink-0" />Download example file (.csv)</Button>}
                </div>
                {grid ? <p className="text-sm text-muted-foreground">{grid.source}: {grid.rows.length} lines and {grid.headers.length} columns</p> : mode === "file" ? (
                  <>
                    <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls,.txt" hidden onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
                    <button onClick={() => fileRef.current?.click()} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
                      onDrop={(e) => { e.preventDefault(); setDrag(false); onFile(e.dataTransfer.files[0]); }}
                      className={cn("flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed py-12 transition-colors", drag ? "border-primary bg-primary/5" : "hover:border-primary/50")}>
                      <UploadCloud className="size-12 text-muted-foreground" /><span className="font-medium">Select your file or drag and drop it here</span><span className="text-xs text-muted-foreground">.csv, .xlsx or .txt</span>
                    </button>
                  </>
                ) : (
                  <div className="space-y-2">
                    <Textarea rows={8} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={"first_name, last_name, email\nPriya, Sharma, priya@example.com"} className="font-mono text-xs" />
                    <Button onClick={() => load(parsePaste(paste))} disabled={!paste.trim()}>Confirm</Button>
                  </div>
                )}
              </section>

              <section className="space-y-3 border-b pb-6">
                <Step n={2} title="Mapping data" active={!!grid} />
                {grid && (<>
                  <p className="text-sm text-muted-foreground">Select the contact field for each column, or choose not to import it.</p>
                  <div className="hidden grid-cols-[1fr_1.4fr_1.2fr] gap-4 px-4 text-xs font-medium uppercase text-muted-foreground sm:grid"><span>File header</span><span>Data</span><span>Contact field</span></div>
                  <div className="space-y-2">
                    {grid.headers.map((h, i) => (
                      <div key={i} className="grid items-center gap-3 rounded-lg border p-4 sm:grid-cols-[1fr_1.4fr_1.2fr] sm:gap-4">
                        <span className="truncate font-medium">{h}</span>
                        <div className="min-w-0 text-sm text-muted-foreground">{grid.rows.slice(0, 3).map((r, j) => <div key={j} className="truncate">{r[i] || "—"}</div>)}</div>
                        <Select value={map[i] ?? NONE} onValueChange={(v) => setMap(map.map((m, j) => (j === i ? v : m === v && v !== NONE ? NONE : m)))}>
                          <SelectTrigger className={cn(map[i] !== NONE && "border-primary")}><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value={NONE}>Do not import</SelectItem>
                            <SelectGroup><SelectLabel>Contact fields</SelectLabel>{FIELDS.map((f) => <SelectItem key={f.key} value={f.key}>{f.label}</SelectItem>)}</SelectGroup>
                          </SelectContent>
                        </Select>
                      </div>
                    ))}
                  </div>
                  <p className={cn("text-sm", hasName ? "text-muted-foreground" : "text-destructive")}>{mapped} of {grid.headers.length} columns mapped{!hasName && " — First name is required"}</p>
                </>)}
              </section>

              <section className="space-y-3">
                <Step n={3} title="Select a list" active={!!grid} />
                {grid && (
                  <div className="space-y-3">
                    <Select value={listMode} onValueChange={(v) => setListMode(v as typeof listMode)}>
                      <SelectTrigger className="max-w-sm"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Don't add to a list</SelectItem>
                        <SelectItem value="existing" disabled={!lists.length}>Add to an existing list</SelectItem>
                        <SelectItem value="new">Create a new list</SelectItem>
                      </SelectContent>
                    </Select>
                    {listMode === "existing" && (
                      <Select value={listId} onValueChange={setListId}>
                        <SelectTrigger className="max-w-sm"><SelectValue placeholder="Choose a list" /></SelectTrigger>
                        <SelectContent>{lists.map((l) => <SelectItem key={l.id} value={l.id}>{l.name} ({l.contact_ids?.length ?? 0})</SelectItem>)}</SelectContent>
                      </Select>
                    )}
                    {listMode === "new" && <Input className="max-w-sm" maxLength={120} value={newList} onChange={(e) => setNewList(e.target.value)} placeholder="List name" />}
                    <label className="flex items-center gap-2 text-sm"><Checkbox checked={skipDupes} onCheckedChange={(v) => setSkipDupes(!!v)} />Don't create duplicates (match by email or LinkedIn URL)</label>
                    <div className="flex flex-wrap justify-end gap-3 pt-2">
                      <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                      <Button onClick={run} disabled={busy || !hasName}>{busy ? "Importing…" : `Import ${grid.rows.length} contacts`}</Button>
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
