import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Star, Video, ShoppingBag, Menu } from "lucide-react";
import {
  ArrowDown, ArrowUp, Copy, Trash2, Type, Heading1, Image as ImageIcon, MousePointerClick, Minus, MoveVertical,
  Columns2, Share2, Code, FileText, Monitor, Smartphone, Undo2, Redo2, LayoutTemplate, GripVertical, Quote, ListChecks, ShieldCheck,
} from "lucide-react";
import { checkDeliverability } from "@/lib/deliverability";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useRows, type Row } from "@/lib/crm-data";
import { RichTextEditor, RichTextToolbar, chipify } from "@/components/crm/RichTextEditor";

export type Align = "left" | "center" | "right";
type K = "text" | "size" | "color" | "align" | "src" | "alt" | "href" | "width" | "bg" | "radius" | "thickness" | "height" | "left" | "right" | "linkedin" | "twitter" | "facebook" | "instagram" | "website" | "author" | "items" | "html" | "unsubscribe" | "content" | "font" | "accent" | "preheader" | "padding" | "price" | "button" | "utm" | "utm_campaign" | "reply_to";
export type P = Partial<Record<K, string>> & Record<string, string | undefined>;
export type Block = { id: string; type: BlockType; props: P };
export type BlockType = "heading" | "text" | "image" | "button" | "divider" | "spacer" | "columns" | "social" | "quote" | "list" | "html" | "footer" | "logo" | "video" | "product" | "navigation";
export type Design = { version: 1; settings: P; blocks: Block[] };

export const uid = () => Math.random().toString(36).slice(2, 10);
export const FONTS = ["Arial, Helvetica, sans-serif", "Georgia, serif", "'Trebuchet MS', sans-serif", "Verdana, sans-serif", "'Courier New', monospace", "Tahoma, sans-serif"];
export const TAGS = ["first_name", "last_name", "email", "job_title"];

export const DEFAULTS: Record<BlockType, P> = {
  heading: { text: "Your headline here", size: "28", color: "#111827", align: "left" },
  text: { text: "Hi {{first_name}},\n\nWrite your message here. Keep it short and helpful.", size: "15", color: "#374151", align: "left" },
  image: { src: "https://placehold.co/600x260/e5e7eb/6b7280?text=Your+image", alt: "Image", href: "", width: "100", align: "center" },
  button: { text: "Book a call", href: "https://", bg: "", color: "#ffffff", radius: "6", align: "center" },
  divider: { color: "#e5e7eb", thickness: "1" },
  spacer: { height: "24" },
  columns: { left: "**Feature one**\nA short description.", right: "**Feature two**\nA short description.", color: "#374151" },
  social: { linkedin: "https://linkedin.com/", twitter: "", facebook: "", instagram: "", website: "", align: "center" },
  quote: { text: "“This changed how our team works.”", author: "Happy customer", color: "#374151" },
  list: { items: "First benefit\nSecond benefit\nThird benefit", color: "#374151" },
  html: { html: "<p>Custom HTML</p>" },
  footer: { text: "You're receiving this because you opted in to updates.\nYour Company · Address", unsubscribe: "{{unsubscribe_url}}", color: "#9ca3af" },
  logo: { src: "https://placehold.co/160x48/ffffff/111827?text=Your+logo", alt: "Logo", href: "", width: "30", align: "center" },
  video: { src: "https://placehold.co/600x320/111827/ffffff?text=%E2%96%B6+Watch+the+video", alt: "Watch the video", href: "https://", width: "100", align: "center" },
  product: { src: "https://placehold.co/600x300/e5e7eb/6b7280?text=Product", text: "Product name", content: "A short line about what it does.", price: "", button: "Learn more", href: "https://", color: "#111827" },
  navigation: { items: "Home|https://\nServices|https://\nBlog|https://", color: "#374151", align: "center" },
};
export const PALETTE: { type: BlockType; label: string; icon: typeof Type }[] = [
  { type: "heading", label: "Heading", icon: Heading1 }, { type: "text", label: "Text", icon: Type },
  { type: "image", label: "Image", icon: ImageIcon }, { type: "button", label: "Button", icon: MousePointerClick },
  { type: "columns", label: "2 columns", icon: Columns2 }, { type: "list", label: "Checklist", icon: ListChecks },
  { type: "quote", label: "Quote", icon: Quote }, { type: "divider", label: "Divider", icon: Minus },
  { type: "spacer", label: "Spacer", icon: MoveVertical }, { type: "social", label: "Social", icon: Share2 },
  { type: "html", label: "HTML", icon: Code }, { type: "footer", label: "Footer", icon: FileText },
  { type: "logo", label: "Logo", icon: Star }, { type: "video", label: "Video", icon: Video },
  { type: "product", label: "Product", icon: ShoppingBag }, { type: "navigation", label: "Navigation", icon: Menu },
];
export const SETTINGS: P = { bg: "#f3f4f6", content: "#ffffff", width: "600", font: FONTS[0]!, accent: "#2563eb", preheader: "", padding: "32" };
export const mk = (type: BlockType, p: P = {}): Block => ({ id: uid(), type, props: { ...DEFAULTS[type], ...p } });

export const PRESETS: { name: string; blocks: () => Block[] }[] = [
  { name: "Blank", blocks: () => [mk("text")] },
  { name: "Simple letter", blocks: () => [mk("text"), mk("button"), mk("text", { text: "Best,\nYour name" }), mk("footer")] },
  { name: "Newsletter", blocks: () => [mk("image", { src: "https://placehold.co/600x200/1f2937/ffffff?text=Newsletter" }), mk("heading", { text: "This month's highlights" }), mk("text"), mk("columns"), mk("divider"), mk("list"), mk("button", { text: "Read more" }), mk("social"), mk("footer")] },
  { name: "Announcement", blocks: () => [mk("heading", { text: "Introducing something new", align: "center", size: "32" }), mk("text", { align: "center", text: "Hi {{first_name}}, we just launched a feature we think you'll love." }), mk("image"), mk("button", { text: "See what's new" }), mk("footer")] },
  { name: "Promotion", blocks: () => [mk("heading", { text: "20% off this week", align: "center", size: "36" }), mk("text", { align: "center", text: "An exclusive offer for {{first_name}}." }), mk("button", { text: "Claim offer" }), mk("quote"), mk("footer")] },
  { name: "Event invite", blocks: () => [mk("image", { src: "https://placehold.co/600x220/0f172a/ffffff?text=You're+invited" }), mk("heading", { text: "Join our live session" }), mk("list", { items: "Date: Thursday, 10 AM\nDuration: 45 minutes\nOnline, free" }), mk("button", { text: "Reserve my seat" }), mk("footer")] },
];

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const rich = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\*(.+?)\*/g, "<em>$1</em>").replace(/\[(.+?)\]\((https?:[^)\s]+|mailto:[^)\s]+)\)/g, '<a href="$2" style="color:inherit">$1</a>').replace(/\n/g, "<br>");

/** Text and title blocks keep formatted text in `html` (written by the on-canvas editor); older blocks only have `text`. */
export const blockRichHtml = (p: P) => (p.html != null ? p.html : rich(p.text ?? ""));
const styleLinks = (html: string, color: string) => html.replace(/<a href=/g, `<a style="color:${color};text-decoration:underline;" href=`);

export function blockHtml(b: Block, s: P): string {
  const p = b.props, pad = `padding:8px ${s.padding}px;`, ff = `font-family:${s.font};`;
  switch (b.type) {
    case "heading": return `<tr><td style="${pad}${ff}text-align:${p.align};"><h1 style="margin:0;font-size:${p.size}px;line-height:1.25;color:${p.color};${ff}">${styleLinks(blockRichHtml(p), p.color!)}</h1></td></tr>`;
    case "text": return `<tr><td style="${pad}${ff}font-size:${p.size}px;line-height:1.6;color:${p.color};text-align:${p.align};">${styleLinks(blockRichHtml(p), s.accent || "#2563eb")}</td></tr>`;
    case "image": { const img = `<img src="${esc(p.src!)}" alt="${esc(p.alt!)}" width="${Math.round((+s.width! - 2 * +s.padding!) * +p.width! / 100)}" style="display:inline-block;max-width:100%;height:auto;border:0;width:${p.width}%;">`; return `<tr><td style="${pad}text-align:${p.align};">${p.href ? `<a href="${esc(p.href)}">${img}</a>` : img}</td></tr>`; }
    case "button": return `<tr><td style="${pad}text-align:${p.align};"><a href="${esc(p.href!)}" style="display:inline-block;background:${p.bg || s.accent};color:${p.color};${ff}font-size:15px;font-weight:bold;text-decoration:none;padding:12px 28px;border-radius:${p.radius}px;">${esc(p.text!)}</a></td></tr>`;
    case "divider": return `<tr><td style="${pad}"><hr style="border:0;border-top:${p.thickness}px solid ${p.color};margin:8px 0;"></td></tr>`;
    case "spacer": return `<tr><td style="height:${p.height}px;line-height:${p.height}px;font-size:0;">&nbsp;</td></tr>`;
    case "columns": { const col = (t: string) => `<td class="col" width="50%" valign="top" style="${ff}font-size:14px;line-height:1.6;color:${p.color};padding:0 8px;">${rich(t)}</td>`; return `<tr><td style="${pad}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${col(p.left!)}${col(p.right!)}</tr></table></td></tr>`; }
    case "list": return `<tr><td style="${pad}${ff}font-size:15px;line-height:1.8;color:${p.color};">${p.items!.split("\n").filter(Boolean).map((i) => `<div><span style="color:${s.accent};font-weight:bold;">✓</span>&nbsp; ${rich(i)}</div>`).join("")}</td></tr>`;
    case "quote": return `<tr><td style="${pad}"><div style="border-left:4px solid ${s.accent};padding:8px 16px;${ff}color:${p.color};font-size:16px;font-style:italic;">${rich(p.text!)}${p.author ? `<div style="font-style:normal;font-size:13px;margin-top:6px;opacity:.8;">— ${esc(p.author)}</div>` : ""}</div></td></tr>`;
    case "social": { const links = ["linkedin", "twitter", "facebook", "instagram", "website"].filter((k) => p[k]).map((k) => `<a href="${esc(p[k]!)}" style="display:inline-block;margin:0 6px;padding:6px 12px;border-radius:999px;background:${s.accent};color:#ffffff;${ff}font-size:12px;text-decoration:none;">${k[0]!.toUpperCase() + k.slice(1)}</a>`).join(""); return `<tr><td style="${pad}text-align:${p.align};">${links}</td></tr>`; }
    case "html": return `<tr><td style="${pad}${ff}">${p.html}</td></tr>`;
    case "logo": { const img = `<img src="${esc(p.src!)}" alt="${esc(p.alt!)}" width="${Math.round((+s.width! - 2 * +s.padding!) * +p.width! / 100)}" style="display:inline-block;max-width:100%;height:auto;border:0;width:${p.width}%;">`; return `<tr><td style="${pad}text-align:${p.align};">${p.href ? `<a href="${esc(p.href)}">${img}</a>` : img}</td></tr>`; }
    case "video": return `<tr><td style="${pad}text-align:${p.align};"><a href="${esc(p.href!)}"><img src="${esc(p.src!)}" alt="${esc(p.alt!)}" style="display:inline-block;max-width:100%;height:auto;border:0;width:${p.width}%;border-radius:6px;"></a></td></tr>`;
    case "product": return `<tr><td style="${pad}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e5e7eb;border-radius:8px;"><tr><td><img src="${esc(p.src!)}" alt="${esc(p.text!)}" style="display:block;width:100%;height:auto;border:0;border-radius:8px 8px 0 0;"></td></tr><tr><td style="padding:16px;${ff}color:${p.color};"><div style="font-size:18px;font-weight:bold;">${esc(p.text!)}</div><div style="font-size:14px;line-height:1.6;margin-top:4px;opacity:.8;">${rich(p.content ?? "")}</div>${p.price ? `<div style="font-size:16px;font-weight:bold;margin-top:8px;">${esc(p.price)}</div>` : ""}${p.button ? `<a href="${esc(p.href!)}" style="display:inline-block;margin-top:12px;background:${s.accent};color:#ffffff;font-size:14px;font-weight:bold;text-decoration:none;padding:10px 20px;border-radius:6px;">${esc(p.button)}</a>` : ""}</td></tr></table></td></tr>`;
    case "navigation": return `<tr><td style="${pad}${ff}text-align:${p.align};font-size:14px;">${(p.items ?? "").split("\n").filter(Boolean).map((line) => { const [label, href] = line.split("|"); return `<a href="${esc((href ?? "#").trim())}" style="color:${p.color};text-decoration:none;margin:0 10px;font-weight:bold;">${esc((label ?? "").trim())}</a>`; }).join("")}</td></tr>`;
    case "footer": return `<tr><td style="padding:24px ${s.padding}px;${ff}font-size:12px;line-height:1.6;color:${p.color};text-align:center;">${rich(p.text!)}${p.unsubscribe ? `<br><a href="${esc(p.unsubscribe)}" style="color:${p.color};">Unsubscribe</a>` : ""}</td></tr>`;
  }
  return "";
}

export const isRichBlock = (b: Block | null | undefined) => !!b && (b.type === "text" || b.type === "heading");

/**
 * One block on the editing canvas. A selected Text/Title block is edited in place (Brevo-style); everything
 * else shows the email HTML with contact fields drawn as chips.
 */
export function CanvasBlock({ b, s, editing, onHtml }: { b: Block; s: P; editing: boolean; onHtml: (html: string) => void }) {
  const p = b.props;
  if (editing && isRichBlock(b)) {
    const heading = b.type === "heading";
    return (
      <div style={{ padding: `8px ${s.padding}px`, fontFamily: s.font, fontSize: `${p.size}px`, lineHeight: heading ? 1.25 : 1.6, color: p.color, textAlign: (p.align as Align) || "left", fontWeight: heading ? 700 : undefined }}>
        <RichTextEditor html={blockRichHtml(p)} onChange={onHtml} autoFocus className={heading ? "" : "[&_a]:text-[var(--rte-link)]"} style={{ ["--rte-link" as string]: s.accent || "#2563eb", minHeight: "1.6em" }} />
      </div>
    );
  }
  if (b.type === "html") return null;
  return <table width="100%" cellPadding={0} cellSpacing={0}><tbody dangerouslySetInnerHTML={{ __html: chipify(blockHtml(b, s)) }} /></table>;
}
export { RichTextToolbar };

/** Adds Google Analytics campaign tags to web links when the campaign has tracking switched on. */
function withUtm(html: string, s: P) {
  if (s.utm !== "on") return html;
  const campaign = encodeURIComponent((s.utm_campaign || "email").toLowerCase().replace(/\s+/g, "-"));
  return html.replace(/href="(https?:\/\/[^"]+)"/g, (_m, url: string) => {
    if (/[?&]utm_source=/.test(url)) return `href="${url}"`;
    const [base, hash] = url.split("#");
    return `href="${base}${base!.includes("?") ? "&amp;" : "?"}utm_source=revologic&amp;utm_medium=email&amp;utm_campaign=${campaign}${hash ? `#${hash}` : ""}"`;
  });
}

export function renderEmail(d: Design) {
  return withUtm(renderEmailHtml(d), { ...SETTINGS, ...d.settings });
}

function renderEmailHtml(d: Design) {
  const s = { ...SETTINGS, ...d.settings };
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>@media (max-width:620px){.wrap{width:100%!important}.col{display:block!important;width:100%!important;padding:6px 0!important}}</style></head><body style="margin:0;padding:0;background:${s.bg};">${s.preheader ? `<div style="display:none;max-height:0;overflow:hidden;">${esc(s.preheader)}</div>` : ""}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${s.bg};"><tr><td align="center" style="padding:24px 12px;"><table role="presentation" class="wrap" width="${s.width}" cellpadding="0" cellspacing="0" style="width:${s.width}px;max-width:100%;background:${s.content};border-radius:8px;"><tr><td style="height:16px"></td></tr>${d.blocks.map((b) => blockHtml(b, s)).join("")}<tr><td style="height:16px"></td></tr></table></td></tr></table></body></html>`;
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1"><Label className="text-xs">{label}</Label>{children}</div>;
}
export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return <Field label={label}><div className="flex gap-2"><input type="color" value={value || "#000000"} onChange={(e) => onChange(e.target.value)} className="h-9 w-10 cursor-pointer rounded border bg-background" /><Input value={value} onChange={(e) => onChange(e.target.value)} /></div></Field>;
}
export function AlignField({ value, onChange }: { value: string; onChange: (v: Align) => void }) {
  return <Field label="Alignment"><div className="flex gap-1">{(["left", "center", "right"] as Align[]).map((a) => <Button key={a} type="button" size="sm" variant={value === a ? "default" : "outline"} onClick={() => onChange(a)} className="flex-1 capitalize">{a}</Button>)}</div></Field>;
}

export function BlockSettings({ b, set }: { b: Block; set: (k: string, v: string) => void }) {
  const p = b.props;
  const text = (k: string, label: string, rows = 5) => <Field label={label}><Textarea rows={rows} value={p[k] ?? ""} onChange={(e) => set(k, e.target.value)} /></Field>;
  const input = (k: string, label: string, type = "text") => <Field label={label}><Input type={type} value={p[k] ?? ""} onChange={(e) => set(k, e.target.value)} /></Field>;
  const hint = <p className="text-xs text-muted-foreground">Use **bold**, *italic*, [link](https://…) and merge tags like {"{{first_name}}"}.</p>;
  switch (b.type) {
    case "heading": return <><p className="text-xs text-muted-foreground">Type the title straight into the email.</p>{input("size", "Font size (px)", "number")}<ColorField label="Color" value={p.color!} onChange={(v) => set("color", v)} /><AlignField value={p.align!} onChange={(v) => set("align", v)} /></>;
    case "text": return <><p className="text-xs text-muted-foreground">Type straight into the email. Select words to format them or add a link; use <b>Personalise</b> in the toolbar for contact fields.</p>{input("size", "Font size (px)", "number")}<ColorField label="Color" value={p.color!} onChange={(v) => set("color", v)} /><AlignField value={p.align!} onChange={(v) => set("align", v)} /></>;
    case "image": return <>{input("src", "Image URL")}{input("alt", "Alt text")}{input("href", "Link (optional)")}{input("width", "Width (%)", "number")}<AlignField value={p.align!} onChange={(v) => set("align", v)} /></>;
    case "button": return <>{input("text", "Label")}{input("href", "Link")}<ColorField label="Background (empty = brand color)" value={p.bg!} onChange={(v) => set("bg", v)} /><ColorField label="Text color" value={p.color!} onChange={(v) => set("color", v)} />{input("radius", "Corner radius (px)", "number")}<AlignField value={p.align!} onChange={(v) => set("align", v)} /></>;
    case "divider": return <><ColorField label="Color" value={p.color!} onChange={(v) => set("color", v)} />{input("thickness", "Thickness (px)", "number")}</>;
    case "spacer": return input("height", "Height (px)", "number");
    case "columns": return <>{text("left", "Left column")}{text("right", "Right column")}{hint}<ColorField label="Color" value={p.color!} onChange={(v) => set("color", v)} /></>;
    case "list": return <>{text("items", "Items (one per line)")}<ColorField label="Color" value={p.color!} onChange={(v) => set("color", v)} /></>;
    case "quote": return <>{text("text", "Quote", 3)}{input("author", "Author")}<ColorField label="Color" value={p.color!} onChange={(v) => set("color", v)} /></>;
    case "social": return <>{["linkedin", "twitter", "facebook", "instagram", "website"].map((k) => <div key={k}>{input(k, k[0]!.toUpperCase() + k.slice(1) + " URL")}</div>)}<AlignField value={p.align!} onChange={(v) => set("align", v)} /></>;
    case "html": return text("html", "Custom HTML", 12);
    case "logo": return <>{input("src", "Logo image URL")}{input("alt", "Alt text")}{input("href", "Link (optional)")}{input("width", "Width (%)", "number")}<AlignField value={p.align!} onChange={(v) => set("align", v)} /></>;
    case "video": return <>{input("href", "Video link (YouTube, Vimeo…)")}{input("src", "Thumbnail image URL")}{input("alt", "Alt text")}<AlignField value={p.align!} onChange={(v) => set("align", v)} /><p className="text-xs text-muted-foreground">Email apps can't play video, so this shows a picture that opens the video.</p></>;
    case "product": return <>{input("src", "Image URL")}{input("text", "Product name")}{text("content", "Description", 3)}{input("price", "Price (optional)")}{input("button", "Button label")}{input("href", "Link")}<ColorField label="Text color" value={p.color!} onChange={(v) => set("color", v)} /></>;
    case "navigation": return <>{text("items", "Links (one per line: Label|https://…)", 5)}<ColorField label="Color" value={p.color!} onChange={(v) => set("color", v)} /><AlignField value={p.align!} onChange={(v) => set("align", v)} /></>;
    case "footer": return <>{text("text", "Footer text", 4)}{input("unsubscribe", "Unsubscribe link")}<ColorField label="Color" value={p.color!} onChange={(v) => set("color", v)} /></>;
  }
  return null;
}

export function EmailBuilder({ table, row, onClose }: { table: "email_campaigns" | "email_templates"; row: Row | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<"builder" | "plain">("builder");
  const [subject, setSubject] = useState("");
  const [name, setName] = useState("");
  const [audience, setAudience] = useState("all_contacts");
  const [listId, setListId] = useState("");
  const { data: lists = [] } = useRows("contact_lists");
  const [plain, setPlain] = useState("");
  const [design, setDesignRaw] = useState<Design>({ version: 1, settings: SETTINGS, blocks: [] });
  const [past, setPast] = useState<Design[]>([]);
  const [future, setFuture] = useState<Design[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [drag, setDrag] = useState<{ from?: number; type?: BlockType } | null>(null);
  const [saving, setSaving] = useState(false);
  const [templates, setTemplates] = useState<Row[]>([]);

  useEffect(() => {
    if (!row) return;
    setSubject(row.subject ?? "");
    setName(row.name ?? "");
    setAudience(row.audience_type ?? "all_contacts");
    setListId(row.list_id ?? "");
    const d = row.design as Design | null;
    if (d?.blocks) { setDesignRaw({ ...d, settings: { ...SETTINGS, ...d.settings } }); setMode("builder"); setPlain(""); }
    else { setPlain(row.body ?? ""); setMode(row.body && !/^\s*</.test(row.body) ? "plain" : "builder"); setDesignRaw({ version: 1, settings: SETTINGS, blocks: PRESETS[1]!.blocks() }); }
    setPast([]); setFuture([]); setSel(null);
    supabase.from("email_templates").select("*").not("design", "is", null).order("created_at", { ascending: false }).limit(50).then(({ data }) => setTemplates((data ?? []).filter((t) => t.id !== row.id) as Row[]));
  }, [row]);

  const setDesign = (next: Design) => { setPast((p) => [...p.slice(-49), design]); setFuture([]); setDesignRaw(next); };
  const undo = () => { const prev = past.at(-1); if (!prev) return; setFuture((f) => [design, ...f]); setPast((p) => p.slice(0, -1)); setDesignRaw(prev); };
  const redo = () => { const nxt = future[0]; if (!nxt) return; setPast((p) => [...p, design]); setFuture((f) => f.slice(1)); setDesignRaw(nxt); };

  const blocks = design.blocks;
  const selected = blocks.find((b) => b.id === sel) ?? null;
  const insert = (type: BlockType, at = blocks.length) => { const b = mk(type); const next = [...blocks]; next.splice(at, 0, b); setDesign({ ...design, blocks: next }); setSel(b.id); };
  const move = (i: number, to: number) => { if (to < 0 || to >= blocks.length) return; const next = [...blocks]; const [b] = next.splice(i, 1); next.splice(to, 0, b!); setDesign({ ...design, blocks: next }); };
  const update = (id: string, k: string, v: string) => setDesign({ ...design, blocks: blocks.map((b) => (b.id === id ? { ...b, props: { ...b.props, [k]: v } } : b)) });
  const setS = (k: string, v: string) => setDesign({ ...design, settings: { ...design.settings, [k]: v } });
  const onDrop = (at: number) => { if (drag?.type) insert(drag.type, at); else if (drag?.from !== undefined) move(drag.from, drag.from < at ? at - 1 : at); setDrag(null); };

  const html = useMemo(() => renderEmail(design), [design]);
  const deliverability = useMemo(() => checkDeliverability(subject, mode === "builder" ? html : plain, { marketing: table === "email_campaigns" }), [subject, html, plain, mode, table]);
  const preview = html.replace(/\{\{\s*first_name\s*\}\}/g, "Alex").replace(/\{\{\s*last_name\s*\}\}/g, "Morgan").replace(/\{\{\s*email\s*\}\}/g, "alex@example.com").replace(/\{\{\s*job_title\s*\}\}/g, "Head of Sales");

  const save = async () => {
    if (!row) return;
    setSaving(true);
    try {
      const content = mode === "builder" ? { subject, design: design as never, body: html } : { subject, design: null, body: plain };
      const values = { ...content, name: name.trim() };
      const campaignValues = { ...values, audience_type: audience, list_id: audience === "list" ? listId : null };
      const result = table === "email_campaigns"
        ? row.id
          ? await supabase.from("email_campaigns").update(campaignValues).eq("id", row.id).select("id").single()
          : await supabase.from("email_campaigns").insert({ ...campaignValues, status: "draft" }).select("id").single()
        : row.id
          ? await supabase.from("email_templates").update(values).eq("id", row.id).select("id").single()
          : await supabase.from("email_templates").insert(values).select("id").single();
      if (result.error) throw result.error;
      toast.success(row.id ? "Email saved" : "Campaign draft created");
      qc.invalidateQueries();
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't save this email. Please try again.");
    } finally { setSaving(false); }
  };
  const saveAsTemplate = async () => {
    const { error } = await supabase.from("email_templates").insert({ name: `${row?.name ?? "Design"} (template)`, subject, design: design as never, body: html } as never);
    if (error) { toast.error(error.message); return; }
    toast.success("Saved to your templates"); qc.invalidateQueries();
  };
  const tagBar = (onPick: (t: string) => void) => <div className="flex flex-wrap gap-1">{TAGS.map((t) => <Button key={t} type="button" size="sm" variant="outline" className="h-6 px-2 text-xs" onClick={() => onPick(`{{${t}}}`)}>{`{{${t}}}`}</Button>)}</div>;

  return (
    <Dialog open={!!row} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex h-[95vh] max-h-[95vh] w-[98vw] max-w-[98vw] flex-col gap-3 overflow-hidden p-4">
        <DialogHeader><DialogTitle>{row?.id ? `Email designer — ${row.name}` : "Create email campaign"}</DialogTitle></DialogHeader>
        <div className="grid shrink-0 gap-3 sm:grid-cols-3">
          <Field label={table === "email_campaigns" ? "Campaign name" : "Template name"}><Input aria-label="Campaign name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Campaign name" /></Field>
          {table === "email_campaigns" && <>
            <Field label="Audience"><Select value={audience} onValueChange={setAudience}><SelectTrigger aria-label="Audience"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all_contacts">All contacts</SelectItem><SelectItem value="list">Contact list</SelectItem></SelectContent></Select></Field>
            {audience === "list" && <Field label="Contact list"><Select value={listId} onValueChange={setListId}><SelectTrigger aria-label="Contact list"><SelectValue placeholder="Choose list" /></SelectTrigger><SelectContent>{lists.map((list) => <SelectItem key={list.id} value={list.id}>{list.name}</SelectItem>)}</SelectContent></Select></Field>}
          </>}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-64 flex-1"><Field label="Subject line"><Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. Quick idea for {{first_name}}" /></Field></div>
          <Tabs value={mode} onValueChange={(v) => setMode(v as "builder" | "plain")}><TabsList><TabsTrigger value="builder">Drag & drop builder</TabsTrigger><TabsTrigger value="plain">Simple email</TabsTrigger></TabsList></Tabs>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving || !name.trim() || (table === "email_campaigns" && audience === "list" && !listId)}>{saving ? "Saving…" : row?.id ? "Save" : "Save draft"}</Button>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-md border bg-card px-3 py-2 text-xs" aria-label="Deliverability check">
          <span className={cn("inline-flex items-center gap-1.5 font-medium", deliverability.score >= 80 ? "text-success" : deliverability.score >= 50 ? "text-warning" : "text-destructive")}><ShieldCheck className="size-3.5" />Deliverability {deliverability.score}/100</span>
          {deliverability.issues.length ? deliverability.issues.slice(0, 3).map((issue) => <span key={issue.message} className="text-muted-foreground">· {issue.message}</span>) : <span className="text-muted-foreground">Looks good — no spam triggers found.</span>}
          {deliverability.issues.length > 3 && <span className="text-muted-foreground">+{deliverability.issues.length - 3} more</span>}
        </div>

        {mode === "plain" ? (
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
            <p className="text-sm text-muted-foreground">A normal text email, like one you'd write in Gmail. Line breaks are kept.</p>
            {tagBar((t) => setPlain((p) => p + t))}
            <Textarea className="min-h-[50vh]" value={plain} onChange={(e) => setPlain(e.target.value)} placeholder={"Hi {{first_name}},\n\n…"} />
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto lg:grid-cols-[180px_minmax(0,1fr)_240px] lg:overflow-hidden">
            <aside className="min-h-0 space-y-4 overflow-y-auto rounded-lg border bg-card p-3">
              <div>
                <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">Blocks</p>
                <div className="grid grid-cols-2 gap-2">
                  {PALETTE.map(({ type, label, icon: Icon }) => (
                    <button key={type} type="button" draggable onDragStart={() => setDrag({ type })} onClick={() => insert(type, sel ? blocks.findIndex((b) => b.id === sel) + 1 : blocks.length)}
                      className="flex flex-col items-center gap-1 rounded-md border bg-background p-2 text-xs hover:border-primary hover:text-primary">
                      <Icon className="size-4" />{label}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-xs text-muted-foreground">Click to add, or drag onto the email.</p>
              </div>
              <div>
                <p className="mb-2 flex items-center gap-1 text-xs font-semibold uppercase text-muted-foreground"><LayoutTemplate className="size-3.5" />Layouts</p>
                <div className="space-y-1">
                  {PRESETS.map((p) => <Button key={p.name} size="sm" variant="ghost" className="w-full justify-start" onClick={() => { setDesign({ ...design, blocks: p.blocks() }); setSel(null); }}>{p.name}</Button>)}
                  {templates.map((t) => <Button key={t.id} size="sm" variant="ghost" className="w-full justify-start truncate" onClick={() => { const d = t.design as Design; setDesign({ ...d, settings: { ...SETTINGS, ...d.settings } }); if (t.subject && !subject) setSubject(t.subject); setSel(null); }}>Saved: {t.name}</Button>)}
                </div>
              </div>
            </aside>

            <main className="flex min-h-[360px] min-w-0 flex-col rounded-lg border bg-muted/40 lg:min-h-0">
              <div className="flex items-center gap-1 border-b bg-card p-2">
                <Button size="icon" variant="ghost" onClick={undo} disabled={!past.length} aria-label="Undo"><Undo2 className="size-4" /></Button>
                <Button size="icon" variant="ghost" onClick={redo} disabled={!future.length} aria-label="Redo"><Redo2 className="size-4" /></Button>
                <div className="flex-1" />
                <Button size="sm" variant={device === "desktop" ? "secondary" : "ghost"} onClick={() => setDevice("desktop")}><Monitor className="size-4" />Desktop</Button>
                <Button size="sm" variant={device === "mobile" ? "secondary" : "ghost"} onClick={() => setDevice("mobile")}><Smartphone className="size-4" />Mobile</Button>
              </div>
              <Tabs defaultValue="edit" className="flex min-h-0 flex-1 flex-col">
                <TabsList className="mx-2 mt-2 self-start"><TabsTrigger value="edit">Edit</TabsTrigger><TabsTrigger value="preview">Preview</TabsTrigger><TabsTrigger value="code">HTML</TabsTrigger></TabsList>
                <TabsContent value="edit" className="min-h-0 flex-1 overflow-y-auto p-4">
                  {isRichBlock(selected) && <div className="sticky top-0 z-20 -mx-4 -mt-4 mb-3 border-b bg-card px-3 py-1.5 shadow-sm"><RichTextToolbar lists={selected!.type === "text"} /></div>}
                  <div className="mx-auto rounded-md p-4 transition-all" style={{ background: design.settings.bg, maxWidth: device === "mobile" ? 375 : Number(design.settings.width) + 32 }}>
                    <div className="rounded-md" style={{ background: design.settings.content }}>
                      {blocks.length === 0 && <div onDragOver={(e) => e.preventDefault()} onDrop={() => onDrop(0)} className="p-10 text-center text-sm text-muted-foreground">Drag a block here or pick a layout.</div>}
                      {blocks.map((b, i) => (
                        <div key={b.id} draggable={!(sel === b.id && isRichBlock(b))} onDragStart={() => setDrag({ from: i })} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.stopPropagation(); onDrop(i); }}
                          onClick={() => setSel(b.id)} className={cn("group relative cursor-pointer outline-offset-[-2px]", sel === b.id ? "outline outline-2 outline-primary" : "hover:outline hover:outline-1 hover:outline-primary/50")}>
                          {b.type === "html" ? <table width="100%" cellPadding={0} cellSpacing={0}><tbody><tr><td className="p-3"><pre className="whitespace-pre-wrap break-all text-xs text-muted-foreground">{b.props.html || "Custom HTML"}</pre></td></tr></tbody></table> : <CanvasBlock b={b} s={{ ...SETTINGS, ...design.settings, padding: device === "mobile" ? "16" : design.settings.padding! }} editing={sel === b.id} onHtml={(h) => update(b.id, "html", h)} />}
                          <div className={cn("absolute right-1 top-1 z-10 hidden gap-0.5 rounded-md border bg-popover p-0.5 shadow-sm group-hover:flex", sel === b.id && "flex")}>
                            <span className="flex items-center px-1 text-muted-foreground"><GripVertical className="size-3.5" /></span>
                            <Button size="icon" variant="ghost" className="size-6" onClick={(e) => { e.stopPropagation(); move(i, i - 1); }} aria-label="Move up"><ArrowUp className="size-3.5" /></Button>
                            <Button size="icon" variant="ghost" className="size-6" onClick={(e) => { e.stopPropagation(); move(i, i + 1); }} aria-label="Move down"><ArrowDown className="size-3.5" /></Button>
                            <Button size="icon" variant="ghost" className="size-6" onClick={(e) => { e.stopPropagation(); const c = { ...b, id: uid(), props: { ...b.props } }; const n = [...blocks]; n.splice(i + 1, 0, c); setDesign({ ...design, blocks: n }); setSel(c.id); }} aria-label="Duplicate"><Copy className="size-3.5" /></Button>
                            <Button size="icon" variant="ghost" className="size-6 text-destructive" onClick={(e) => { e.stopPropagation(); setDesign({ ...design, blocks: blocks.filter((x) => x.id !== b.id) }); setSel(null); }} aria-label="Delete"><Trash2 className="size-3.5" /></Button>
                          </div>
                        </div>
                      ))}
                      {blocks.length > 0 && <div onDragOver={(e) => e.preventDefault()} onDrop={() => onDrop(blocks.length)} className="h-8" />}
                    </div>
                  </div>
                </TabsContent>
                <TabsContent value="preview" className="min-h-0 flex-1 p-4">
                  <iframe title="Email preview" sandbox="" srcDoc={preview} className="mx-auto h-full rounded-md border bg-background" style={{ width: device === "mobile" ? 375 : "100%" }} />
                </TabsContent>
                <TabsContent value="code" className="min-h-0 flex-1 overflow-y-auto p-4">
                  <Button size="sm" variant="outline" className="mb-2" onClick={() => { navigator.clipboard.writeText(html); toast.success("HTML copied"); }}><Copy className="size-3.5" />Copy HTML</Button>
                  <pre className="whitespace-pre-wrap break-all rounded-md border bg-card p-3 text-xs">{html}</pre>
                </TabsContent>
              </Tabs>
            </main>

            <aside className="min-h-0 space-y-3 overflow-y-auto rounded-lg border bg-card p-3">
              {selected ? (
                <>
                  <div className="flex items-center justify-between"><p className="text-sm font-semibold capitalize">{selected.type} settings</p><Button size="sm" variant="ghost" onClick={() => setSel(null)}>Done</Button></div>
                  {selected.type === "columns" && tagBar((t) => update(selected.id, selected.type === "columns" ? "left" : "text", (selected.props[selected.type === "columns" ? "left" : "text"] ?? "") + t))}
                  <BlockSettings b={selected} set={(k, v) => update(selected.id, k, v)} />
                </>
              ) : (
                <>
                  <p className="text-sm font-semibold">Email style</p>
                  <ColorField label="Brand / accent color" value={design.settings.accent!} onChange={(v) => setS("accent", v)} />
                  <ColorField label="Page background" value={design.settings.bg!} onChange={(v) => setS("bg", v)} />
                  <ColorField label="Content background" value={design.settings.content!} onChange={(v) => setS("content", v)} />
                  <Field label="Font"><Select value={design.settings.font ?? FONTS[0]!} onValueChange={(v) => setS("font", v)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{FONTS.map((f) => <SelectItem key={f} value={f}>{f.split(",")[0]!.replace(/'/g, "")}</SelectItem>)}</SelectContent></Select></Field>
                  <Field label="Content width (px)"><Input type="number" min={480} max={800} value={design.settings.width} onChange={(e) => setS("width", e.target.value)} /></Field>
                  <Field label="Side padding (px)"><Input type="number" min={0} max={64} value={design.settings.padding} onChange={(e) => setS("padding", e.target.value)} /></Field>
                  <Field label="Preview text (shown after the subject in the inbox)"><Input value={design.settings.preheader} onChange={(e) => setS("preheader", e.target.value)} /></Field>
                  <Button variant="outline" size="sm" className="w-full" onClick={saveAsTemplate}>Save design as template</Button>
                  <p className="text-xs text-muted-foreground">Click any block in the email to edit it. Drag blocks to reorder.</p>
                </>
              )}
            </aside>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
