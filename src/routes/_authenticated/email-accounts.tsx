import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { queryOptions, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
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
import { completeMailboxConnect, connectMailboxStart, connectSmtpMailbox, detectMailProvider, disconnectMailbox, listMailboxes, mailProvidersAvailable, sendTestFromMailbox, updateMailbox } from "@/lib/mailboxes.functions";
import { MailboxSetup, mailboxSetupOptions } from '@/components/crm/MailboxSetup';
import { EmailSenderDomain } from "@/components/crm/EmailSenderDomain";
import { supabase } from "@/integrations/supabase/client";
import { sendingOf } from "@/lib/sequence-extras";

const mailboxOptions = queryOptions({queryKey:['mailboxes'],queryFn:()=>listMailboxes()});

export const Route = createFileRoute("/_authenticated/email-accounts")({
  head: () => ({ meta: [{ title: "Email accounts — RevoLogic" }, { name: "description", content: "Connect Gmail, Outlook or any IMAP/SMTP mailbox to send sales sequences from your own inbox." }, { property: "og:title", content: "Email accounts — RevoLogic" }, { property: "og:description", content: "Connect your own mailboxes for 1:1 sales sequences." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  validateSearch: (s: Record<string, unknown>): { tab?: "domains" } => (s["tab"] === "domains" ? { tab: "domains" } : {}),
  component: EmailAccounts,
  loader:({context})=>Promise.all([context.queryClient.ensureQueryData(mailboxOptions),context.queryClient.ensureQueryData(mailboxSetupOptions)]),
});

const PROVIDERS = [
  { id: "GOOGLE" as const, title: "Google", sub: "Gmail / Google Workspace", icon: Mail },
  { id: "OUTLOOK" as const, title: "Microsoft", sub: "Office 365 / Outlook", icon: Mail },
  { id: "MAIL" as const, title: "Other provider", sub: "GoDaddy, Zoho, Titan, Hostinger, any IMAP/SMTP", icon: Server },
];
const LABEL: Record<string, string> = { GOOGLE: "Google", OUTLOOK: "Microsoft", MAIL: "IMAP/SMTP" };

type Mb = Awaited<ReturnType<typeof listMailboxes>>[number];

function EmailAccounts() {
  const { tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  const qc = useQueryClient();
  const start = useServerFn(connectMailboxStart);
  const remove = useServerFn(disconnectMailbox);
  const update = useServerFn(updateMailbox);
  const { data } = useSuspenseQuery(mailboxOptions);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<Mb | null>(null);
  const [q, setQ] = useState("");
  // Which outreach campaigns send from each mailbox (chosen in the campaign's Sending step).
  const { data: usedBy = {} } = useQuery({ queryKey: ["mailbox-campaigns"], queryFn: async () => {
    const { data: rows } = await supabase.from("linkedin_campaigns").select("id,name,status,ai_brief").neq("status", "draft");
    const out: Record<string, string[]> = {};
    for (const c of rows ?? []) for (const id of sendingOf(c.ai_brief).mailboxes ?? []) (out[id] ??= []).push(c.name);
    return out;
  } });
  const today = new Date().toISOString().slice(0, 10);
  const active = data.filter(m => !m.paused && m.status === "ok");
  const stats = [
    ["Connected", data.length], ["Ready to send", active.length], ["Need attention", data.filter(m => m.status !== "ok").length],
    ["Daily capacity", active.reduce((n, m) => n + m.daily_limit, 0)], ["Sent today", data.reduce((n, m) => n + m.sent_today, 0)],
  ] as const;
  const shown = data.filter(m => `${m.email} ${m.name ?? ""}`.toLowerCase().includes(q.toLowerCase()));

  const avail = useServerFn(mailProvidersAvailable);
  const complete = useServerFn(completeMailboxConnect);
  const { data: available } = useQuery({ queryKey: ["mail-providers"], queryFn: () => avail() });
  const [smtpOpen, setSmtpOpen] = useState(false);
  const [smtpPreset, setSmtpPreset] = useState("custom");

  const connect = async (provider: "GOOGLE" | "OUTLOOK" | "MAIL") => {
    if (provider === "MAIL") { setAdding(false); setSmtpOpen(true); return; }
    const connectorId = provider === "GOOGLE" ? "google_mail" : "microsoft_outlook";
    const popup = window.open("", "mail-oauth", "width=600,height=720");
    if (!popup) { toast.error("Popup blocked. Allow popups and try again."); return; }
    setBusy(provider);
    try {
      const { authorizationUrl } = await start({ data: { provider } });
      const done = new Promise<string | null>((resolve, reject) => {
        const poll = window.setInterval(() => { if (popup.closed) { cleanup(); reject(new Error("The sign-in window was closed before finishing.")); } }, 500);
        const onMsg = (ev: MessageEvent) => {
          const t = ev.data?.type;
          if (ev.origin !== window.location.origin || ev.source !== popup || ev.data?.connectorId !== connectorId || (t !== "appUserConnectorOAuthComplete" && t !== "appUserConnectorOAuthFailed")) return;
          cleanup();
          if (t === "appUserConnectorOAuthComplete") resolve(typeof ev.data?.code === "string" ? ev.data.code : null);
          else reject(new Error("Sign-in failed. Please try again."));
        };
        const cleanup = () => { window.removeEventListener("message", onMsg); window.clearInterval(poll); };
        window.addEventListener("message", onMsg);
      });
      popup.location.href = authorizationUrl;
      const code = await done;
      if (!code) throw new Error("Sign-in finished but offline access is off, so the account can't send on its own.");
      const r = await complete({ data: { code } });
      toast.success(r.reconnected ? `Reconnected ${r.email}` : `Connected ${r.email}`);
      setAdding(false);
      qc.invalidateQueries({ queryKey: ["mailboxes"] });
    } catch (e) { popup.close(); toast.error((e as Error).message); }
    finally { setBusy(null); }
  };

  const tabs = <nav className="page-tabs" aria-label="Email sending">
    <button type="button" aria-pressed={tab !== "domains"} onClick={() => void navigate({ search: {} })}>Mailboxes · sequences</button>
    <button type="button" aria-pressed={tab === "domains"} onClick={() => void navigate({ search: { tab: "domains" } })}>Domains & senders · newsletters</button>
  </nav>;
  if (tab === "domains") return (
    <div className="space-y-6">
      <PageHeader title="Email sending" subtitle="Sequences send 1:1 from your connected mailboxes. Newsletters and bulk emails send from a verified domain, like Brevo or Mailchimp." tabs={tabs} />
      <EmailSenderDomain />
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Email sending" subtitle="Inboxes your outreach sequences send 1:1 emails from. Campaigns spread emails across the mailboxes you pick in their Sending step." tabs={tabs}><Button onClick={() => setAdding(true)}><Plus className="size-4" />Connect mailbox</Button></PageHeader>
      {!!data.length && <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">{stats.map(([label, value]) => <div key={label} className="rounded-xl border bg-card p-4"><p className="text-xs text-muted-foreground">{label}</p><p className={`mt-1 text-2xl font-semibold tabular-nums ${label === "Need attention" && value ? "text-destructive" : ""}`}>{value.toLocaleString("en-IN")}</p></div>)}</div>}
      {data.length > 3 && <Input className="max-w-sm" placeholder="Search mailboxes" aria-label="Search mailboxes" value={q} onChange={e => setQ(e.target.value)} />}
      {!!data.length && <MailboxSetup accounts={data} />}

      {data.length === 0 ? (
        <div className="rounded-xl border bg-card p-10 text-center">
          <Mail className="mx-auto size-10 text-primary" />
          <h2 className="mt-3 font-semibold">No mailboxes yet</h2>
          <p className="mt-1 text-sm text-muted-foreground">Connect Gmail, Outlook or any email provider to start sending sequences.</p>
          <Button className="mt-4" onClick={() => setAdding(true)}><Plus className="size-4" />Connect mailbox</Button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          {shown.map((m) => (
            <div key={m.id} className="flex flex-wrap items-center gap-4 border-b p-4 last:border-b-0">
              <span className="grid size-10 place-items-center rounded-lg bg-accent text-primary">{m.provider === "MAIL" ? <Server className="size-5" /> : <Mail className="size-5" />}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{m.email}</p>
                <p className="text-xs text-muted-foreground">{LABEL[m.provider] ?? m.provider}{m.name ? ` · ${m.name}` : ""}{m.provider === "MAIL" ? " · replies checked by hand" : " · replies detected automatically"}</p>
                {m.last_error && <p className="mt-0.5 truncate text-xs text-destructive">{m.last_error}</p>}
              </div>
              <div className="w-40 text-xs text-muted-foreground" title={(usedBy[m.id] ?? []).join(", ")}>{usedBy[m.id]?.length ? `Used in ${usedBy[m.id]!.length} ${usedBy[m.id]!.length === 1 ? "campaign" : "campaigns"}` : "Not used in a campaign"}</div>
              <div className="w-40">
                <p className="mb-1 text-xs text-muted-foreground">{m.sent_day === today ? m.sent_today : 0} / {m.daily_limit} sent today</p>
                <Progress value={((m.sent_day === today ? m.sent_today : 0) / m.daily_limit) * 100} />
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
          <DialogHeader><DialogTitle>Connect a mailbox</DialogTitle><DialogDescription>Pick where your email is hosted. Custom-domain email (GoDaddy, Zoho, Titan, Hostinger and others) connects with your normal mailbox password under Other provider.</DialogDescription></DialogHeader>
          <div className="grid gap-3 sm:grid-cols-3">
            {PROVIDERS.map((p) => (
              <Button variant="outline" key={p.id} disabled={!!busy} onClick={() => { if (p.id !== "MAIL" && available && !available[p.id]) { setAdding(false); setSmtpPreset(p.id === "GOOGLE" ? "gmail" : "outlook"); setSmtpOpen(true); return; } if (p.id === "MAIL") setSmtpPreset("custom"); void connect(p.id); }} className="h-auto whitespace-normal flex-col gap-2 rounded-lg p-6 text-center">
                <span className="grid size-12 place-items-center rounded-full bg-accent text-primary"><p.icon className="size-6" /></span>
                <span className="font-semibold">{p.title}</span>
                <span className="text-xs text-muted-foreground">{busy === p.id ? "Waiting for sign-in…" : p.sub}</span>
                {available && !available[p.id] && p.id !== "MAIL" && <Badge variant="secondary" className="text-[10px]">{p.id === "GOOGLE" ? "With app password" : "With password"}</Badge>}
              </Button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
      <MailboxSettings mb={editing} onClose={() => setEditing(null)} />
      <SmtpDialog open={smtpOpen} initial={smtpPreset} onClose={() => setSmtpOpen(false)} />
    </div>
  );
}

function MailboxSettings({ mb, onClose }: { mb: Mb | null; onClose: () => void }) {
  const qc = useQueryClient();
  const update = useServerFn(updateMailbox);
  const test = useServerFn(sendTestFromMailbox);
  const [f, setF] = useState({ name: "", daily_limit: 25, min_gap_minutes: 3, signature: "" });
  const [to, setTo] = useState("");
  const [testBusy, setTestBusy] = useState(false);
  const [testKey, setTestKey] = useState<string | null>(null);
  useEffect(() => { if (mb) setF({ name: mb.name, daily_limit: mb.daily_limit, min_gap_minutes: mb.min_gap_minutes, signature: mb.signature }); }, [mb]);
  if (!mb) return null;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader><DialogTitle>{mb.email}</DialogTitle><DialogDescription>New cold-outreach mailboxes default to 25 sends per day.</DialogDescription></DialogHeader>
        <div className="space-y-4">
          <div><Label>Sender name</Label><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Your name" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Daily sending limit</Label><Input type="number" min={1} max={500} value={f.daily_limit} onChange={(e) => setF({ ...f, daily_limit: Number(e.target.value) })} /></div>
            <div><Label>Minimum wait between emails (min)</Label><Input type="number" min={1} max={120} value={f.min_gap_minutes} onChange={(e) => setF({ ...f, min_gap_minutes: Number(e.target.value) })} /></div>
          </div>
          <div><Label>Signature</Label><Textarea rows={4} value={f.signature} onChange={(e) => setF({ ...f, signature: e.target.value })} placeholder={"Best,\nYour name\nCompany"} /></div>
          <div className="rounded-lg border p-3">
            <Label>Send a test to your own sign-in address</Label>
            <div className="mt-2 flex gap-2"><Input type="email" placeholder="you@example.com" value={to} onChange={(e) => setTo(e.target.value)} /><Button variant="outline" disabled={!to || testBusy || !!testKey} onClick={async () => { const key = crypto.randomUUID(); setTestKey(key); setTestBusy(true); try { await test({ data: { id: mb.id, to, key } }); toast.success("Test email sent"); } catch (e) { toast.error((e as Error).message); } finally { setTestBusy(false); } }}><Send className="size-4" />Send</Button></div>
          </div>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={async () => { try { await update({ data: { id: mb.id, ...f } }); toast.success("Saved"); qc.invalidateQueries({ queryKey: ["mailboxes"] }); onClose(); } catch (e) { toast.error((e as Error).message); } }}>Save</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// IMAP lets RevoLogic see replies so sequences stop for anyone who answers (like Instantly's app-password connect).
// Hosts per provider, like Instantly's "most popular IMAP and SMTP hostnames". `pw` says which password the provider accepts:
// "normal" = the usual mailbox password, "app" = only an app password works, "either" = normal unless 2-step verification is on.
type Preset = { id: string; label: string; host: string; port: number; imap: string; pw: "normal" | "app" | "either"; help: string };
const PRESETS: Preset[] = [
  { id: "godaddy", label: "GoDaddy email", host: "smtpout.secureserver.net", port: 465, imap: "imap.secureserver.net", pw: "normal", help: "Use the same email and password you sign in to GoDaddy webmail with. No app password is needed." },
  { id: "outlook", label: "Microsoft 365 / Outlook", host: "smtp.office365.com", port: 587, imap: "outlook.office365.com", pw: "either", help: "Use your Microsoft password. If two-step verification is on, create an app password instead. Your admin must allow Authenticated SMTP for this mailbox (Microsoft 365 admin center → Users → Mail → Manage email apps). Microsoft 365 bought from GoDaddy: Email & Office Dashboard → Manage → Advanced settings → turn on SMTP Authentication." },
  { id: "gmail", label: "Gmail / Google Workspace", host: "smtp.gmail.com", port: 465, imap: "imap.gmail.com", pw: "app", help: "Google doesn't accept your normal password from other apps. Turn on 2-Step Verification, then create an app password at myaccount.google.com/apppasswords and paste the 16 letters here." },
  { id: "zoho", label: "Zoho Mail", host: "smtp.zoho.com", port: 465, imap: "imap.zoho.com", pw: "either", help: "Use your Zoho password. If two-factor sign-in is on, create an app-specific password in Zoho Accounts → Security. Make sure IMAP access is on in Zoho Mail settings." },
  { id: "zoho_in", label: "Zoho Mail (India)", host: "smtp.zoho.in", port: 465, imap: "imap.zoho.in", pw: "either", help: "For accounts on zoho.in. Use your Zoho password, or an app-specific password if two-factor sign-in is on. Make sure IMAP access is on in Zoho Mail settings." },
  { id: "titan", label: "Titan", host: "smtp.titan.email", port: 465, imap: "imap.titan.email", pw: "normal", help: "Use your Titan mailbox password (the one you use for Titan webmail)." },
  { id: "hostinger", label: "Hostinger", host: "smtp.hostinger.com", port: 465, imap: "imap.hostinger.com", pw: "normal", help: "Use your Hostinger mailbox password (the one you use for Hostinger webmail)." },
  { id: "yahoo", label: "Yahoo Mail", host: "smtp.mail.yahoo.com", port: 465, imap: "imap.mail.yahoo.com", pw: "app", help: "Yahoo needs an app password: Account info → Account security → Generate app password." },
  { id: "custom", label: "Other provider", host: "", port: 465, imap: "", pw: "either", help: "Use your normal mailbox password. Find the SMTP and IMAP servers in your provider's help pages or your webmail settings (SMTP is usually port 465 or 587, IMAP port 993)." },
];
const PW_LABEL = { normal: "Password", app: "App password", either: "Password" } as const;

function SmtpDialog({ open, onClose, initial = "custom" }: { open: boolean; onClose: () => void; initial?: string }) {
  const qc = useQueryClient();
  const save = useServerFn(connectSmtpMailbox);
  const detect = useServerFn(detectMailProvider);
  const presetOf = (id: string) => PRESETS.find(p => p.id === id) ?? PRESETS[PRESETS.length - 1]!;
  const [preset, setPreset] = useState<Preset>(presetOf(initial));
  const [f, setF] = useState({ email: "", name: "", host: preset.host, port: preset.port, imapHost: preset.imap, username: "", password: "" });
  const [detected, setDetected] = useState<string | null>(null);
  const [showServers, setShowServers] = useState(false);
  const [chosen, setChosen] = useState(false);
  useEffect(() => { if (open) { const p = presetOf(initial); setPreset(p); setDetected(null); setChosen(initial !== "custom"); setShowServers(false); setF(v => ({ ...v, host: p.host, port: p.port, imapHost: p.imap })); } }, [open, initial]);
  const [busy, setBusy] = useState(false);
  const pick = (id: string, fromDetect = false) => { const p = presetOf(id); setPreset(p); if (!fromDetect) { setChosen(true); setDetected(null); } setF(v => ({ ...v, host: p.host, port: p.port, imapHost: p.imap })); if (p.id === "custom") setShowServers(true); };
  const autoDetect = async () => {
    if (chosen || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email)) return;
    try { const r = await detect({ data: { email: f.email } }); if (r.provider !== "custom") { pick(r.provider, true); setDetected(presetOf(r.provider).label); } else { setDetected(null); setShowServers(true); } } catch { /* keep manual entry */ }
  };
  const submit = async () => {
    setBusy(true);
    try { const { imapHost, ...rest } = f; const r = await save({ data: { ...rest, username: f.username || f.email, password: f.password.replace(/\s+/g, preset.pw === "app" ? "" : " ").trim(), ...(imapHost ? { imapHost } : {}) } }); toast.success(`Connected ${r.email}`); qc.invalidateQueries({ queryKey: ["mailboxes"] }); onClose(); }
    catch (e) { toast.error((e as Error).message, { duration: 15000 }); } finally { setBusy(false); }
  };
  const servers = showServers || !f.host;
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader><DialogTitle>Connect {preset.id === "custom" ? "a mailbox" : preset.label}</DialogTitle><DialogDescription>We sign in once to check sending and reply reading, then store the password encrypted. Most providers take your normal mailbox password; we tell you when an app password is needed.</DialogDescription></DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div><Label htmlFor="mb-email">Email address</Label><Input id="mb-email" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value.trim() })} onBlur={() => void autoDetect()} placeholder="you@company.com" /></div>
            <div><Label htmlFor="mb-name">Sender name</Label><Input id="mb-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Your name" /></div>
          </div>
          <div>
            <Label htmlFor="mb-provider">Email provider</Label>
            <select id="mb-provider" value={preset.id} onChange={(e) => pick(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-input bg-background px-3 text-sm">
              {PRESETS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
            {detected && <p className="mt-1 text-xs text-muted-foreground">Detected from your domain: {detected}. Change it if that's wrong.</p>}
          </div>
          <div className="rounded-lg bg-accent p-3 text-xs leading-relaxed">
            <p className="font-medium">{preset.pw === "app" ? "This provider needs an app password" : preset.pw === "normal" ? "Use your normal mailbox password" : "Use your normal mailbox password"}</p>
            <p className="mt-1">{preset.help}</p>
          </div>
          <div><Label htmlFor="mb-pass">{PW_LABEL[preset.pw]}</Label><Input id="mb-pass" type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} placeholder={preset.pw === "app" ? "16-letter app password" : "Your mailbox password"} /></div>
          {servers ? (
            <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
              <div><Label htmlFor="mb-smtp">SMTP server</Label><Input id="mb-smtp" value={f.host} onChange={(e) => setF({ ...f, host: e.target.value.trim() })} placeholder="smtp.example.com" /></div>
              <div><Label htmlFor="mb-port">Port</Label><Input id="mb-port" type="number" value={f.port} onChange={(e) => setF({ ...f, port: Number(e.target.value) })} /></div>
              <div className="sm:col-span-2"><Label htmlFor="mb-imap">IMAP server (to see replies)</Label><Input id="mb-imap" value={f.imapHost} onChange={(e) => setF({ ...f, imapHost: e.target.value.trim() })} placeholder="imap.example.com" /></div>
              <div className="sm:col-span-2"><Label htmlFor="mb-user">Username</Label><Input id="mb-user" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} placeholder="Usually your email address" /></div>
            </div>
          ) : (
            <button type="button" className="text-xs text-primary underline-offset-2 hover:underline" onClick={() => setShowServers(true)}>Server settings: {f.host}:{f.port}{f.imapHost ? ` · ${f.imapHost}` : ""} (edit)</button>
          )}
          <p className="text-xs text-muted-foreground">{f.imapHost ? "Replies are checked over IMAP, so a lead's sequence stops as soon as they answer." : "Without an IMAP server, replies can't be detected and follow-ups pause for review."}</p>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={busy || !f.email || !f.host || !f.password} onClick={submit}>{busy ? "Checking…" : "Connect"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
