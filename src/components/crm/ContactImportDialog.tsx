import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ClipboardPaste, Download, FileUp, Upload, UploadCloud } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useServerFn } from "@tanstack/react-start";
import { useNavigate } from "@tanstack/react-router";
import { startLeadImport, stageLeadImport } from "@/lib/staged-import.functions";
import { IMPORT_MAX_ROWS, IMPORT_BATCH_ROWS, importContactSchema } from "@/lib/staged-import";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { download } from "@/lib/csv";
import { InlineImportReview } from './InlineImportReview';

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
  { key: "company_website", label: "Company website", aliases: ["companywebsite", "website", "domain", "companydomain"] },
  { key: "company_size", label: "Company size", aliases: ["companysize", "employees", "employeecount", "headcount"] },
  { key: "company_services", label: "Company services", aliases: ["companyservices", "services", "companydescription"] },
  { key: "resource_urls", label: "Research URLs", aliases: ["resourceurls", "researchurls", "sources", "casestudies"] },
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

export function ContactImportDialog({ onImported, label = 'Import contacts', resumeJob }: { onImported?: (ids: string[]) => void; label?: string; resumeJob?: { id: string; total: number } } = {}) {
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
  const startUpload = useServerFn(startLeadImport);
  const stageUpload = useServerFn(stageLeadImport);
  const navigate = useNavigate();
  const [uploaded, setUploaded] = useState(0);
  const [uploadJob, setUploadJob] = useState<string | null>(null);
  const [reviewJob, setReviewJob] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const { data: lists = [] } = useQuery({ queryKey: ["contact_lists", "import-picker"], enabled: open, queryFn: async () => (await supabase.from("contact_lists").select("id, name, contact_ids").order("name")).data ?? [] });

  const reset = () => { setMode("pick"); setPaste(""); setGrid(null); setMap([]); setListMode("none"); setListId(""); setNewList(""); setUploaded(0); setUploadJob(null); setReviewJob(null); };
  const load = (g: Grid) => {
    if (!g.headers.length || !g.rows.length) return void toast.error("No rows found. The first row must contain column names.");
    if (g.rows.length > IMPORT_MAX_ROWS) return void toast.error("Please import at most 30,000 contacts at a time.");
    if (resumeJob && g.rows.length !== resumeJob.total) return void toast.error(`The original upload contains ${resumeJob.total} rows. Choose the same file.`);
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
      const records = grid.rows.map(row => {
        const record: Record<string, unknown> = {};
        map.forEach((key, i) => {
          const value = row[i]?.slice(0, 1000);
          if (key !== NONE && value) record[key] = key === 'tags' ? value.split(/[;,]/).map(t => t.trim()).filter(Boolean) : value;
        });
        return importContactSchema.parse(record);
      });
      const id = uploadJob ?? resumeJob?.id ?? await startUpload({ data: { source: grid.source.slice(0,200), total: records.length, listId: listMode === 'existing' ? listId : null, listName: listMode === 'new' ? newList.trim() : '' } });
      setUploadJob(id);
      for (let offset = uploaded; offset < records.length; offset += IMPORT_BATCH_ROWS) {
        await stageUpload({ data: { id, offset, rows: records.slice(offset, offset + IMPORT_BATCH_ROWS) } });
        setUploaded(Math.min(offset + IMPORT_BATCH_ROWS, records.length));
      }
      toast.success('Upload saved for review. No campaign has been started.');
      qc.invalidateQueries({ queryKey: ['lead-imports'] });
      if (onImported) { setReviewJob(id); return; }
      setOpen(false); reset();
      await navigate({ to: '/imports', search: { job: id } });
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
      <Dialog open={open} onOpenChange={(o) => { if (busy) return; setOpen(o); if (!o) reset(); }}>
        <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{mode === "pick" ? "Import contacts for bulk creation" : mode === "file" ? "Import contacts from a file" : "Copy-paste your contacts"}</DialogTitle>
            <DialogDescription>Create contacts in bulk. Make sure you have your contacts' consent before sending them campaigns.</DialogDescription>
          </DialogHeader>

          {reviewJob && <InlineImportReview id={reviewJob} onBusy={setBusy} onApproved={ids => { onImported?.(ids); setOpen(false); reset(); toast.success('Approved leads added to your outreach selection. No campaign started.'); }} />}
          {!reviewJob && mode === "pick" && (
            <div className="grid gap-4 sm:grid-cols-2">
              {[{ m: "file" as const, icon: FileUp, t: "Import from a file", d: "Import your contacts from a .csv, .xlsx or .txt file." },
                { m: "paste" as const, icon: ClipboardPaste, t: "Copy-paste", d: "Paste the contacts as text from a spreadsheet or a similar list." }].map((o) => (
                <Button variant="outline" key={o.m} onClick={() => setMode(o.m)} className="h-auto flex-col items-start whitespace-normal rounded-lg border p-5 text-left transition-colors hover:border-primary">
                  <o.icon className="size-7 text-primary" /><p className="mt-4 font-semibold">{o.t}</p><p className="mt-1 text-sm text-muted-foreground">{o.d}</p>
                </Button>
              ))}
            </div>
          )}

          {!reviewJob && mode !== "pick" && (
            <div className="space-y-6">
              <section className="space-y-3 border-b pb-6">
                <div className="grid min-w-0 grid-cols-1 items-center gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                  <Step n={1} title={mode === "file" ? "Upload your file" : "Paste your contacts"} done={!!grid} active />
                  {grid ? <Button variant="link" disabled={busy || !!uploadJob} onClick={() => setGrid(null)}>Edit</Button> :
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
                    <Select value={listMode} disabled={!!resumeJob || !!uploadJob || busy} onValueChange={(v) => setListMode(v as typeof listMode)}>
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
                    <p className="text-sm text-muted-foreground">Duplicates are matched by email or LinkedIn identity across this workspace. Existing consent stays unchanged.</p>
                    <div className="flex flex-wrap justify-end gap-3 pt-2">
                      <Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
                      <Button onClick={run} disabled={busy || !hasName}>{busy ? `Saving ${uploaded} / ${grid.rows.length}…` : uploadJob ? "Resume upload" : `Review ${grid.rows.length} contacts`}</Button>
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
