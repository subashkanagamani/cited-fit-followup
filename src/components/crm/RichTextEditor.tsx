import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Baseline, Bold, Braces, Highlighter, Italic, Link2, List, ListOrdered,
  RemoveFormatting, Smile, Strikethrough, Underline, Unlink,
} from "lucide-react";
import { MERGE_FIELDS, MERGE_LABEL, MERGE_RE } from "@/lib/merge-tags";
import { cn } from "@/lib/utils";

/*
 * Brevo-style text editing for the email builder: the text is edited right on the email (contentEditable),
 * with a formatting toolbar, links and contact fields shown as chips. What is saved is a small, safe subset
 * of HTML in which contact fields are plain {{field|fallback}} text, so the sender fills them like before.
 */

const ZWSP = "\u200B";
const escText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = (s: string) => escText(s).replace(/"/g, "&quot;");

/** The look of a contact-field chip, shared by the editor and the read-only canvas. */
export const CHIP_STYLE = "display:inline-block;background:#EDE9FE;color:#5B21B6;border-radius:4px;padding:0 5px;margin:0 1px;font-size:0.9em;font-weight:600;line-height:1.5;white-space:nowrap;";
export function chipHtml(key: string, fallback = "", editable = false) {
  const label = MERGE_LABEL[key] ?? key;
  return `<span data-tag="${escAttr(key)}" data-default="${escAttr(fallback)}"${editable ? ' contenteditable="false"' : ""} title="${escAttr(fallback ? `${label} (if empty: ${fallback})` : label)}" style="${CHIP_STYLE}">${escText(label)}</span>`;
}

/** Turns {{field|fallback}} text in saved HTML into chips, for showing the email on the canvas. */
export function chipify(html: string) {
  return html.replace(MERGE_RE(), (_m, key: string, fallback?: string) => chipHtml(key, (fallback ?? "").trim()));
}

/* ---------- Cleaning: DOM → the HTML we save ---------- */

const KEEP_STYLE = ["color", "background-color", "font-size", "font-weight", "font-style", "text-decoration", "text-decoration-line", "text-align"] as const;
const PASTE_STYLE = ["font-weight", "font-style", "text-decoration", "text-decoration-line"] as const;
const safeValue = (v: string) => /^[#\w\s.,%()-]+$/.test(v) && !/url\(|expression|javascript/i.test(v);
const safeHref = (h: string) => /^(https?:\/\/|mailto:|tel:)/i.test(h.trim()) || /^\{\{\s*\w+\s*\}\}$/.test(h.trim());

function styleOf(el: HTMLElement, keep: readonly string[]) {
  const parts: string[] = [];
  for (const prop of keep) {
    const v = el.style.getPropertyValue(prop).trim();
    if (!v || !safeValue(v)) continue;
    if (prop === "font-size" && !/^\d+(\.\d+)?px$/.test(v)) continue;
    parts.push(`${prop}:${v}`);
  }
  // <font color> from older browsers' colour command
  if (el.tagName === "FONT" && el.getAttribute("color") && keep.includes("color") && safeValue(el.getAttribute("color")!)) parts.push(`color:${el.getAttribute("color")}`);
  return parts.join(";");
}

/** Serialises an element's children to clean HTML. `paste` keeps only structure, bold/italic/underline and links. */
export function cleanHtml(root: Node, paste = false): string {
  const keep = paste ? PASTE_STYLE : KEEP_STYLE;
  const walk = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return escText((node.textContent ?? "").replaceAll(ZWSP, ""));
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (["script", "style", "head", "title", "meta", "link", "iframe", "object", "img", "svg", "button", "input", "textarea", "select"].includes(tag)) return "";
    const inner = () => Array.from(el.childNodes).map(walk).join("");
    if (el.dataset["tag"] && MERGE_LABEL[el.dataset["tag"]]) {
      const fb = (el.dataset["default"] ?? "").replace(/[{}|]/g, "").trim();
      return `{{${el.dataset["tag"]}${fb ? `|${escText(fb)}` : ""}}}`;
    }
    const style = styleOf(el, keep);
    const st = style ? ` style="${escAttr(style)}"` : "";
    switch (tag) {
      case "br": return "<br>";
      case "b": case "strong": return `<strong${st}>${inner()}</strong>`;
      case "i": case "em": return `<em${st}>${inner()}</em>`;
      case "u": return `<u${st}>${inner()}</u>`;
      case "s": case "strike": case "del": return `<s${st}>${inner()}</s>`;
      case "a": { const href = el.getAttribute("href") ?? ""; return safeHref(href) ? `<a href="${escAttr(href.trim())}" target="_blank">${inner()}</a>` : inner(); }
      case "ul": case "ol": return `<${tag} style="margin:0 0 0 0;padding-left:24px;">${inner()}</${tag}>`;
      case "li": return `<li${st}>${inner()}</li>`;
      case "div": case "p": case "h1": case "h2": case "h3": case "h4": case "h5": case "h6": case "blockquote": {
        const body = inner();
        return `<div${st}>${body || "<br>"}</div>`;
      }
      case "span": case "font": return style ? `<span${st}>${inner()}</span>` : inner();
      default: return inner();
    }
  };
  return Array.from(root.childNodes).map(walk).join("").replace(/(<br>)+$/, (m) => (m.length > 4 ? m.slice(4) : ""));
}

/** Plain text of saved HTML (for the AI helper). */
export function htmlToPlain(html: string) {
  return html.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(div|li|p)>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\n{3,}/g, "\n\n").trim();
}

/** Loads saved HTML into the editor: sets it and swaps {{field}} text for chips. */
function load(el: HTMLElement, html: string) {
  el.innerHTML = html;
  const texts: Text[] = [];
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) texts.push(w.currentNode as Text);
  for (const t of texts) {
    const s = t.textContent ?? "";
    if (!MERGE_RE().test(s)) continue;
    const frag = document.createElement("span");
    frag.innerHTML = escText(s).replace(MERGE_RE(), (_m, key: string, fb?: string) => chipHtml(key, (fb ?? "").trim(), true));
    t.replaceWith(...Array.from(frag.childNodes));
  }
}

/* ---------- Selection kept across toolbar clicks ---------- */

let saved: { range: Range; editor: HTMLElement } | null = null;
let active: HTMLElement | null = null;
const editorOf = (n: Node | null) => (n ? ((n.nodeType === 1 ? n : n.parentElement) as HTMLElement | null)?.closest<HTMLElement>("[data-rte]") ?? null : null);

if (typeof document !== "undefined") {
  document.addEventListener("selectionchange", () => {
    const sel = document.getSelection();
    if (!sel || !sel.rangeCount) return;
    const ed = editorOf(sel.anchorNode);
    if (ed) saved = { range: sel.getRangeAt(0).cloneRange(), editor: ed };
  });
}

/** Puts the caret/selection back in the editor the toolbar is working on. Returns that editor. */
function restore(): HTMLElement | null {
  const ed = active ?? saved?.editor ?? null;
  if (!ed || !document.body.contains(ed)) return null;
  ed.focus({ preventScroll: true });
  if (saved && saved.editor === ed) { const sel = document.getSelection(); sel?.removeAllRanges(); sel?.addRange(saved.range); }
  return ed;
}
const notify = (ed: HTMLElement) => ed.dispatchEvent(new Event("input", { bubbles: true }));

function run(cmd: string, value?: string) {
  const ed = restore(); if (!ed) return;
  document.execCommand("styleWithCSS", false, "true");
  document.execCommand(cmd, false, value);
  notify(ed);
}

function setFontSize(px: string) {
  const ed = restore(); if (!ed) return;
  document.execCommand("styleWithCSS", false, "false");
  document.execCommand("fontSize", false, "7");
  ed.querySelectorAll('font[size="7"]').forEach((f) => { const s = document.createElement("span"); s.style.fontSize = `${px}px`; s.append(...Array.from(f.childNodes)); f.replaceWith(s); });
  ed.querySelectorAll<HTMLElement>('span[style*="xxx-large"],span[style*="-webkit-xxx-large"]').forEach((s) => { s.style.fontSize = `${px}px`; });
  notify(ed);
}

function insertHtml(html: string) {
  const ed = restore(); if (!ed) return;
  document.execCommand("insertHTML", false, html);
  notify(ed);
}

function linkAtCaret(): HTMLAnchorElement | null {
  const n = saved?.range.commonAncestorContainer ?? null;
  return (n ? ((n.nodeType === 1 ? n : n.parentElement) as HTMLElement | null)?.closest("a") : null) ?? null;
}

/* ---------- The editable area ---------- */

export function RichTextEditor({ html, onChange, style, className, autoFocus }: { html: string; onChange: (html: string) => void; style?: CSSProperties; className?: string; autoFocus?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const last = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const change = useRef(onChange); change.current = onChange;

  const flush = () => {
    clearTimeout(timer.current);
    if (!ref.current) return;
    const out = cleanHtml(ref.current);
    if (out !== last.current) { last.current = out; change.current(out); }
  };

  useEffect(() => {
    if (!ref.current || html === last.current) return;
    last.current = html; load(ref.current, html);
  }, [html]);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    active = el;
    if (autoFocus) {
      el.focus({ preventScroll: true });
      const r = document.createRange(); r.selectNodeContents(el); r.collapse(false);
      const s = document.getSelection(); s?.removeAllRanges(); s?.addRange(r);
    }
    return () => { flush(); if (active === el) active = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      ref={ref}
      data-rte=""
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      aria-label="Email text"
      spellCheck
      className={cn("cursor-text outline-none [&_a]:underline [&_ol]:list-decimal [&_ul]:list-disc", className)}
      style={style}
      onFocus={(e) => { active = e.currentTarget; }}
      onInput={() => { clearTimeout(timer.current); timer.current = setTimeout(flush, 350); }}
      onBlur={flush}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); window.dispatchEvent(new CustomEvent("rte-link")); }
      }}
      onPaste={(e) => {
        e.preventDefault();
        const htmlData = e.clipboardData.getData("text/html");
        if (htmlData) {
          const doc = new DOMParser().parseFromString(htmlData, "text/html");
          document.execCommand("insertHTML", false, cleanHtml(doc.body, true));
        } else {
          document.execCommand("insertHTML", false, escText(e.clipboardData.getData("text/plain")).replace(/\r?\n/g, "<br>"));
        }
        if (ref.current) notify(ref.current);
      }}
      onDragStart={(e) => e.stopPropagation()}
    />
  );
}

/* ---------- The toolbar ---------- */

const SIZES = ["12", "13", "14", "15", "16", "18", "20", "24", "28", "32", "40"];
const EMOJI = ["😀", "😊", "🙂", "😉", "👋", "🙏", "👍", "👏", "🎉", "🚀", "✅", "⭐", "🔥", "💡", "📈", "📅", "📞", "✉️", "👉", "❤️", "🤝", "💼", "🏆", "⏰"];

function Btn({ label, onClick, children, active: on }: { label: string; onClick: () => void; children: React.ReactNode; active?: boolean }) {
  return <button type="button" title={label} aria-label={label} aria-pressed={on} onMouseDown={(e) => e.preventDefault()} onClick={onClick} className={cn("grid size-8 shrink-0 place-items-center rounded-md text-foreground/80 hover:bg-muted", on && "bg-muted text-foreground")}>{children}</button>;
}
const Sep = () => <span className="mx-1 h-5 w-px shrink-0 bg-border" />;

function Pop({ open, onClose, children, className }: { open: boolean; onClose: () => void; children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    setTimeout(() => document.addEventListener("mousedown", off));
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", off); document.removeEventListener("keydown", esc); };
  }, [open, onClose]);
  if (!open) return null;
  return <div ref={ref} onClick={(e) => e.stopPropagation()} className={cn("absolute left-0 top-full z-30 mt-1 rounded-lg border bg-popover p-3 text-popover-foreground shadow-lg", className)}>{children}</div>;
}

export function RichTextToolbar({ lists = true }: { lists?: boolean }) {
  const [pop, setPop] = useState<null | "link" | "tag" | "emoji">(null);
  const [url, setUrl] = useState("");
  const [fallback, setFallback] = useState("");
  const [, force] = useState(0);
  const close = () => setPop(null);

  // Reflect bold/italic/… of the current selection.
  useEffect(() => { const f = () => force((n) => n + 1); document.addEventListener("selectionchange", f); return () => document.removeEventListener("selectionchange", f); }, []);
  const state = (c: string) => { try { return !!editorOf(document.getSelection()?.anchorNode ?? null) && document.queryCommandState(c); } catch { return false; } };

  const openLink = () => { const a = linkAtCaret(); setUrl(a?.getAttribute("href") ?? ""); setPop("link"); };
  useEffect(() => { const f = () => openLink(); window.addEventListener("rte-link", f); return () => window.removeEventListener("rte-link", f); }, []);

  const applyLink = () => {
    let href = url.trim();
    if (!href) return;
    if (!/^(https?:\/\/|mailto:|tel:)/i.test(href)) href = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(href) ? `mailto:${href}` : `https://${href}`;
    const a = linkAtCaret();
    const ed = restore(); if (!ed) return;
    if (a && ed.contains(a)) a.setAttribute("href", href);
    else if (saved?.range.collapsed) document.execCommand("insertHTML", false, `<a href="${escAttr(href)}" target="_blank">${escText(url.trim())}</a>`);
    else document.execCommand("createLink", false, href);
    notify(ed); close();
  };
  const removeLink = () => {
    const a = linkAtCaret(); const ed = restore(); if (!ed) return;
    if (a && ed.contains(a)) a.replaceWith(...Array.from(a.childNodes)); else document.execCommand("unlink");
    notify(ed); close();
  };
  const insertTag = (key: string) => { insertHtml(`${chipHtml(key, fallback.replace(/[{}|<>]/g, "").trim(), true)}${ZWSP}`); setFallback(""); close(); };

  return (
    <div className="flex flex-wrap items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
      <select aria-label="Font size" title="Font size" defaultValue="" onMouseDown={() => { /* keeps the saved selection */ }} onChange={(e) => { if (e.target.value) setFontSize(e.target.value); e.target.value = ""; }} className="h-8 rounded-md border bg-background px-2 text-sm">
        <option value="" disabled>Size</option>
        {SIZES.map((s) => <option key={s} value={s}>{s} px</option>)}
      </select>
      <Sep />
      <Btn label="Bold (Ctrl+B)" active={state("bold")} onClick={() => run("bold")}><Bold className="size-4" /></Btn>
      <Btn label="Italic (Ctrl+I)" active={state("italic")} onClick={() => run("italic")}><Italic className="size-4" /></Btn>
      <Btn label="Underline (Ctrl+U)" active={state("underline")} onClick={() => run("underline")}><Underline className="size-4" /></Btn>
      <Btn label="Strikethrough" active={state("strikeThrough")} onClick={() => run("strikeThrough")}><Strikethrough className="size-4" /></Btn>
      <label title="Text colour" className="relative grid size-8 cursor-pointer place-items-center rounded-md hover:bg-muted" onMouseDown={(e) => e.stopPropagation()}>
        <Baseline className="size-4" /><input type="color" aria-label="Text colour" className="absolute inset-0 cursor-pointer opacity-0" onChange={(e) => run("foreColor", e.target.value)} />
      </label>
      <label title="Highlight" className="relative grid size-8 cursor-pointer place-items-center rounded-md hover:bg-muted">
        <Highlighter className="size-4" /><input type="color" aria-label="Highlight colour" defaultValue="#FEF08A" className="absolute inset-0 cursor-pointer opacity-0" onChange={(e) => run("hiliteColor", e.target.value)} />
      </label>
      <Sep />
      <div className="relative">
        <Btn label="Add link (Ctrl+K)" active={pop === "link"} onClick={openLink}><Link2 className="size-4" /></Btn>
        <Pop open={pop === "link"} onClose={close} className="w-80">
          <p className="mb-1.5 text-xs font-semibold">Link</p>
          <input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); applyLink(); } }} placeholder="https://yourwebsite.com or email address" className="h-9 w-full rounded-md border bg-background px-2 text-sm" />
          <p className="mt-1.5 text-xs text-muted-foreground">Select text first to turn it into a link.</p>
          <div className="mt-2 flex justify-end gap-2">
            {linkAtCaret() && <button type="button" onClick={removeLink} className="inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-sm text-destructive hover:bg-muted"><Unlink className="size-3.5" />Remove</button>}
            <button type="button" onClick={applyLink} disabled={!url.trim()} className="h-8 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground disabled:opacity-50">Apply</button>
          </div>
        </Pop>
      </div>
      <div className="relative">
        <button type="button" title="Insert a contact field" onMouseDown={(e) => e.preventDefault()} onClick={() => setPop(pop === "tag" ? null : "tag")} className={cn("inline-flex h-8 items-center gap-1 rounded-md px-2 text-sm font-medium text-primary hover:bg-muted", pop === "tag" && "bg-muted")}><Braces className="size-4" />Personalise</button>
        <Pop open={pop === "tag"} onClose={close} className="w-72 p-2">
          <p className="px-1.5 pb-1 text-xs font-semibold">Insert contact field</p>
          {MERGE_FIELDS.map((f) => (
            <button key={f.key} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insertTag(f.key)} className="flex w-full items-center justify-between rounded-md px-1.5 py-1.5 text-left text-sm hover:bg-muted">
              <span>{f.label}</span><span className="text-xs text-muted-foreground">e.g. {f.sample}</span>
            </button>
          ))}
          <div className="mt-1 border-t px-1.5 pt-2">
            <label className="text-xs text-muted-foreground">If the contact has no value, show</label>
            <input value={fallback} onChange={(e) => setFallback(e.target.value)} onKeyDown={(e) => e.stopPropagation()} placeholder='e.g. "there"' className="mt-1 h-8 w-full rounded-md border bg-background px-2 text-sm" />
          </div>
        </Pop>
      </div>
      <div className="relative">
        <Btn label="Emoji" active={pop === "emoji"} onClick={() => setPop(pop === "emoji" ? null : "emoji")}><Smile className="size-4" /></Btn>
        <Pop open={pop === "emoji"} onClose={close} className="grid w-64 grid-cols-8 gap-0.5 p-2">
          {EMOJI.map((em) => <button key={em} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { insertHtml(em); close(); }} className="grid size-7 place-items-center rounded text-lg hover:bg-muted">{em}</button>)}
        </Pop>
      </div>
      <Sep />
      <Btn label="Align left" onClick={() => run("justifyLeft")}><AlignLeft className="size-4" /></Btn>
      <Btn label="Align centre" onClick={() => run("justifyCenter")}><AlignCenter className="size-4" /></Btn>
      <Btn label="Align right" onClick={() => run("justifyRight")}><AlignRight className="size-4" /></Btn>
      <Btn label="Justify" onClick={() => run("justifyFull")}><AlignJustify className="size-4" /></Btn>
      {lists && <><Sep />
        <Btn label="Bulleted list" active={state("insertUnorderedList")} onClick={() => run("insertUnorderedList")}><List className="size-4" /></Btn>
        <Btn label="Numbered list" active={state("insertOrderedList")} onClick={() => run("insertOrderedList")}><ListOrdered className="size-4" /></Btn></>}
      <Sep />
      <Btn label="Clear formatting" onClick={() => { run("removeFormat"); run("unlink"); }}><RemoveFormatting className="size-4" /></Btn>
    </div>
  );
}
