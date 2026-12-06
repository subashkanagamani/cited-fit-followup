import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Download, Loader2, Plus, QrCode, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Panel, useIntegrations } from "@/components/campaigns/CampaignUi";
import { saveWhatsappAutomation } from "@/lib/whatsapp-broadcast.functions";
import { chatLink, DEFAULT_AUTOMATION, parseAutomation, type WhatsappAutomation } from "@/lib/whatsapp-automation";
import { cn } from "@/lib/utils";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Auto-replies tab: STOP/START, keyword replies and the away message. */
export function WhatsappAutoReplies() {
  const qc = useQueryClient();
  const save = useServerFn(saveWhatsappAutomation);
  const { data: status } = useIntegrations();
  const stored = status?.whatsapp?.config?.["automation"];
  const [a, setA] = useState<WhatsappAutomation>(DEFAULT_AUTOMATION);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setA(parseAutomation(stored)); }, [stored]);
  const set = (patch: Partial<WhatsappAutomation>) => setA(v => ({ ...v, ...patch }));
  const setRule = (i: number, patch: Partial<WhatsappAutomation["rules"][number]>) => set({ rules: a.rules.map((r, j) => j === i ? { ...r, ...patch } : r) });
  const submit = async () => {
    setBusy(true);
    try {
      const clean = { ...a, rules: a.rules.map(r => ({ ...r, keywords: r.keywords.map(k => k.trim()).filter(Boolean) })).filter(r => r.keywords.length && r.reply.trim()) };
      await save({ data: clean });
      toast.success("Automatic replies saved");
      qc.invalidateQueries({ queryKey: ["integrations"] });
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="space-y-5">
        <Panel className="space-y-3 p-5">
          <div className="flex items-start justify-between gap-4"><div><p className="font-semibold">Unsubscribe with STOP</p><p className="text-sm text-muted-foreground">When someone replies STOP (or “unsubscribe”, “stop promotions”), their WhatsApp consent is removed and broadcasts and sequences skip them. START subscribes them again.</p></div><Switch checked={a.optout.enabled} onCheckedChange={v => set({ optout: { ...a.optout, enabled: v } })} /></div>
          {a.optout.enabled && <label className="block space-y-1 text-sm"><span className="text-muted-foreground">Confirmation reply</span><Input maxLength={500} value={a.optout.reply} onChange={e => set({ optout: { ...a.optout, reply: e.target.value } })} /></label>}
        </Panel>

        <Panel className="space-y-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-semibold">Keyword replies</p><p className="text-sm text-muted-foreground">Answer common questions instantly, e.g. “price”, “brochure” or “demo”. The first matching rule replies.</p></div><Button variant="outline" size="sm" disabled={a.rules.length >= 20} onClick={() => set({ rules: [...a.rules, { keywords: [""], reply: "", match: "contains" }] })}><Plus />Add reply</Button></div>
          {a.rules.length === 0 && <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">No keyword replies yet.</p>}
          {a.rules.map((r, i) => (
            <div key={i} className="space-y-2 rounded-lg border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <Select value={r.match} onValueChange={v => setRule(i, { match: v as "exact" | "contains" })}><SelectTrigger className="h-9 w-44" aria-label="How the keyword matches"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="contains">Message contains</SelectItem><SelectItem value="exact">Message is exactly</SelectItem></SelectContent></Select>
                <Input className="h-9 min-w-[180px] flex-1" aria-label="Keywords" placeholder="price, pricing, cost" value={r.keywords.join(", ")} onChange={e => setRule(i, { keywords: e.target.value.split(",").map(k => k.trimStart()).slice(0, 10) })} />
                <Button variant="ghost" size="icon" aria-label="Remove reply" onClick={() => set({ rules: a.rules.filter((_, j) => j !== i) })}><Trash2 className="size-4" /></Button>
              </div>
              <Textarea aria-label="Reply" rows={3} maxLength={1000} placeholder="Our plans start at …" value={r.reply} onChange={e => setRule(i, { reply: e.target.value })} />
            </div>
          ))}
        </Panel>

        <Panel className="space-y-3 p-5">
          <div className="flex items-start justify-between gap-4"><div><p className="font-semibold">Away message</p><p className="text-sm text-muted-foreground">Sent outside working hours, at most once every 12 hours per person, when no keyword reply matched.</p></div><Switch checked={a.away.enabled} onCheckedChange={v => set({ away: { ...a.away, enabled: v } })} /></div>
          {a.away.enabled && <>
            <Textarea aria-label="Away message" rows={3} maxLength={1000} value={a.away.text} onChange={e => set({ away: { ...a.away, text: e.target.value } })} />
            <div className="flex flex-wrap gap-2">{DAYS.map((d, i) => <Button key={d} size="sm" variant={a.away.days.includes(i) ? "default" : "outline"} onClick={() => set({ away: { ...a.away, days: a.away.days.includes(i) ? a.away.days.filter(x => x !== i) : [...a.away.days, i] } })}>{d}</Button>)}</div>
            <div className="grid grid-cols-3 gap-3 text-sm">
              <label className="space-y-1"><span className="text-muted-foreground">Opens at</span><Input type="number" min={0} max={23} value={a.away.start_hour} onChange={e => set({ away: { ...a.away, start_hour: Math.max(0, Math.min(23, Number(e.target.value))) } })} /></label>
              <label className="space-y-1"><span className="text-muted-foreground">Closes at</span><Input type="number" min={1} max={24} value={a.away.end_hour} onChange={e => set({ away: { ...a.away, end_hour: Math.max(1, Math.min(24, Number(e.target.value))) } })} /></label>
              <label className="space-y-1"><span className="text-muted-foreground">Timezone</span><Input value={a.away.tz} onChange={e => set({ away: { ...a.away, tz: e.target.value } })} /></label>
            </div>
          </>}
        </Panel>
        <div className="flex justify-end"><Button disabled={busy || !status?.whatsapp} onClick={submit}>{busy && <Loader2 className="animate-spin" />}Save automatic replies</Button></div>
      </div>
      <Panel className="h-fit space-y-2 p-5 text-sm"><p className="font-semibold">How automatic replies work</p><ul className="list-disc space-y-1.5 pl-4 text-muted-foreground"><li>They only answer a message the person just sent, so they are free-form text within Meta's 24-hour window.</li><li>Every reply shows in the Inbox conversation.</li><li>People marked do-not-contact get no keyword or away replies; STOP always works.</li><li>For anything a rule can't answer, reply from the Inbox.</li></ul></Panel>
    </div>
  );
}

/** Click-to-chat link and QR code that collect WhatsApp opt-ins (people message you first). */
export function WhatsappOptinTools({ phone }: { phone: string }) {
  const [text, setText] = useState("Hi! I'd like to know more.");
  const [showQr, setShowQr] = useState(false);
  const link = chatLink(phone, text);
  const qr = `https://api.qrserver.com/v1/create-qr-code/?size=600x600&margin=12&data=${encodeURIComponent(link)}`;
  const snippet = `<a href="${link}" target="_blank" rel="noopener" style="position:fixed;right:20px;bottom:20px;background:#25D366;color:#fff;padding:12px 18px;border-radius:999px;font:600 15px sans-serif;text-decoration:none;box-shadow:0 4px 14px rgba(0,0,0,.2)">Chat on WhatsApp</a>`;
  const copy = (value: string, what: string) => { void navigator.clipboard.writeText(value).then(() => toast.success(`${what} copied`)); };
  if (!phone) return null;
  return (
    <Panel className="space-y-3 p-5">
      <div><p className="font-semibold">Grow opt-ins</p><p className="text-sm text-muted-foreground">Share this link or QR code on your website, emails, LinkedIn or print. People who message you first can be replied to, and you can record their consent.</p></div>
      <label className="block space-y-1 text-sm"><span className="text-muted-foreground">Prefilled message</span><Input maxLength={200} value={text} onChange={e => setText(e.target.value)} /></label>
      <div className="flex gap-2"><Input readOnly value={link} className="font-mono text-xs" aria-label="Click-to-chat link" /><Button variant="outline" onClick={() => copy(link, "Link")}><Copy />Copy</Button></div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => setShowQr(v => !v)}><QrCode />{showQr ? "Hide QR code" : "Show QR code"}</Button>
        <Button variant="outline" size="sm" onClick={() => copy(snippet, "Website button code")}><Copy />Copy website button</Button>
      </div>
      {showQr && <div className={cn("flex flex-wrap items-end gap-3")}><img src={qr} alt="QR code that opens a WhatsApp chat with your number" className="size-44 rounded-lg border bg-white p-1" /><Button variant="outline" size="sm" asChild><a href={qr} target="_blank" rel="noreferrer" download="whatsapp-qr.png"><Download />Download</a></Button></div>}
    </Panel>
  );
}
