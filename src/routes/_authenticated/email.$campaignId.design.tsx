import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Eye, Loader2, Monitor, Move, Plus, Redo2, Search, Smartphone, Sparkles, Trash2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FocusBar } from "@/components/campaigns/CampaignUi";
import { BlockSettings, CanvasBlock, ColorField, Field, FONTS, PALETTE, PRESETS, RichTextToolbar, SETTINGS, blockRichHtml, isRichBlock, mk, renderEmail, rich, uid, type Block, type BlockType, type Design } from "@/components/crm/EmailBuilder";
import { htmlToPlain } from "@/components/crm/RichTextEditor";
import { useEmailCampaign, type EmailCampaign } from "@/lib/email-campaign";
import { draftCampaignStep } from "@/lib/campaign-builder.functions";
import { useSession } from "@/hooks/useAuth";
import { ago } from "@/lib/dates";
import { pageHead } from "@/lib/page-head";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/email/$campaignId/design")({
  head: () => pageHead("Design your email", "Pick a layout and edit it with drag and drop."),
  component: DesignRoute,
});

function DesignRoute() {
  const { campaignId } = Route.useParams();
  const { data: camp, isLoading } = useEmailCampaign(campaignId);
  const [start, setStart] = useState<Design | null>(null);
  if (isLoading) return <div className="grid min-h-screen place-items-center"><Loader2 className="size-6 animate-spin text-primary" /></div>;
  if (!camp) return <div className="py-20 text-center"><p className="font-semibold">Campaign not found</p><Button asChild variant="link"><Link to="/campaigns" search={{ type: "email" }}>Back to email campaigns</Link></Button></div>;
  if (!["draft", "scheduled"].includes(camp.status)) return <div className="py-20 text-center"><p className="font-semibold">This campaign has been sent, so its design can't change.</p><Button asChild variant="link"><Link to="/email/$campaignId/report" params={{ campaignId }}>See the report</Link></Button></div>;
  const existing = camp.design?.blocks?.length ? { ...camp.design, settings: { ...SETTINGS, ...camp.design.settings } } : null;
  if (!existing && !start && !camp.body.trim()) return <Gallery campaign={camp} onPick={setStart} />;
  const fromBody: Design | null = !existing && !start && camp.body.trim() ? { version: 1, settings: { ...SETTINGS, ...(camp.design?.settings ?? {}) }, blocks: [mk(/^\s*</.test(camp.body) ? "html" : "text", /^\s*</.test(camp.body) ? { html: camp.body } : { text: camp.body })] } : null;
  return <Editor campaign={camp} initial={existing ?? start ?? fromBody!} />;
}

// ---------------- D3 · choose a design ----------------

const CATEGORIES = ["All templates", "Newsletter", "Promotion & offers", "Announcement", "Event invite", "Welcome", "Plain text style"] as const;
const GALLERY: { name: string; sub: string; category: (typeof CATEGORIES)[number]; preset: string; art: "blank" | "news" | "offer" | "announce" | "event" | "letter" }[] = [
  { name: "Start from scratch", sub: "Empty drag & drop canvas", category: "All templates", preset: "Blank", art: "blank" },
  { name: "Newsletter · 3 articles", sub: "Hero + three stories", category: "Newsletter", preset: "Newsletter", art: "news" },
  { name: "Offer with one button", sub: "Big image + single CTA", category: "Promotion & offers", preset: "Promotion", art: "offer" },
  { name: "Announcement", sub: "Headline + short text", category: "Announcement", preset: "Announcement", art: "announce" },
  { name: "Event invite", sub: "Date, place, RSVP button", category: "Event invite", preset: "Event invite", art: "event" },
  { name: "Welcome email", sub: "A short hello with one link", category: "Welcome", preset: "Simple letter", art: "letter" },
  { name: "Plain letter", sub: "Looks like a personal email", category: "Plain text style", preset: "Simple letter", art: "letter" },
];

function Thumb({ art, color = "#C4B5FD" }: { art: string; color?: string }) {
  if (art === "blank") return <div className="grid h-full place-items-center rounded-md border-2 border-dashed text-primary"><div className="text-center"><Plus className="mx-auto size-6" /><p className="mt-1 text-xs font-semibold">Blank email</p></div></div>;
  const bar = (w: string, h = "h-1.5", c = "bg-muted-foreground/30") => <div className={cn("mx-auto rounded-full", h, c)} style={{ width: w }} />;
  return (
    <div className="flex h-full flex-col gap-2 rounded-md bg-muted/50 p-3">
      {bar("40%")}
      {art !== "letter" && <div className="h-16 rounded" style={{ background: art === "offer" ? "#FDBA74" : art === "announce" ? "#93C5FD" : art === "event" ? "#86EFAC" : color }} />}
      {bar("70%", "h-2", "bg-foreground/60")}{bar("85%")}{bar("60%")}
      {art === "news" && <div className="grid grid-cols-3 gap-1.5">{[0, 1, 2].map(i => <div key={i} className="h-8 rounded bg-muted-foreground/15" />)}</div>}
      {(art === "offer" || art === "event") && <div className="mx-auto h-4 w-1/3 rounded" style={{ background: art === "offer" ? "#F97316" : "#22C55E" }} />}
      {art === "announce" && <div className="mx-auto h-4 w-1/3 rounded bg-[#60A5FA]" />}
    </div>
  );
}

function Gallery({ campaign, onPick }: { campaign: EmailCampaign; onPick: (d: Design) => void }) {
  const [tab, setTab] = useState<"gallery" | "saved" | "rich" | "html">("gallery");
  const [cat, setCat] = useState<(typeof CATEGORIES)[number]>("All templates");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(1);
  const [html, setHtml] = useState("");
  const [rich, setRich] = useState("");
  const { data: saved = [] } = useQuery({ queryKey: ["email-templates-designs"], queryFn: async () => (await supabase.from("email_templates").select("id, name, design, updated_at").not("design", "is", null).order("updated_at", { ascending: false }).limit(60)).data ?? [] });
  const { data: sent = [] } = useQuery({ queryKey: ["email-campaigns-sent-designs"], queryFn: async () => (await supabase.from("email_campaigns").select("id, name, design, sent_at").eq("status", "sent").not("design", "is", null).order("sent_at", { ascending: false }).limit(6)).data ?? [] });
  const items = GALLERY.filter(g => (cat === "All templates" || g.category === cat || g.art === "blank") && g.name.toLowerCase().includes(q.toLowerCase()));
  const picked = items[sel] ?? items[0];
  const build = (preset: string): Design => ({ version: 1, settings: { ...SETTINGS, ...(campaign.design?.settings ?? {}) }, blocks: (PRESETS.find(p => p.name === preset) ?? PRESETS[0]!).blocks() });
  const fromSaved = (d: unknown): Design => { const x = d as Design; return { version: 1, settings: { ...SETTINGS, ...x.settings, ...(campaign.design?.settings ?? {}) }, blocks: x.blocks.map(b => ({ ...b, id: uid() })) }; };
  const use = () => {
    if (tab === "gallery" && picked) onPick(build(picked.preset));
    if (tab === "html" && html.trim()) onPick({ version: 1, settings: { ...SETTINGS, ...(campaign.design?.settings ?? {}) }, blocks: [mk("html", { html })] });
    if (tab === "rich" && rich.trim()) onPick({ version: 1, settings: { ...SETTINGS, ...(campaign.design?.settings ?? {}) }, blocks: [mk("text", { text: rich }), mk("footer")] });
  };
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <FocusBar back={{ to: "/email/$campaignId", params: { campaignId: campaign.id } }} eyebrow={campaign.name} title="Design your email"><Button variant="outline" asChild><Link to="/email/$campaignId" params={{ campaignId: campaign.id }}>Cancel</Link></Button></FocusBar>
      <nav className="page-tabs bg-card px-6" aria-label="Ways to start">{([["gallery", "Template gallery"], ["saved", "My saved templates"], ["rich", "Rich text editor"], ["html", "Paste your HTML"]] as const).map(([v, l]) => <button key={v} type="button" aria-pressed={tab === v} onClick={() => setTab(v)}>{l}</button>)}</nav>
      <div className="flex-1 p-6">
        {tab === "gallery" && <div className="grid gap-6 lg:grid-cols-[200px_minmax(0,1fr)]">
          <aside className="space-y-3"><div className="relative"><Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" /><Input className="pl-8" placeholder="Search templates" value={q} onChange={e => setQ(e.target.value)} /></div>
            <ul className="space-y-0.5">{CATEGORIES.map(c => <li key={c}><button type="button" onClick={() => { setCat(c); setSel(0); }} className={cn("w-full rounded-md px-3 py-1.5 text-left text-sm", cat === c ? "bg-accent font-semibold text-primary" : "text-muted-foreground hover:bg-muted")}>{c}</button></li>)}</ul></aside>
          <div><p className="mb-3 text-sm text-muted-foreground">Start with a layout. Everything is editable in the drag & drop editor.</p>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {items.map((g, i) => <button key={g.name} type="button" onClick={() => setSel(i)} onDoubleClick={() => onPick(build(g.preset))} className={cn("overflow-hidden rounded-xl border bg-card text-left transition", sel === i ? "border-primary ring-2 ring-primary" : "hover:border-primary/40")}>
                <div className="h-48 p-3"><Thumb art={g.art} /></div>
                <div className="flex items-center justify-between gap-2 border-t px-3 py-2.5"><div className="min-w-0"><p className="truncate text-sm font-semibold">{g.name}</p><p className="truncate text-xs text-muted-foreground">{g.sub}</p></div>{sel === i && <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-primary">Selected</span>}</div>
              </button>)}
              {sent.map(s => <button key={s.id} type="button" onClick={() => onPick(fromSaved(s.design))} className="overflow-hidden rounded-xl border bg-card text-left hover:border-primary/40"><div className="h-48 p-3"><Thumb art="news" /></div><div className="border-t px-3 py-2.5"><p className="truncate text-sm font-semibold">Your {s.name}</p><p className="truncate text-xs text-muted-foreground">Saved · sent {s.sent_at ? ago(s.sent_at).toLowerCase() : ""}</p></div></button>)}
            </div></div>
        </div>}
        {tab === "saved" && <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{saved.map(t => <button key={t.id} type="button" onClick={() => onPick(fromSaved(t.design))} className="overflow-hidden rounded-xl border bg-card text-left hover:border-primary/40"><div className="h-48 p-3"><Thumb art="announce" /></div><div className="border-t px-3 py-2.5"><p className="truncate text-sm font-semibold">{t.name}</p><p className="truncate text-xs text-muted-foreground">Edited {ago(t.updated_at).toLowerCase()}</p></div></button>)}{!saved.length && <p className="col-span-full py-16 text-center text-sm text-muted-foreground">No saved templates yet. In the editor, use Settings → Save design as template.</p>}</div>}
        {tab === "rich" && <div className="mx-auto max-w-2xl space-y-2"><Label htmlFor="rich">Write your email</Label><Textarea id="rich" className="min-h-[50vh]" value={rich} onChange={e => setRich(e.target.value)} placeholder={"Hi {{first_name}},\n\nUse **bold**, *italic* and [links](https://…)."} /><p className="text-xs text-muted-foreground">Opens in the editor as one text block plus a footer with the unsubscribe link.</p></div>}
        {tab === "html" && <div className="mx-auto max-w-3xl space-y-2"><Label htmlFor="html">Paste your HTML</Label><Textarea id="html" className="min-h-[50vh] font-mono text-xs" value={html} onChange={e => setHtml(e.target.value)} placeholder="<table>…</table>" /><p className="text-xs text-muted-foreground">Include {"{{unsubscribe_url}}"} where your unsubscribe link should go.</p></div>}
      </div>
      {tab !== "saved" && <footer className="sticky bottom-0 flex items-center gap-3 border-t bg-card px-6 py-3"><p className="min-w-0 flex-1 truncate text-sm"><b>{tab === "gallery" ? picked?.name ?? "" : tab === "html" ? "Your HTML" : "Rich text"}</b>{tab === "gallery" && " · opens in the drag & drop editor"}</p><Button disabled={(tab === "gallery" && !picked) || (tab === "html" && !html.trim()) || (tab === "rich" && !rich.trim())} onClick={use}>Use this {tab === "gallery" ? "template" : "content"}</Button></footer>}
    </div>
  );
}

// ---------------- D4 · drag & drop editor ----------------

const BLOCK_ORDER: BlockType[] = ["heading", "text", "image", "button", "columns", "divider", "spacer", "social", "logo", "video", "product", "navigation", "html", "list", "quote", "footer"];
const LABEL: Partial<Record<BlockType, string>> = { heading: "Title", columns: "Columns" };

function Editor({ campaign, initial }: { campaign: EmailCampaign; initial: Design }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { user } = useSession();
  const draft = useServerFn(draftCampaignStep);
  const [design, setDesignRaw] = useState<Design>(initial);
  const [past, setPast] = useState<Design[]>([]);
  const [future, setFuture] = useState<Design[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [panel, setPanel] = useState<"content" | "rows" | "settings">("content");
  const [drag, setDrag] = useState<{ from?: number; type?: BlockType } | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(campaign.design?.blocks?.length ? campaign.updated_at : null);
  const [saving, setSaving] = useState(false);
  const [ai, setAi] = useState(false);
  const dirty = useRef(!campaign.design?.blocks?.length);

  const setDesign = (next: Design) => { setPast(p => [...p.slice(-49), design]); setFuture([]); setDesignRaw(next); dirty.current = true; };
  const undo = () => { const prev = past.at(-1); if (!prev) return; setFuture(f => [design, ...f]); setPast(p => p.slice(0, -1)); setDesignRaw(prev); dirty.current = true; };
  const redo = () => { const nxt = future[0]; if (!nxt) return; setPast(p => [...p, design]); setFuture(f => f.slice(1)); setDesignRaw(nxt); dirty.current = true; };
  const blocks = design.blocks;
  const selected = blocks.find(b => b.id === sel) ?? null;
  const insert = (type: BlockType, at = blocks.length) => { const b = mk(type); const next = [...blocks]; next.splice(at, 0, b); setDesign({ ...design, blocks: next }); setSel(b.id); };
  const move = (i: number, to: number) => { if (to < 0 || to >= blocks.length) return; const next = [...blocks]; const [b] = next.splice(i, 1); next.splice(to, 0, b!); setDesign({ ...design, blocks: next }); };
  const update = (id: string, k: string, v: string) => setDesign({ ...design, blocks: blocks.map(b => b.id === id ? { ...b, props: { ...b.props, [k]: v } } : b) });
  const setS = (k: string, v: string) => setDesign({ ...design, settings: { ...design.settings, [k]: v } });
  const onDrop = (at: number) => { if (drag?.type) insert(drag.type, at); else if (drag?.from !== undefined) move(drag.from, drag.from < at ? at - 1 : at); setDrag(null); };

  const save = async (quiet = true) => {
    if (!dirty.current && quiet) return true;
    setSaving(true);
    const body = renderEmail(design);
    const { error } = await supabase.from("email_campaigns").update({ design: design as never, body }).eq("id", campaign.id).in("status", ["draft", "scheduled"]);
    setSaving(false);
    if (error) { toast.error(`Couldn't save: ${error.message}`); return false; }
    dirty.current = false; setSavedAt(new Date().toISOString());
    qc.invalidateQueries({ queryKey: ["email-campaign", campaign.id] });
    return true;
  };
  // Saves a few seconds after the last change, so nothing is lost if the tab closes.
  useEffect(() => { const t = setTimeout(() => { void save(); }, 2500); return () => clearTimeout(t); }, [design]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { const t = e.target as HTMLElement | null; if (t?.closest?.("[data-rte],input,textarea,select")) return; if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); } };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  });
  const leave = async (to: "setup" | "preview") => { if (await save(false)) navigate(to === "preview" ? { to: "/email/$campaignId/preview", params: { campaignId: campaign.id } } : { to: "/email/$campaignId", params: { campaignId: campaign.id } }); };
  const saveAsTemplate = async () => {
    const { error } = await supabase.from("email_templates").insert({ name: `${campaign.name} (template)`, subject: campaign.subject, design: design as never, body: renderEmail(design) } as never);
    if (error) toast.error(error.message); else { toast.success("Saved to your templates"); qc.invalidateQueries({ queryKey: ["email-templates-designs"] }); }
  };
  const settings = useMemo(() => ({ ...SETTINGS, ...design.settings, padding: device === "mobile" ? "16" : design.settings.padding! }), [design.settings, device]);
  const paletteByType = Object.fromEntries(PALETTE.map(p => [p.type, p]));

  return (
    <div className="flex h-dvh flex-col bg-background">
      <FocusBar back={{ to: "/email/$campaignId", params: { campaignId: campaign.id } }} eyebrow={<>Drag & drop editor · {saving ? "saving…" : savedAt ? `saved ${ago(savedAt).toLowerCase()}` : "not saved yet"}</>} title={campaign.name}>
        <Button size="icon" variant="outline" onClick={undo} disabled={!past.length} aria-label="Undo" title="Undo (Ctrl+Z)"><Undo2 /></Button>
        <Button size="icon" variant="outline" onClick={redo} disabled={!future.length} aria-label="Redo" title="Redo (Ctrl+Shift+Z)"><Redo2 /></Button>
        <div className="hidden rounded-lg bg-muted p-0.5 sm:flex">{([["desktop", Monitor], ["mobile", Smartphone]] as const).map(([d, Icon]) => <button key={d} type="button" aria-pressed={device === d} aria-label={d} onClick={() => setDevice(d)} className={cn("grid size-8 place-items-center rounded-md", device === d ? "bg-card shadow-sm" : "text-muted-foreground")}><Icon className="size-4" /></button>)}</div>
        <Button variant="outline" onClick={() => leave("preview")}><Eye />Preview & test</Button>
        <Button onClick={() => leave("setup")} disabled={saving}>Save & quit</Button>
      </FocusBar>
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)_300px]">
        <aside className="min-h-0 overflow-y-auto border-r bg-card p-4">
          <div className="grid grid-cols-3 rounded-lg bg-muted p-1">{(["content", "rows", "settings"] as const).map(t => <button key={t} type="button" aria-pressed={panel === t} onClick={() => setPanel(t)} className={cn("rounded-md py-1.5 text-sm capitalize", panel === t ? "bg-card font-semibold shadow-sm" : "text-muted-foreground")}>{t}</button>)}</div>
          {panel === "content" && <>
            <p className="mb-3 mt-4 text-xs text-muted-foreground">Drag a block into your email</p>
            <div className="grid grid-cols-3 gap-2.5">{BLOCK_ORDER.map(type => { const p = paletteByType[type]; if (!p) return null; const Icon = p.icon; return (
              <button key={type} type="button" draggable onDragStart={() => setDrag({ type })} onClick={() => insert(type, sel ? blocks.findIndex(b => b.id === sel) + 1 : blocks.length)} className="flex aspect-square flex-col items-center justify-center gap-1.5 rounded-xl border bg-card text-xs font-medium hover:border-primary hover:text-primary"><Icon className="size-5 text-primary" />{LABEL[type] ?? p.label}</button>
            ); })}</div>
            <button type="button" onClick={() => setAi(true)} className="mt-4 flex w-full items-start gap-2 rounded-xl border border-primary/30 bg-accent p-3 text-left"><Sparkles className="mt-0.5 size-4 text-primary" /><span><span className="block text-sm font-semibold text-primary">Write with AI</span><span className="block text-xs text-primary/80">Draft or rewrite any text block</span></span></button>
          </>}
          {panel === "rows" && <div className="mt-4 space-y-2"><p className="text-xs text-muted-foreground">Replace the whole email with a layout. You can undo this.</p>{PRESETS.map(p => <Button key={p.name} variant="outline" className="w-full justify-start" onClick={() => { setDesign({ ...design, blocks: p.blocks() }); setSel(null); }}>{p.name}</Button>)}</div>}
          {panel === "settings" && <div className="mt-4 space-y-3">
            <ColorField label="Brand / accent color" value={design.settings.accent!} onChange={v => setS("accent", v)} />
            <ColorField label="Page background" value={design.settings.bg!} onChange={v => setS("bg", v)} />
            <ColorField label="Content background" value={design.settings.content!} onChange={v => setS("content", v)} />
            <Field label="Font"><Select value={design.settings.font ?? FONTS[0]!} onValueChange={v => setS("font", v)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{FONTS.map(f => <SelectItem key={f} value={f}>{f.split(",")[0]!.replace(/'/g, "")}</SelectItem>)}</SelectContent></Select></Field>
            <Field label="Content width (px)"><Input type="number" min={480} max={800} value={design.settings.width} onChange={e => setS("width", e.target.value)} /></Field>
            <Field label="Side padding (px)"><Input type="number" min={0} max={64} value={design.settings.padding} onChange={e => setS("padding", e.target.value)} /></Field>
            <Button variant="outline" className="w-full" onClick={saveAsTemplate}>Save design as template</Button>
          </div>}
        </aside>

        <main className="min-h-0 overflow-y-auto bg-[#EEF1F6] p-6" onClick={() => setSel(null)}>
          {isRichBlock(selected) && <div className="sticky top-0 z-20 -mx-6 -mt-6 mb-5 border-b bg-card px-4 py-1.5 shadow-sm" onClick={e => e.stopPropagation()}><RichTextToolbar lists={selected!.type === "text"} /></div>}
          <div className="mx-auto transition-all" style={{ maxWidth: device === "mobile" ? 375 : Number(design.settings.width) + 32 }}>
            <div style={{ background: design.settings.content }} className="shadow-sm">
              {blocks.length === 0 && <div onDragOver={e => e.preventDefault()} onDrop={() => onDrop(0)} className="p-12 text-center text-sm text-muted-foreground">Drag a block here, or pick a layout under Rows.</div>}
              {blocks.map((b, i) => (
                <div key={b.id} draggable={!(sel === b.id && isRichBlock(b))} onDragStart={() => setDrag({ from: i })} onDragOver={e => e.preventDefault()} onDrop={e => { e.stopPropagation(); onDrop(i); }} onClick={e => { e.stopPropagation(); setSel(b.id); }}
                  className={cn("group relative cursor-pointer", sel === b.id ? "outline outline-2 outline-primary" : "hover:outline hover:outline-1 hover:outline-primary/50")}>
                  {b.type === "html" ? <table width="100%" cellPadding={0} cellSpacing={0}><tbody><tr><td className="p-3"><div className="max-h-80 overflow-hidden" dangerouslySetInnerHTML={{ __html: (b.props.html || "").replace(/<script[\s\S]*?<\/script>/gi, "").replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "") }} /></td></tr></tbody></table> : <CanvasBlock b={b} s={settings} editing={sel === b.id} onHtml={h => update(b.id, "html", h)} />}
                  <div className={cn("absolute right-2 top-2 z-10 hidden gap-0.5 rounded-lg bg-primary p-1 text-primary-foreground shadow", sel === b.id ? "flex" : "group-hover:flex")}>
                    <span className="grid size-6 cursor-grab place-items-center" title="Drag to move"><Move className="size-3.5" /></span>
                    <button type="button" className="grid size-6 place-items-center rounded hover:bg-white/15" aria-label="Duplicate" onClick={e => { e.stopPropagation(); const c: Block = { ...b, id: uid(), props: { ...b.props } }; const n = [...blocks]; n.splice(i + 1, 0, c); setDesign({ ...design, blocks: n }); setSel(c.id); }}><Copy className="size-3.5" /></button>
                    <button type="button" className="grid size-6 place-items-center rounded hover:bg-white/15" aria-label="Delete" onClick={e => { e.stopPropagation(); setDesign({ ...design, blocks: blocks.filter(x => x.id !== b.id) }); setSel(null); }}><Trash2 className="size-3.5" /></button>
                  </div>
                </div>
              ))}
              {blocks.length > 0 && <div onDragOver={e => e.preventDefault()} onDrop={() => onDrop(blocks.length)} className={cn("h-10", drag && "border-2 border-dashed border-primary/40")} />}
            </div>
            {!blocks.some(b => b.type === "footer") && blocks.length > 0 && <p className="mt-3 text-center text-xs text-[#B45309]">Add a Footer block — it carries the unsubscribe link every campaign email needs.</p>}
          </div>
        </main>

        <aside className="min-h-0 overflow-y-auto border-l bg-card p-4">
          {selected ? <div className="space-y-3">
            <div className="flex items-center justify-between"><p className="flex items-center gap-2 font-bold">{(() => { const Icon = paletteByType[selected.type]?.icon; return Icon ? <Icon className="size-4 text-primary" /> : null; })()}{LABEL[selected.type] ?? paletteByType[selected.type]?.label ?? selected.type}</p><Button size="sm" variant="ghost" onClick={() => setSel(null)}>Done</Button></div>
            <BlockSettings b={selected} set={(k, v) => update(selected.id, k, v)} />
            {isRichBlock(selected)
              ? <div className="rounded-lg bg-muted/60 p-3"><p className="text-sm font-semibold">Personalise</p><p className="mt-0.5 text-xs text-muted-foreground">Click <b>Personalise</b> in the toolbar above the email to insert a contact field such as first name or company. Add text to show when a contact has no value, e.g. "Hi there".</p></div>
              : <div className="rounded-lg bg-muted/60 p-3"><p className="text-sm font-semibold">Personalise</p><p className="mt-0.5 text-xs text-muted-foreground">Type {"{{first_name}}"}, {"{{company}}"} or {"{{job_title}}"} to insert a contact field. Add a fallback like {"{{first_name|there}}"}.</p></div>}
          </div> : <div className="space-y-2 text-sm"><p className="font-bold">Nothing selected</p><p className="text-muted-foreground">Click any block in the email to edit it. Drag blocks to reorder, or drag new ones in from the left.</p><p className="text-muted-foreground">Colours, font and width are under <b>Settings</b> on the left.</p></div>}
        </aside>
      </div>
      {ai && <AiDialog onClose={() => setAi(false)} current={isRichBlock(selected) ? htmlToPlain(blockRichHtml(selected!.props)) : ""} onUse={async (prompt) => {
        const { text } = await draft({ data: { kind: "email", brief: { offer: prompt.slice(0, 600), tone: "Friendly, clear and short", goal: (campaign.subject || campaign.name).slice(0, 200) }, senderName: String(user?.user_metadata?.["full_name"] ?? "").slice(0, 80), day: 1, earlier: isRichBlock(selected) ? [htmlToPlain(blockRichHtml(selected!.props)).slice(0, 4000)] : [] } });
        if (selected && isRichBlock(selected)) update(selected.id, "html", rich(text));
        else { const b = mk("text", { text }); const next = [...blocks]; next.splice(sel ? blocks.findIndex(x => x.id === sel) + 1 : Math.max(0, blocks.findIndex(x => x.type === "footer")) || blocks.length, 0, b); setDesign({ ...design, blocks: next }); setSel(b.id); }
      }} />}
    </div>
  );
}

function AiDialog({ current, onUse, onClose }: { current: string; onUse: (prompt: string) => Promise<void>; onClose: () => void }) {
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open onOpenChange={o => !o && !busy && onClose()}>
      <DialogContent className="max-w-lg"><DialogHeader><DialogTitle>{current ? "Rewrite this block with AI" : "Write a text block with AI"}</DialogTitle></DialogHeader>
        <div className="space-y-2"><Label htmlFor="aip">What should it say?</Label><Textarea id="aip" rows={4} value={prompt} onChange={e => setPrompt(e.target.value)} placeholder="e.g. Invite readers to a free AI-search check and explain the 3 things we look at" />{current && <p className="text-xs text-muted-foreground">The current text is used as a starting point. You can undo the change.</p>}</div>
        <DialogFooter><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button disabled={busy || !prompt.trim()} onClick={async () => { setBusy(true); try { await onUse(prompt); onClose(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } }}>{busy ? <Loader2 className="animate-spin" /> : <Sparkles />}Write it</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
