// Open and click tracking for sequence emails (server only). Links carry the task id and an HMAC,
// so a link cannot be forged for another lead or turned into an open redirect.
import { PUBLIC_APP_URL } from "./public-url";

const enc = new TextEncoder();

async function sign(body: string) {
  const raw = process.env["INTEGRATIONS_ENCRYPTION_KEY"];
  if (!raw) throw new Error("Encryption key is not configured");
  const key = await crypto.subtle.importKey("raw", enc.encode(`email-tracking:${raw}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(body)));
  return Array.from(sig.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function verifyTracking(task: string, kind: "o" | "c", sig: string, url = "") {
  if (!/^[0-9a-f-]{36}$/i.test(task) || !/^[0-9a-f]{32}$/.test(sig)) return false;
  return same(await sign(`${kind}:${task}:${url}`), sig);
}

const base = () => `${PUBLIC_APP_URL}/api/public/track/email`;

/** Adds the open pixel and rewrites links for click tracking, as the campaign asks. */
export async function decorateEmail(html: string, task: string, opts: { opens?: boolean | undefined; clicks?: boolean | undefined }) {
  let out = html;
  if (opts.clicks) {
    const urls = [...new Set([...out.matchAll(/href="(https?:\/\/[^"]+)"/gi)].map((m) => m[1] as string))];
    for (const u of urls) {
      const real = u.replaceAll("&amp;", "&");
      const link = `${base()}?k=c&t=${task}&s=${await sign(`c:${task}:${real}`)}&u=${encodeURIComponent(real)}`;
      out = out.split(`href="${u}"`).join(`href="${link.replaceAll("&", "&amp;")}"`);
    }
  }
  if (opts.opens) {
    const pixel = `<img src="${`${base()}?k=o&t=${task}&s=${await sign(`o:${task}:`)}`.replaceAll("&", "&amp;")}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0">`;
    out = /<\/div>\s*$/.test(out) ? out.replace(/<\/div>\s*$/, `${pixel}</div>`) : out + pixel;
  }
  return out;
}

/** Plain-text email body to HTML: escaped, line breaks kept, bare links clickable. */
export function textToHtml(text: string) {
  const esc = text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
  return esc.replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]/g, (u) => `<a href="${u}">${u}</a>`).replace(/\n/g, "<br>");
}
