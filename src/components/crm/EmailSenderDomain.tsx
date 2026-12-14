import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, ChevronDown, ChevronRight, Clock, Copy, Globe, Plus, RefreshCw, Star, Trash2, UserRound, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useMyRole, useSession } from "@/hooks/useAuth";
import { addSenderDomain, getSenderDomain, removeSender, removeSenderDomain, saveSender, verifySenderDomain, type DnsRecord, type Sender, type SenderDomain } from "@/lib/email-domains.functions";

export const senderDomainsKey = ["sender-domain"] as const;
export function useSenderDomains() {
  const get = useServerFn(getSenderDomain);
  return useQuery({ queryKey: senderDomainsKey, queryFn: () => get() });
}

function CopyCell({ value }: { value: string }) {
  return (
    <div className="flex min-w-0 items-center gap-1">
      <code className="block max-w-[22rem] truncate rounded bg-muted px-2 py-1 text-xs" title={value}>{value}</code>
      <Button type="button" size="icon" variant="ghost" className="size-7 shrink-0" aria-label="Copy" onClick={() => { void navigator.clipboard.writeText(value); toast.success("Copied"); }}><Copy className="size-3.5" /></Button>
    </div>
  );
}

function StatusBadge({ status }: { status?: string | undefined }) {
  if (status === "verified") return <Badge className="gap-1"><CheckCircle2 className="size-3" />Verified</Badge>;
  if (status === "failed" || status === "temporary_failure") return <Badge variant="destructive" className="gap-1"><XCircle className="size-3" />Failed</Badge>;
  return <Badge variant="secondary" className="gap-1"><Clock className="size-3" />{status === "not_started" ? "Not started" : "Pending"}</Badge>;
}

const dmarcRecord = (domain: string): DnsRecord => ({ record: "DMARC (recommended)", name: `_dmarc.${domain}`, type: "TXT", value: `v=DMARC1; p=none; rua=mailto:dmarc@${domain}` });

/** Brevo-style "Senders & domains": verified domains for newsletters, and the From addresses on them. */
export function EmailSenderDomain() {
  const { user } = useSession();
  const { data: role } = useMyRole(user?.id);
  const canEdit = role === "owner" || role === "admin";
  const qc = useQueryClient();
  const add = useServerFn(addSenderDomain), verify = useServerFn(verifySenderDomain), removeDomain = useServerFn(removeSenderDomain);
  const save = useServerFn(saveSender), dropSender = useServerFn(removeSender);
  const { data } = useSenderDomains();
  const [domain, setDomain] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<Partial<Sender> | null>(null);
  const [confirmDel, setConfirmDel] = useState<{ kind: "domain"; d: SenderDomain } | { kind: "sender"; s: Sender } | null>(null);

  const act = async (key: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(key);
    try { await fn(); if (ok) toast.success(ok); await qc.invalidateQueries({ queryKey: senderDomainsKey }); void qc.invalidateQueries({ queryKey: ["integrations"] }); return true; }
    catch (e) { toast.error((e as Error).message, { duration: 10000 }); return false; }
    finally { setBusy(null); }
  };

  if (!data) return <p className="text-sm text-muted-foreground">Loading…</p>;
  const { domains, senders } = data;
  const verified = domains.filter(d => d.status === "verified");

  return (
    <div className="space-y-6">
      {!data.enabled && <p className="rounded-lg border border-warning p-3 text-sm">Newsletter sending isn't switched on for this platform yet.</p>}

      <section className="surface">
        <div className="flex flex-wrap items-start justify-between gap-4 p-6">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-lg font-semibold"><Globe className="size-5 text-primary" />Sending domains</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Newsletters and bulk emails go out through our sending service from a domain you own. Add the domain, copy the DNS records into GoDaddy, Cloudflare or wherever you bought it, then verify. Your normal mailbox keeps working: the records sit on a separate <b>send.</b> subdomain. Sequence emails don't need this; they send from your connected mailboxes.</p>
          </div>
        </div>
        {canEdit && (
          <form className="flex flex-col gap-2 border-t px-6 py-4 sm:flex-row" onSubmit={(e) => { e.preventDefault(); void act("add", async () => { const d = await add({ data: { domain } }); setDomain(""); setOpen(d.domain); }, "Domain added. Now add the DNS records shown."); }}>
            <Input aria-label="Domain to add" placeholder="yourcompany.com" value={domain} onChange={(e) => setDomain(e.target.value)} required className="sm:max-w-sm" />
            <Button disabled={!!busy || !data.enabled}><Plus className="size-4" />{busy === "add" ? "Adding…" : "Add domain"}</Button>
          </form>
        )}
        {!canEdit && !domains.length && <p className="border-t px-6 py-4 text-sm text-muted-foreground">Ask the workspace owner or an admin to add a sending domain.</p>}
        {domains.map(d => {
          const isOpen = open === d.domain || (domains.length === 1 && open === null && d.status !== "verified");
          const records = [...d.records, ...(d.dmarc ? [] : [dmarcRecord(d.domain)])];
          return (
            <div key={d.domain} className="border-t">
              <div className="flex flex-wrap items-center gap-3 px-6 py-4">
                <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? "" : d.domain)}>
                  {isOpen ? <ChevronDown className="size-4 shrink-0" /> : <ChevronRight className="size-4 shrink-0" />}
                  <span className="truncate font-semibold">{d.domain}</span>
                  <StatusBadge status={d.status} />
                  <Badge variant={d.dmarc ? "outline" : "secondary"} className="text-[10px]">{d.dmarc ? "DMARC set" : "No DMARC"}</Badge>
                </button>
                {d.checked_at && <span className="text-xs text-muted-foreground">Checked {new Date(d.checked_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</span>}
                {canEdit && <Button variant="outline" size="sm" disabled={!!busy} onClick={() => void act(`verify:${d.domain}`, async () => {
                  const r = await verify({ data: { domain: d.domain } });
                  const ok = r.records.filter(x => x.status === "verified").length;
                  if (r.status === "verified") toast.success(`${d.domain} is verified. Add a sender next.`);
                  else toast.message(`${ok} of ${r.records.length} records found so far. DNS changes can take a few minutes, sometimes up to 72 hours.`);
                })}><RefreshCw className={`size-4 ${busy === `verify:${d.domain}` ? "animate-spin" : ""}`} />{d.status === "verified" ? "Re-check" : "Verify"}</Button>}
                {canEdit && <Button variant="ghost" size="sm" className="text-destructive" disabled={!!busy} onClick={() => setConfirmDel({ kind: "domain", d })} aria-label={`Remove ${d.domain}`}><Trash2 className="size-4" /></Button>}
              </div>
              {isOpen && (
                <div className="space-y-3 px-6 pb-6">
                  <p className="text-sm text-muted-foreground">Open the <b>DNS settings</b> for {d.domain} and create one record per row: pick the <b>Type</b>, and paste the <b>Name</b> and <b>Value</b> exactly as shown. Some providers add the domain to the name themselves; if so, paste only the part before <b>.{d.domain}</b>. Then click Verify.</p>
                  <div className="overflow-x-auto rounded-lg border">
                    <Table>
                      <TableHeader><TableRow><TableHead>Type</TableHead><TableHead>Name / Host</TableHead><TableHead>Value</TableHead><TableHead>Priority</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
                      <TableBody>
                        {records.map((r, i) => (
                          <TableRow key={i}>
                            <TableCell><Badge variant="outline">{r.type}</Badge><p className="mt-1 text-[11px] text-muted-foreground">{r.record}</p></TableCell>
                            <TableCell><CopyCell value={r.name} /></TableCell>
                            <TableCell><CopyCell value={r.value} /></TableCell>
                            <TableCell className="text-xs">{r.priority ?? "—"}</TableCell>
                            <TableCell>{r.record.startsWith("DMARC") ? <Badge variant="secondary" className="text-[10px]">Recommended</Badge> : <StatusBadge status={r.status} />}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                  {!d.dmarc && <p className="text-xs text-muted-foreground">Gmail and Yahoo expect a DMARC record from anyone sending bulk email. If your domain already has one, keep it; add only one DMARC record per domain.</p>}
                </div>
              )}
            </div>
          );
        })}
      </section>

      <section className="surface">
        <div className="flex flex-wrap items-start justify-between gap-4 p-6">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-lg font-semibold"><UserRound className="size-5 text-primary" />Senders</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">The name and From address people see. Add as many as you need on any verified domain, and pick one per newsletter. The default is used when a newsletter doesn't choose one.</p>
          </div>
          {canEdit && <Button disabled={!verified.length} title={verified.length ? undefined : "Verify a domain first"} onClick={() => setEditing({ email: `@${verified[0]?.domain ?? ""}` })}><Plus className="size-4" />Add sender</Button>}
        </div>
        {senders.length === 0 ? (
          <p className="border-t px-6 py-6 text-sm text-muted-foreground">{verified.length ? "No senders yet. Add one, like Marketing <hello@yourdomain.com>." : "Verify a sending domain above, then add your first sender."}</p>
        ) : (
          <div className="overflow-x-auto border-t">
            <Table>
              <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>From address</TableHead><TableHead>Replies go to</TableHead><TableHead>Domain</TableHead><TableHead className="w-[1%]" /></TableRow></TableHeader>
              <TableBody>
                {senders.map(s => {
                  const dom = domains.find(d => d.domain === s.email.split("@")[1]);
                  return (
                    <TableRow key={s.id}>
                      <TableCell className="font-medium">{s.name || "—"}{s.is_default && <Badge variant="outline" className="ml-2 text-[10px]">Default</Badge>}</TableCell>
                      <TableCell>{s.email}</TableCell>
                      <TableCell className="text-muted-foreground">{s.reply_to || s.email}</TableCell>
                      <TableCell><StatusBadge status={dom?.status} /></TableCell>
                      <TableCell>
                        {canEdit && <div className="flex justify-end gap-1">
                          {!s.is_default && <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => void act(`def:${s.id}`, () => save({ data: { id: s.id, email: s.email, name: s.name, reply_to: s.reply_to ?? "", is_default: true } }), `${s.email} is now the default`)}><Star className="size-4" />Make default</Button>}
                          <Button size="sm" variant="ghost" onClick={() => setEditing(s)}>Edit</Button>
                          <Button size="sm" variant="ghost" className="text-destructive" aria-label={`Remove ${s.email}`} onClick={() => setConfirmDel({ kind: "sender", s })}><Trash2 className="size-4" /></Button>
                        </div>}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      {editing && <SenderDialog initial={editing} domains={verified.map(d => d.domain)} busy={busy === "sender"} onClose={() => setEditing(null)}
        onSave={async (v) => { if (await act("sender", () => save({ data: v }), editing.id ? "Sender saved" : "Sender added")) setEditing(null); }} />}

      <AlertDialog open={!!confirmDel} onOpenChange={(o) => !o && setConfirmDel(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmDel?.kind === "domain" ? `Remove ${confirmDel.d.domain}?` : `Remove ${confirmDel?.kind === "sender" ? confirmDel.s.email : ""}?`}</AlertDialogTitle>
            <AlertDialogDescription>{confirmDel?.kind === "domain" ? "Its senders are removed too, and newsletters using them stop sending until you choose another sender." : "Newsletters that use this sender will switch to your default sender."}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => { const c = confirmDel; setConfirmDel(null); if (c?.kind === "domain") void act("remove", () => removeDomain({ data: { domain: c.d.domain } }), "Domain removed"); else if (c?.kind === "sender") void act("remove", () => dropSender({ data: { id: c.s.id } }), "Sender removed"); }}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

type SenderInput = { id?: string; email: string; name: string; reply_to: string; is_default: boolean };

function SenderDialog({ initial, domains, busy, onClose, onSave }: { initial: Partial<Sender>; domains: string[]; busy: boolean; onClose: () => void; onSave: (v: SenderInput) => void }) {
  const [local, setLocal] = useState((initial.email ?? "").split("@")[0] ?? "");
  const [dom, setDom] = useState((initial.email ?? "").split("@")[1] || domains[0] || "");
  const [name, setName] = useState(initial.name ?? "");
  const [replyTo, setReplyTo] = useState(initial.reply_to ?? "");
  const [isDefault, setIsDefault] = useState(!!initial.is_default);
  const options = domains.includes(dom) || !dom ? domains : [dom, ...domains];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{initial.id ? "Edit sender" : "Add a sender"}</DialogTitle><DialogDescription>This is who your newsletters come from. The address must be on a verified domain. It doesn't need to be a real mailbox, but replies go to it unless you set a reply-to address.</DialogDescription></DialogHeader>
        <div className="space-y-4">
          <div><Label htmlFor="snd-name">From name</Label><Input id="snd-name" value={name} onChange={e => setName(e.target.value)} placeholder="Padma from RevCapturer" /></div>
          <div>
            <Label htmlFor="snd-local">From address</Label>
            <div className="mt-1 flex items-center gap-1">
              <Input id="snd-local" value={local} onChange={e => setLocal(e.target.value.replace(/[@\s]/g, ""))} placeholder="hello" className="flex-1" />
              <span className="text-muted-foreground">@</span>
              <select aria-label="Domain" value={dom} onChange={e => setDom(e.target.value)} className="h-9 flex-1 rounded-md border border-input bg-background px-2 text-sm">
                {options.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
          </div>
          <div><Label htmlFor="snd-reply">Reply-to address (optional)</Label><Input id="snd-reply" type="email" value={replyTo} onChange={e => setReplyTo(e.target.value.trim())} placeholder="Replies go to the From address" /></div>
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={isDefault} onCheckedChange={v => setIsDefault(v === true)} />Use as the default sender</label>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={busy || !local || !dom} onClick={() => onSave({ ...(initial.id ? { id: initial.id } : {}), email: `${local}@${dom}`.toLowerCase(), name: name.trim(), reply_to: replyTo, is_default: isDefault })}>{busy ? "Saving…" : "Save sender"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
