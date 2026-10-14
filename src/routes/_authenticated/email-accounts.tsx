import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Mail, Plus, Server, Settings2, Trash2, Send, Pause, Play } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/crm/PageHeader";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { connectMailboxStart, disconnectMailbox, listMailboxes, sendTestFromMailbox, updateMailbox } from "@/lib/mailboxes.functions";

export const Route = createFileRoute("/_authenticated/email-accounts")({
  head: () => ({ meta: [{ title: "Email accounts — RevoLogic" }, { name: "description", content: "Connect Gmail, Outlook or any IMAP/SMTP mailbox to send sales sequences from your own inbox." }, { property: "og:title", content: "Email accounts — RevoLogic" }, { property: "og:description", content: "Connect your own mailboxes for 1:1 sales sequences." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: EmailAccounts,
});

const PROVIDERS = [
  { id: "GOOGLE" as const, title: "Google", sub: "Gmail / Google Workspace", icon: Mail },
  { id: "OUTLOOK" as const, title: "Microsoft", sub: "Office 365 / Outlook", icon: Mail },
  { id: "MAIL" as const, title: "Any provider", sub: "IMAP / SMTP", icon: Server },
];
const LABEL: Record<string, string> = { GOOGLE: "Google", OUTLOOK: "Microsoft", MAIL: "IMAP/SMTP" };

type Mb = Awaited<ReturnType<typeof listMailboxes>>[number];

function EmailAccounts() {
  const qc = useQueryClient();
  const list = useServerFn(listMailboxes);
  const start = useServerFn(connectMailboxStart);
  const remove = useServerFn(disconnectMailbox);
  const update = useServerFn(updateMailbox);
  const { data = [], isLoading } = useQuery({ queryKey: ["mailboxes"], queryFn: () => list() });
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<Mb | null>(null);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get("connected")) { toast.success("Email account connected"); qc.invalidateQueries({ queryKey: ["mailboxes"] }); }
    if (p.get("error")) toast.error("The email account wasn't connected. Please try again.");
    if (p.size) window.history.replaceState({}, "", "/email-accounts");
  }, [qc]);

  const connect = async (provider: "GOOGLE" | "OUTLOOK" | "MAIL") => {
    setBusy(provider);
    try { window.location.href = (await start({ data: { provider } })).url; }
    catch (e) { toast.error((e as Error).message); setBusy(null); }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageHeader title="Email accounts" />
        <Button onClick={() => setAdding(true)}><Plus className="size-4" />Add new</Button>
      </div>
      <p className="text-sm text-muted-foreground">Connect your own mailbox. Sales sequence emails are sent 1:1 from it, appear in your Sent folder, and stop automatically when someone replies.</p>

      {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : data.length === 0 ? (
        <div className="rounded-xl border bg-card p-10 text-center">
          <Mail className="mx-auto size-10 text-primary" />
          <h2 className="mt-3 font-semibold">No email accounts yet</h2>
          <p className="mt-1 text-sm text-muted-foreground">Connect Gmail, Outlook or any email provider to start sending sequences.</p>
          <Button className="mt-4" onClick={() => setAdding(true)}><Plus className="size-4" />Add email account</Button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          {data.map((m) => (
            <div key={m.id} className="flex flex-wrap items-center gap-4 border-b p-4 last:border-b-0">
              <span className="grid size-10 place-items-center rounded-lg bg-accent text-primary">{m.provider === "MAIL" ? <Server className="size-5" /> : <Mail className="size-5" />}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{m.email}</p>
                <p className="text-xs text-muted-foreground">{LABEL[m.provider] ?? m.provider}{m.name ? ` · ${m.name}` : ""}{m.last_error ? ` · ${m.last_error}` : ""}</p>
              </div>
              <div className="w-40">
                <p className="mb-1 text-xs text-muted-foreground">{m.sent_today} / {m.daily_limit} sent today</p>
                <Progress value={(m.sent_today / m.daily_limit) * 100} />
              </div>
              <Badge variant={m.paused ? "secondary" : m.status === "ok" ? "success" : "destructive"}>{m.paused ? "Paused" : m.status === "ok" ? "Active" : "Needs reconnect"}</Badge>
              <div className="flex gap-1">
                <Button size="icon" variant="ghost" aria-label={m.paused ? "Resume" : "Pause"} onClick={async () => { await update({ data: { id: m.id, paused: !m.paused } }); qc.invalidateQueries({ queryKey: ["mailboxes"] }); }}>{m.paused ? <Play className="size-4" /> : <Pause className="size-4" />}</Button>
                <Button size="icon" variant="ghost" aria-label="Settings" onClick={() => setEditing(m)}><Settings2 className="size-4" /></Button>
                <Button size="icon" variant="ghost" aria-label="Remove" onClick={async () => { if (!confirm(`Remove ${m.email}? Sequences using it will pause.`)) return; try { await remove({ data: { id: m.id } }); toast.success("Removed"); qc.invalidateQueries({ queryKey: ["mailboxes"] }); } catch (e) { toast.error((e as Error).message); } }}><Trash2 className="size-4" /></Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>Connect a new email account</DialogTitle><DialogDescription>Pick your email provider. You'll sign in securely — we never see your password.</DialogDescription></DialogHeader>
          <div className="grid gap-3 sm:grid-cols-3">
            {PROVIDERS.map((p) => (
              <button key={p.id} disabled={!!busy} onClick={() => connect(p.id)} className="flex flex-col items-center gap-2 rounded-xl border bg-card p-6 text-center transition hover:border-primary disabled:opacity-60">
                <span className="grid size-12 place-items-center rounded-full bg-accent text-primary"><p.icon className="size-6" /></span>
                <span className="font-semibold">{p.title}</span>
                <span className="text-xs text-muted-foreground">{busy === p.id ? "Opening…" : p.sub}</span>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
      <MailboxSettings mb={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

function MailboxSettings({ mb, onClose }: { mb: Mb | null; onClose: () => void }) {
  const qc = useQueryClient();
  const update = useServerFn(updateMailbox);
  const test = useServerFn(sendTestFromMailbox);
  const [f, setF] = useState({ name: "", daily_limit: 40, min_gap_minutes: 3, signature: "" });
  const [to, setTo] = useState("");
  useEffect(() => { if (mb) setF({ name: mb.name, daily_limit: mb.daily_limit, min_gap_minutes: mb.min_gap_minutes, signature: mb.signature }); }, [mb]);
  if (!mb) return null;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader><DialogTitle>{mb.email}</DialogTitle><DialogDescription>Sending limits keep your mailbox safe. New mailboxes should start around 20–40 a day.</DialogDescription></DialogHeader>
        <div className="space-y-4">
          <div><Label>Sender name</Label><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Your name" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Daily sending limit</Label><Input type="number" min={1} max={500} value={f.daily_limit} onChange={(e) => setF({ ...f, daily_limit: Number(e.target.value) })} /></div>
            <div><Label>Minimum wait between emails (min)</Label><Input type="number" min={1} max={120} value={f.min_gap_minutes} onChange={(e) => setF({ ...f, min_gap_minutes: Number(e.target.value) })} /></div>
          </div>
          <div><Label>Signature</Label><Textarea rows={4} value={f.signature} onChange={(e) => setF({ ...f, signature: e.target.value })} placeholder={"Best,\nYour name\nCompany"} /></div>
          <div className="rounded-lg border p-3">
            <Label>Send a test email</Label>
            <div className="mt-2 flex gap-2"><Input type="email" placeholder="you@example.com" value={to} onChange={(e) => setTo(e.target.value)} /><Button variant="outline" disabled={!to} onClick={async () => { try { await test({ data: { id: mb.id, to } }); toast.success("Test email sent"); } catch (e) { toast.error((e as Error).message); } }}><Send className="size-4" />Send</Button></div>
          </div>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={async () => { try { await update({ data: { id: mb.id, ...f } }); toast.success("Saved"); qc.invalidateQueries({ queryKey: ["mailboxes"] }); onClose(); } catch (e) { toast.error((e as Error).message); } }}>Save</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
