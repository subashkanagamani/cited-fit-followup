import { useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Bold, Braces, Check, ExternalLink, FileText, Image as ImageIcon, Italic, Loader2, Phone, Plus, Reply, Strikethrough, Type, Video, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FocusBar, Panel } from "@/components/campaigns/CampaignUi";
import { LANGUAGES, PhonePreview, fillVars, useWaAccount, useWaTemplates, type WaButton } from "@/components/campaigns/WhatsappUi";
import { submitWhatsappTemplate } from "@/lib/whatsapp-broadcast.functions";
import { TEMPLATE_LIBRARY } from "@/lib/whatsapp-library";
import { pageHead } from "@/lib/page-head";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/whatsapp/templates/$templateId")({
  validateSearch: (s: Record<string, unknown>): { from?: string; library?: string } => ({ ...(typeof s["from"] === "string" ? { from: s["from"] } : {}), ...(typeof s["library"] === "string" ? { library: s["library"] } : {}) }),
  head: () => pageHead("New WhatsApp template", "Write a WhatsApp message template and submit it to Meta for review."),
  component: TemplateBuilder,
});

type Category = "MARKETING" | "UTILITY" | "AUTHENTICATION";
type Btn = { type: "URL" | "QUICK_REPLY" | "PHONE_NUMBER"; text: string; url: string; phone: string };
const DRAFT_KEY = "revologic.wa-template-draft";

function TemplateBuilder() {
  const { from, library } = Route.useSearch();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const submit = useServerFn(submitWhatsappTemplate);
  const { data: account } = useWaAccount();
  const { data: templates = [] } = useWaTemplates(!!from);
  const [name, setName] = useState("");
  const [language, setLanguage] = useState("en");
  const [category, setCategory] = useState<Category>("MARKETING");
  const [headerType, setHeaderType] = useState<"none" | "text">("none");
  const [headerText, setHeaderText] = useState("");
  const [body, setBody] = useState("");
  const [samples, setSamples] = useState<string[]>([]);
  const [footer, setFooter] = useState("Reply STOP to unsubscribe");
  const [buttons, setButtons] = useState<Btn[]>([]);
  const [busy, setBusy] = useState(false);

  // Start from a copied template, or from the draft saved on this device.
  useEffect(() => {
    const lib = library ? TEMPLATE_LIBRARY.find(t => t.id === library) : undefined;
    if (lib) {
      setName(lib.name); setLanguage("en"); setCategory(lib.category); setHeaderType("none"); setHeaderText("");
      setBody(lib.body); setSamples(lib.samples); setFooter(lib.footer ?? "");
      setButtons((lib.buttons ?? []).map(b => ({ type: b.type, text: b.text, url: b.url ?? "", phone: b.phone ?? "" })));
      return;
    }
    if (from) {
      const [n, l] = from.split("|");
      const t = templates.find(x => x.name === n && x.language === l);
      if (!t) return;
      setName(`${t.name}_v2`.slice(0, 512)); setLanguage(t.language); setCategory((["MARKETING", "UTILITY", "AUTHENTICATION"].includes(t.category) ? t.category : "MARKETING") as Category);
      setBody(t.body); setFooter(t.footer || ""); if (t.header?.format === "TEXT") { setHeaderType("text"); setHeaderText(t.header.text ?? ""); }
      setButtons(t.buttons.map(b => ({ type: (b.type === "URL" || b.type === "PHONE_NUMBER" ? b.type : "QUICK_REPLY") as Btn["type"], text: b.text, url: b.url ?? "", phone: b.phone_number ?? "" })));
      return;
    }
    try { const d = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? "null"); if (d) { setName(d.name ?? ""); setLanguage(d.language ?? "en"); setCategory(d.category ?? "MARKETING"); setHeaderType(d.headerType ?? "none"); setHeaderText(d.headerText ?? ""); setBody(d.body ?? ""); setSamples(d.samples ?? []); setFooter(d.footer ?? ""); setButtons(d.buttons ?? []); } } catch { /* no saved draft */ }
  }, [from, library, templates]);

  const vars = useMemo(() => [...new Set([...body.matchAll(/\{\{(\d+)\}\}/g)].map(m => Number(m[1])))].sort((a, b) => a - b), [body]);
  const nameOk = /^[a-z0-9_]{1,512}$/.test(name);
  const checks = [
    { ok: nameOk, label: "Name uses lowercase letters, numbers and underscores" },
    { ok: !!body.trim() && !/^\s*\{\{\d+\}\}|\{\{\d+\}\}[\s.!?]*$/.test(body), label: "Message does not start or end with a variable" },
    { ok: vars.every((v, i) => v === i + 1), label: "Variables are numbered in order: {{1}}, {{2}}…" },
    { ok: vars.length === 0 || vars.every((_, i) => !!samples[i]?.trim()), label: "Every variable has a sample value" },
    ...(category === "MARKETING" ? [{ ok: /stop|unsubscribe|opt.?out/i.test(`${footer} ${body}`) || buttons.some(b => /stop|not interested|unsubscribe/i.test(b.text)), label: "Opt-out text included for marketing" }] : []),
    { ok: buttons.every(b => b.text.trim() && (b.type !== "URL" || /^https?:\/\/.+\..+/.test(b.url)) && (b.type !== "PHONE_NUMBER" || /^\+?\d{8,15}$/.test(b.phone))), label: "Buttons have a label and a working link or number" },
  ];
  const ready = checks.every(c => c.ok) && body.trim().length > 0;

  const wrap = (mark: string) => setBody(b => `${b}${mark}text${mark}`);
  const addVar = () => setBody(b => `${b}{{${(vars.at(-1) ?? 0) + 1}}}`);
  const saveDraft = () => { localStorage.setItem(DRAFT_KEY, JSON.stringify({ name, language, category, headerType, headerText, body, samples, footer, buttons })); toast.success("Draft saved on this device"); };
  const send = async () => {
    setBusy(true);
    try {
      await submit({ data: { name, language, category, headerText: headerType === "text" ? headerText : "", body, examples: vars.map((_, i) => samples[i]!.trim()), footer, buttons: buttons.map(b => b.type === "URL" ? { type: "URL" as const, text: b.text.trim(), url: b.url.trim() } : b.type === "PHONE_NUMBER" ? { type: "PHONE_NUMBER" as const, text: b.text.trim(), phone: b.phone.trim() } : { type: "QUICK_REPLY" as const, text: b.text.trim() }) } });
      localStorage.removeItem(DRAFT_KEY);
      toast.success("Submitted to Meta. Review usually takes minutes, sometimes up to a day.");
      qc.invalidateQueries({ queryKey: ["wa-templates"] });
      navigate({ to: "/whatsapp", search: { tab: "templates" } });
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const previewButtons: WaButton[] = buttons.map(b => ({ type: b.type, text: b.text }));

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <FocusBar back={{ to: "/whatsapp", search: { tab: "templates" } }} eyebrow="WhatsApp / Templates" title="New template">
        <Button variant="outline" onClick={saveDraft}>Save draft</Button>
        <Button disabled={!ready || busy} onClick={send}>{busy ? <Loader2 className="animate-spin" /> : <Check />}Submit to Meta for review</Button>
      </FocusBar>
      <div className="grid flex-1 gap-6 p-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <Panel className="space-y-4 p-5">
            <p className="font-bold">Basics</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5"><Label htmlFor="tname">Template name</Label><Input id="tname" value={name} onChange={e => setName(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_"))} placeholder="dec_seo_audit_offer" /><p className="text-xs text-muted-foreground">Lowercase letters and underscores only</p></div>
              <div className="space-y-1.5"><Label>Language</Label><Select value={language} onValueChange={setLanguage}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{LANGUAGES.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select></div>
            </div>
            <div role="radiogroup" aria-label="Category" className="grid gap-2 sm:grid-cols-3">
              {([["MARKETING", "Marketing", "Offers, news, invites"], ["UTILITY", "Utility", "Updates about an order or booking"], ["AUTHENTICATION", "Authentication", "One-time passwords"]] as const).map(([v, t, d]) => <button key={v} type="button" role="radio" aria-checked={category === v} onClick={() => setCategory(v)} className={cn("rounded-lg border p-3 text-left", category === v ? "border-primary bg-accent ring-1 ring-primary" : "hover:bg-muted/50")}><p className="text-sm font-semibold">{t}</p><p className="text-xs text-muted-foreground">{d}</p></button>)}
            </div>
          </Panel>
          <Panel className="space-y-3 p-5">
            <div className="flex items-center justify-between"><p className="font-bold">Header <span className="text-xs font-normal text-muted-foreground">Optional</span></p><p className="text-xs text-muted-foreground">Text shows above the message</p></div>
            <div className="flex flex-wrap gap-2">
              {([["none", "None", X], ["text", "Text", Type]] as const).map(([v, l, Icon]) => <button key={v} type="button" aria-pressed={headerType === v} onClick={() => setHeaderType(v)} className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm", headerType === v ? "border-primary bg-accent font-semibold text-primary" : "hover:bg-muted")}><Icon className="size-3.5" />{l}</button>)}
              {([["Image", ImageIcon], ["Video", Video], ["Document", FileText]] as const).map(([l, Icon]) => <span key={l} title="Media headers need a sample file uploaded to Meta — add them in Meta WhatsApp Manager for now" className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm text-muted-foreground opacity-60"><Icon className="size-3.5" />{l}</span>)}
            </div>
            {headerType === "text" && <Input value={headerText} maxLength={60} onChange={e => setHeaderText(e.target.value)} placeholder="Free SEO & AI-search audit" />}
          </Panel>
          <Panel className="space-y-3 p-5">
            <div className="flex items-center justify-between"><p className="font-bold">Body</p><span className="text-xs text-muted-foreground">{body.length} / 1024 characters</span></div>
            <Textarea rows={5} maxLength={1024} value={body} onChange={e => setBody(e.target.value)} placeholder={"Hi {{1}}, Google and AI search tools like ChatGPT now decide who gets found. This December we are offering a free SEO & AI-search audit for {{2}}. Reply YES or tap below to book a 15-minute call."} />
            <div className="flex items-center gap-1">
              <Button type="button" size="icon" variant="ghost" className="size-7" aria-label="Bold" onClick={() => wrap("*")}><Bold className="size-3.5" /></Button>
              <Button type="button" size="icon" variant="ghost" className="size-7" aria-label="Italic" onClick={() => wrap("_")}><Italic className="size-3.5" /></Button>
              <Button type="button" size="icon" variant="ghost" className="size-7" aria-label="Strikethrough" onClick={() => wrap("~")}><Strikethrough className="size-3.5" /></Button>
              <Button type="button" size="sm" variant="ghost" className="h-7 text-primary" onClick={addVar}><Braces className="size-3.5" />Add variable</Button>
            </div>
            {vars.length > 0 && <div className="rounded-lg bg-muted/60 p-3"><p className="mb-2 text-xs text-muted-foreground">Sample values · Meta needs an example for every variable</p><div className="grid gap-2 sm:grid-cols-2">{vars.map((v, i) => <div key={v} className="flex items-center gap-2"><span className="w-10 shrink-0 font-mono text-xs font-semibold text-primary">{`{{${v}}}`}</span><Input value={samples[i] ?? ""} onChange={e => setSamples(s => vars.map((_, j) => (j === i ? e.target.value : s[j] ?? "")))} placeholder={i === 0 ? "Kaustav" : "WebFino Finance"} /></div>)}</div></div>}
          </Panel>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel className="space-y-2 p-5"><p className="font-bold">Footer</p><Input value={footer} maxLength={60} onChange={e => setFooter(e.target.value)} placeholder="Reply STOP to unsubscribe" /></Panel>
            <Panel className="space-y-2 p-5">
              <p className="font-bold">Buttons</p>
              {buttons.map((b, i) => <div key={i} className="space-y-2 rounded-lg border p-2.5">
                <div className="flex items-center gap-2"><Select value={b.type} onValueChange={v => setButtons(bs => bs.map((x, j) => j === i ? { ...x, type: v as Btn["type"] } : x))}><SelectTrigger className="h-8 w-40"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="URL">Visit website</SelectItem><SelectItem value="QUICK_REPLY">Quick reply</SelectItem><SelectItem value="PHONE_NUMBER">Call phone</SelectItem></SelectContent></Select>
                  <Input className="h-8" maxLength={25} value={b.text} onChange={e => setButtons(bs => bs.map((x, j) => j === i ? { ...x, text: e.target.value } : x))} placeholder={b.type === "QUICK_REPLY" ? "Not interested" : "Book free audit"} />
                  <Button size="icon" variant="ghost" className="size-8 shrink-0" aria-label="Remove button" onClick={() => setButtons(bs => bs.filter((_, j) => j !== i))}><X className="size-4" /></Button></div>
                {b.type === "URL" && <div className="flex items-center gap-2"><ExternalLink className="size-3.5 text-muted-foreground" /><Input className="h-8" value={b.url} onChange={e => setButtons(bs => bs.map((x, j) => j === i ? { ...x, url: e.target.value } : x))} placeholder="https://revcapturer.com/audit" /></div>}
                {b.type === "PHONE_NUMBER" && <div className="flex items-center gap-2"><Phone className="size-3.5 text-muted-foreground" /><Input className="h-8" value={b.phone} onChange={e => setButtons(bs => bs.map((x, j) => j === i ? { ...x, phone: e.target.value } : x))} placeholder="+919876543210" /></div>}
              </div>)}
              {buttons.length < 10 && <Button size="sm" variant="ghost" className="text-primary" onClick={() => setButtons(bs => [...bs, { type: bs.some(b => b.type === "URL") ? "QUICK_REPLY" : "URL", text: "", url: "", phone: "" }])}><Plus className="size-3.5" />Add button</Button>}
              {buttons.length > 0 && <p className="flex items-center gap-1 text-xs text-muted-foreground"><Reply className="size-3" />Quick replies open a free 24-hour chat window when tapped.</p>}
            </Panel>
          </div>
        </div>
        <div className="space-y-4">
          <p className="text-center text-xs font-semibold text-muted-foreground">Live preview</p>
          <PhonePreview className="mx-auto" business={account?.connected && account.name ? account.name : "Your business"} header={headerType === "text" ? { format: "TEXT", text: headerText } : null} body={fillVars(body, samples)} footer={footer} buttons={previewButtons} />
          <Panel className="p-4"><p className="text-sm font-bold">Meta review checks</p><ul className="mt-2 space-y-1.5">{checks.map(c => <li key={c.label} className="flex items-start gap-2 text-xs">{c.ok ? <Check className="mt-0.5 size-3.5 shrink-0 text-success" /> : <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-[#D97706]" />}{c.label}</li>)}</ul></Panel>
        </div>
      </div>
    </div>
  );
}
