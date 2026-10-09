import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Linkedin } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useRows } from "@/lib/crm-data";
import { importLinkedinContacts } from "@/lib/integrations.functions";

export function LinkedinImportDialog() {
  const qc = useQueryClient();
  const run = useServerFn(importLinkedinContacts);
  const { data: lists = [] } = useRows("contact_lists");
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState("links");
  const [links, setLinks] = useState("");
  const [searchUrl, setSearchUrl] = useState("");
  const [max, setMax] = useState(50);
  const [listId, setListId] = useState("none");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [log, setLog] = useState<string[]>([]);

  const go = async () => {
    setBusy(true); setLog([]); setProgress(0);
    let added = 0, existing = 0;
    const errors: string[] = [];
    const list = listId === "none" ? undefined : listId;
    try {
      if (mode === "links") {
        const urls = Array.from(new Set(links.split(/[\s,]+/).map((s) => s.trim()).filter((s) => /linkedin\.com\/in\//i.test(s))));
        if (!urls.length) throw new Error("Paste at least one linkedin.com/in/… profile link.");
        for (let i = 0; i < urls.length; i += 10) {
          const r = await run({ data: { urls: urls.slice(i, i + 10), listId: list } });
          added += r.added; existing += r.existing; errors.push(...r.errors);
          setProgress(Math.round(((i + 10) / urls.length) * 100));
        }
      } else {
        if (!/linkedin\.com/i.test(searchUrl)) throw new Error("Paste a LinkedIn or Sales Navigator search link.");
        let cursor: string | undefined;
        let fetched = 0;
        do {
          const r = await run({ data: { urls: [], searchUrl, limit: Math.min(25, max - fetched), cursor, listId: list } });
          added += r.added; existing += r.existing; fetched += r.added + r.existing;
          cursor = r.nextCursor ?? undefined;
          setProgress(Math.min(100, Math.round((fetched / max) * 100)));
          if (r.added + r.existing === 0) break;
        } while (cursor && fetched < max);
      }
      setProgress(100);
      toast.success(`${added} contacts added${existing ? `, ${existing} already in the CRM` : ""}`);
      setLog(errors);
      qc.invalidateQueries();
      if (!errors.length) setOpen(false);
    } catch (e) { toast.error((e as Error).message); }
    setBusy(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button variant="outline"><Linkedin className="size-4" />Add from LinkedIn</Button></DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Add contacts from LinkedIn</DialogTitle>
          <DialogDescription>Profiles are read through your connected LinkedIn account. Name, headline, location and profile link are filled in; people already in the CRM are not duplicated.</DialogDescription>
        </DialogHeader>
        <Tabs value={mode} onValueChange={setMode} className="space-y-4">
          <TabsList><TabsTrigger value="links">Profile links</TabsTrigger><TabsTrigger value="search">From a search</TabsTrigger></TabsList>
          <TabsContent value="links" className="space-y-1.5">
            <Label>LinkedIn profile links, one per line</Label>
            <Textarea rows={6} placeholder={"https://www.linkedin.com/in/jane-doe\nhttps://www.linkedin.com/in/john-smith"} value={links} onChange={(e) => setLinks(e.target.value)} />
          </TabsContent>
          <TabsContent value="search" className="space-y-3">
            <div className="space-y-1.5">
              <Label>Search link</Label>
              <Input placeholder="https://www.linkedin.com/search/results/people/?keywords=…" value={searchUrl} onChange={(e) => setSearchUrl(e.target.value)} />
              <p className="text-xs text-muted-foreground">Run a people search on LinkedIn or Sales Navigator, then copy the address bar.</p>
            </div>
            <div className="space-y-1.5">
              <Label>How many people (max 200)</Label>
              <Input type="number" min={1} max={200} value={max} onChange={(e) => setMax(Math.max(1, Math.min(200, Number(e.target.value) || 1)))} className="w-32" />
            </div>
          </TabsContent>
        </Tabs>
        <div className="space-y-1.5">
          <Label>Also add them to a list (optional)</Label>
          <Select value={listId} onValueChange={setListId}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Don't add to a list</SelectItem>
              {lists.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        {busy && <Progress value={progress} />}
        {log.length > 0 && <div className="max-h-32 overflow-auto rounded-md bg-muted p-2 text-xs text-destructive">{log.map((l) => <p key={l}>{l}</p>)}</div>}
        <Button onClick={go} disabled={busy}>{busy ? "Adding…" : "Add contacts"}</Button>
      </DialogContent>
    </Dialog>
  );
}
