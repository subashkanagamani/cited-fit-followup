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

function Step({ n, title, children, done }: { n: number; title: string; children: React.ReactNode; done?: boolean }) {
  return (
    <div className="flex gap-3">
      <div className={`flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${done ? "bg-primary text-primary-foreground" : "border bg-background"}`}>
        {done ? <CheckCircle2 className="size-4" /> : n}
      </div>
      <div className="min-w-0 flex-1 space-y-2 pb-2">
        <p className="pt-0.5 font-medium">{title}</p>
        {children}
      </div>
    </div>
  );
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
  const verified = d?.status === "verified";

  return (
    <Card className="shadow-soft">
      <CardHeader className="flex-row items-start justify-between gap-4">
        <div>
          <CardTitle className="flex items-center gap-2 text-lg"><Globe className="size-5 text-primary" />Sender domain{d && <StatusBadge status={d.status} />}</CardTitle>
          <CardDescription className="mt-1">
            Before you can send email campaigns, prove that you own the domain you want to send from. This keeps your emails out of spam and protects your brand. It takes about 5 minutes.
          </CardDescription>
        </div>
        {d && canEdit && <Button variant="ghost" size="sm" className="text-destructive" disabled={!!busy} onClick={() => confirm(`Remove ${d.domain}? Email campaigns will stop sending.`) && act("remove", () => remove(), "Domain removed")}><Trash2 className="size-4" />Remove</Button>}
      </CardHeader>
      <CardContent className="space-y-6">
        {!data.enabled && <p className="rounded-lg border border-warning p-3 text-sm">Email sending isn't enabled on this platform yet.</p>}

        {!d && (canEdit ? (
          <Step n={1} title="Enter the domain you want to send from">
            <p className="text-sm text-muted-foreground">
              Use the same domain as your website — for example, if your site is <b>yourcompany.com</b>, enter that. Your campaign emails will come from addresses like <b>you@yourcompany.com</b>. If your normal company email already uses this domain for another email tool, use a subdomain instead, like <b>mail.yourcompany.com</b>.
            </p>
            <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); act("add", () => add({ data: { domain } }), "Domain added — now add the records shown below"); }}>
              <Input placeholder="yourcompany.com" value={domain} onChange={(e) => setDomain(e.target.value)} required className="sm:max-w-sm" />
              <Button disabled={!!busy || !data.enabled}>{busy === "add" ? "Adding…" : "Add domain"}</Button>
            </form>
          </Step>
        ) : <p className="text-sm text-muted-foreground">Ask the workspace owner or an admin to add a sender domain.</p>)}

        {d && (
          <>
            <Step n={1} title="Your domain" done>
              <p className="text-sm"><b>{d.domain}</b>{d.checked_at && <span className="text-muted-foreground"> · last checked {new Date(d.checked_at).toLocaleString()}</span>}</p>
            </Step>

            <Step n={2} title="Copy these records into your domain provider" done={verified}>
              <p className="text-sm text-muted-foreground">
                Sign in to wherever you bought <b>{d.domain}</b> — GoDaddy, Cloudflare, Namecheap, Google Domains and so on — and open its <b>DNS settings</b> page. For each row below, create a new record: pick the <b>Type</b>, paste the <b>Name</b> and the <b>Value</b> exactly as shown (use the copy buttons). Some providers add your domain to the Name automatically — if you see your domain appear twice, enter only the part before it.
              </p>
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
            </Step>

            <Step n={3} title="Verify" done={verified}>
              {verified ? (
                <p className="text-sm text-muted-foreground">All records verified — your domain is ready to send.</p>
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">
                    Once the records are saved at your provider, come back and click Verify. DNS changes usually show up within a few minutes but can take up to 72 hours — if verification fails, wait a little and try again.
                  </p>
                  {canEdit && <Button variant="outline" size="sm" disabled={!!busy} onClick={() => act("verify", async () => { const r = await verify(); const done = r.records.filter((x) => x.status === "verified").length; if (r.status === "verified") toast.success("Domain verified — you can now choose your sender address"); else toast.info(`${done} of ${r.records.length} records verified so far. DNS can take a while — try again in a few minutes.`); }, undefined)}><RefreshCw className={`size-4 ${busy === "verify" ? "animate-spin" : ""}`} />Verify DNS records</Button>}
                </>
              )}
              {verified && canEdit && <Button variant="outline" size="sm" disabled={!!busy} onClick={() => act("verify", () => verify(), undefined)}><RefreshCw className={`size-4 ${busy === "verify" ? "animate-spin" : ""}`} />Re-check</Button>}
            </Step>

            {verified && (
              <Step n={4} title="Choose your sender address" done={!!d.from_email}>
                <p className="text-sm text-muted-foreground">This is the name and address your contacts will see in their inbox.</p>
                <form key={d.from_email ?? "new"} className="grid gap-3 rounded-lg border p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); act("id", () => saveId({ data: { from_email: String(f.get("from_email")), from_name: String(f.get("from_name") ?? "") } }), "Sender saved"); }}>
                  <div className="space-y-1.5"><Label>From email</Label><Input name="from_email" required disabled={!canEdit} placeholder={`hello@${d.domain}`} defaultValue={d.from_email ?? ""} /></div>
                  <div className="space-y-1.5"><Label>From name</Label><Input name="from_name" disabled={!canEdit} placeholder="Your company" defaultValue={d.from_name ?? ""} /></div>
                  {canEdit && <Button disabled={!!busy}>Save sender</Button>}
                  {d.from_email && <p className="text-sm text-muted-foreground sm:col-span-3">Campaigns send as <b>{d.from_name ? `${d.from_name} <${d.from_email}>` : d.from_email}</b>.</p>}
                </form>
              </Step>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
