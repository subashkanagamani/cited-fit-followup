import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Clock, Copy, Globe, RefreshCw, Trash2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useMyRole, useSession } from "@/hooks/useAuth";
import { addSenderDomain, getSenderDomain, removeSenderDomain, saveSenderIdentity, verifySenderDomain } from "@/lib/email-domains.functions";

function CopyCell({ value }: { value: string }) {
  return (
    <div className="flex min-w-0 items-center gap-1">
      <code className="block max-w-[22rem] truncate rounded bg-muted px-2 py-1 text-xs" title={value}>{value}</code>
      <Button type="button" size="icon" variant="ghost" className="size-7 shrink-0" aria-label="Copy" onClick={() => { navigator.clipboard.writeText(value); toast.success("Copied"); }}><Copy className="size-3.5" /></Button>
    </div>
  );
}

function StatusBadge({ status }: { status?: string | undefined }) {
  if (status === "verified") return <Badge className="gap-1"><CheckCircle2 className="size-3" />Verified</Badge>;
  if (status === "failed" || status === "temporary_failure") return <Badge variant="destructive" className="gap-1"><XCircle className="size-3" />Failed</Badge>;
  return <Badge variant="secondary" className="gap-1"><Clock className="size-3" />{status === "not_started" ? "Not started" : "Pending"}</Badge>;
}

export function EmailSenderDomain() {
  const { user } = useSession();
  const { data: role } = useMyRole(user?.id);
  const canEdit = role === "owner" || role === "admin";
  const qc = useQueryClient();
  const get = useServerFn(getSenderDomain), add = useServerFn(addSenderDomain), verify = useServerFn(verifySenderDomain);
  const saveId = useServerFn(saveSenderIdentity), remove = useServerFn(removeSenderDomain);
  const { data } = useQuery({ queryKey: ["sender-domain"], queryFn: () => get() });
  const [domain, setDomain] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const act = async (key: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(key);
    try { await fn(); if (ok) toast.success(ok); qc.invalidateQueries({ queryKey: ["sender-domain"] }); qc.invalidateQueries({ queryKey: ["integrations"] }); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };

  if (!data) return <p className="text-sm text-muted-foreground">Loading…</p>;
  const d = data.domain;

  return (
    <Card className="shadow-soft">
      <CardHeader className="flex-row items-start justify-between gap-4">
        <div>
          <CardTitle className="flex items-center gap-2 text-lg"><Globe className="size-5 text-primary" />Sender domain{d && <StatusBadge status={d.status} />}</CardTitle>
          <CardDescription className="mt-1">Add the domain you send from. We'll show the DNS records — copy them into your domain provider (GoDaddy, Cloudflare, Namecheap…), then click Verify.</CardDescription>
        </div>
        {d && canEdit && <Button variant="ghost" size="sm" className="text-destructive" disabled={!!busy} onClick={() => confirm(`Remove ${d.domain}? Email campaigns will stop sending.`) && act("remove", () => remove(), "Domain removed")}><Trash2 className="size-4" />Remove</Button>}
      </CardHeader>
      <CardContent className="space-y-5">
        {!data.enabled && <p className="rounded-lg border border-warning p-3 text-sm">Email sending isn't enabled on this platform yet.</p>}
        {!d && (canEdit ? (
          <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); act("add", () => add({ data: { domain } }), "Domain added — now add the DNS records"); }}>
            <Input placeholder="yourcompany.com" value={domain} onChange={(e) => setDomain(e.target.value)} required className="sm:max-w-sm" />
            <Button disabled={!!busy || !data.enabled}>{busy === "add" ? "Adding…" : "Add domain"}</Button>
          </form>
        ) : <p className="text-sm text-muted-foreground">Ask the workspace owner or an admin to add a sender domain.</p>)}

        {d && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm"><b>{d.domain}</b>{d.checked_at && <span className="text-muted-foreground"> · last checked {new Date(d.checked_at).toLocaleString()}</span>}</p>
              {canEdit && <Button variant="outline" size="sm" disabled={!!busy} onClick={() => act("verify", () => verify(), undefined)}><RefreshCw className={`size-4 ${busy === "verify" ? "animate-spin" : ""}`} />{d.status === "verified" ? "Re-check" : "Verify DNS records"}</Button>}
            </div>
            {d.status !== "verified" && <p className="text-sm text-muted-foreground">Add every record below at your domain provider. DNS changes usually take a few minutes but can take up to 72 hours. Some providers add your domain automatically to the Name — if so, enter only the part before your domain.</p>}
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader><TableRow><TableHead>Type</TableHead><TableHead>Name / Host</TableHead><TableHead>Value</TableHead><TableHead>Priority</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
                <TableBody>
                  {d.records.map((r, i) => (
                    <TableRow key={i}>
                      <TableCell><Badge variant="outline">{r.type}</Badge><p className="mt-1 text-[11px] text-muted-foreground">{r.record}</p></TableCell>
                      <TableCell><CopyCell value={r.name} /></TableCell>
                      <TableCell><CopyCell value={r.value} /></TableCell>
                      <TableCell className="text-xs">{r.priority ?? "—"}</TableCell>
                      <TableCell><StatusBadge status={r.status} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            {d.status === "verified" && (
              <form key={d.from_email ?? "new"} className="grid gap-3 rounded-lg border p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); act("id", () => saveId({ data: { from_email: String(f.get("from_email")), from_name: String(f.get("from_name") ?? "") } }), "Sender saved"); }}>
                <div className="space-y-1.5"><Label>From email</Label><Input name="from_email" required disabled={!canEdit} placeholder={`hello@${d.domain}`} defaultValue={d.from_email ?? ""} /></div>
                <div className="space-y-1.5"><Label>From name</Label><Input name="from_name" disabled={!canEdit} placeholder="Your company" defaultValue={d.from_name ?? ""} /></div>
                {canEdit && <Button disabled={!!busy}>Save sender</Button>}
                {d.from_email && <p className="text-sm text-muted-foreground sm:col-span-3">Campaigns send as <b>{d.from_name ? `${d.from_name} <${d.from_email}>` : d.from_email}</b>.</p>}
              </form>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
