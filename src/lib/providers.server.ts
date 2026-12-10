import { open } from "./secure-box.server";

export const GRAPH = "https://graph.facebook.com/v21.0";

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

// Platform-managed providers (unipile, runner) live on the legacy workspace.
export const PLATFORM_WORKSPACE_ID = "11111111-1111-4111-8111-111111111111";

export async function loadIntegration<S = Record<string, string>>(provider: string, workspaceId: string) {
  const db = await admin();
  const { data } = await db.from("integrations").select("*").eq("provider", provider).eq("workspace_id", workspaceId).maybeSingle();
  if (!data || !data.secret_ciphertext) return null;
  return { config: data.config as Record<string, string>, secret: await open<S>(data.secret_ciphertext) };
}

async function readError(res: Response) {
  const text = await res.text();
  try {
    const j = JSON.parse(text);
    return j.error?.message ?? j.message ?? j.error_description ?? text;
  } catch {
    return text || res.statusText;
  }
}

// ---------- Resend ----------
const RESEND_GATEWAY_URL = "https://connector-gateway.lovable.dev/resend";

/** Routes Lovable connector keys through the gateway and direct workspace keys to Resend. */
export async function resendFetch(apiKey: string, path: string, init: RequestInit = {}) {
  const useGateway = apiKey.startsWith("lovc_") || (Boolean(process.env["RESEND_API_KEY"]) && apiKey === process.env["RESEND_API_KEY"]);
  const headers = new Headers(init.headers);
  if (useGateway) {
    const lovableKey = process.env["LOVABLE_API_KEY"];
    if (!lovableKey) throw new Error("LOVABLE_API_KEY is not configured");
    headers.set("Authorization", `Bearer ${lovableKey}`);
    headers.set("X-Connection-Api-Key", apiKey);
    return fetch(`${RESEND_GATEWAY_URL}${path}`, { ...init, headers });
  }
  headers.set("Authorization", `Bearer ${apiKey}`);
  return fetch(`https://api.resend.com${path}`, { ...init, headers });
}

export async function resendCheck(apiKey: string) {
  const res = await resendFetch(apiKey, "/domains");
  if (res.ok) {
    const j = (await res.json()) as { data?: { name: string; status: string }[] };
    return { domains: (j.data ?? []).filter((d) => d.status === "verified").map((d) => d.name) };
  }
  const msg = await readError(res);
  // Sending-only keys can't list domains but are still valid for sending.
  if (res.status === 401 && /restricted/i.test(msg)) return { domains: [] as string[] };
  throw new Error(`Resend rejected this API key: ${msg}`);
}

export async function resendSend(apiKey: string, from: string, to: string, subject: string, html: string, headers?: Record<string, string>) {
  const res = await resendFetch(apiKey, "/emails", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject, html, headers, text: html.replace(/<br>/g, "\n").replace(/<[^>]+>/g, "") }),
  });
  if (!res.ok) throw new Error(`Resend [${res.status}]: ${await readError(res)}`);
  return ((await res.json()) as { id: string }).id;
}

// ---------- WhatsApp (Meta Cloud API) ----------
export async function waCheck(token: string, phoneNumberId: string) {
  const res = await fetch(`${GRAPH}/${phoneNumberId}?fields=display_phone_number,verified_name,quality_rating`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`Meta rejected these details: ${await readError(res)}`);
  return (await res.json()) as { display_phone_number: string; verified_name: string; quality_rating?: string };
}

export type WaComponent = { type: string; format?: string; text?: string; buttons?: { type: string; text: string; url?: string; phone_number?: string }[]; example?: unknown };

export async function waTemplates(token: string, wabaId: string) {
  const res = await fetch(`${GRAPH}/${wabaId}/message_templates?fields=id,name,language,status,category,components,rejected_reason,quality_score&limit=200`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`Couldn't load templates: ${await readError(res)}`);
  const j = (await res.json()) as { data: { id: string; name: string; language: string; status: string; category: string; components: WaComponent[]; rejected_reason?: string }[] };
  return j.data.map((t) => ({
    id: t.id, name: t.name, language: t.language, status: t.status, category: t.category,
    body: t.components.find((c) => c.type === "BODY")?.text ?? "",
    header: (() => {
      const header = t.components.find((c) => c.type === "HEADER");
      if (!header) return null;
      return { type: header.type, format: header.format ?? "", text: header.text ?? "", buttons: header.buttons ?? [] };
    })(),
    footer: t.components.find((c) => c.type === "FOOTER")?.text ?? "",
    buttons: t.components.find((c) => c.type === "BUTTONS")?.buttons ?? [],
    rejectedReason: t.rejected_reason && t.rejected_reason !== "NONE" ? t.rejected_reason : "",
  }));
}

/** Number details shown on the WhatsApp page: display number, business name, quality and daily limit. */
export async function waPhoneInfo(token: string, phoneNumberId: string) {
  const res = await fetch(`${GRAPH}/${phoneNumberId}?fields=display_phone_number,verified_name,quality_rating,messaging_limit_tier,name_status`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Couldn't read the WhatsApp number: ${await readError(res)}`);
  return (await res.json()) as { display_phone_number: string; verified_name: string; quality_rating?: string; messaging_limit_tier?: string; name_status?: string };
}

/** Submits a new message template to Meta for review. */
export async function waCreateTemplate(token: string, wabaId: string, template: { name: string; language: string; category: string; components: unknown[] }) {
  const res = await fetch(`${GRAPH}/${wabaId}/message_templates`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(template),
  });
  if (!res.ok) throw new Error(`Meta didn't accept this template: ${await readError(res)}`);
  return (await res.json()) as { id: string; status: string; category: string };
}

export async function waSendTemplate(token: string, phoneNumberId: string, to: string, name: string, language: string, params: string[], header?: { type: "image" | "video" | "document"; link: string } | null) {
  const components: unknown[] = [];
  if (header?.link) components.push({ type: "header", parameters: [{ type: header.type, [header.type]: { link: header.link } }] });
  if (params.length) components.push({ type: "body", parameters: params.map((text) => ({ type: "text", text })) });
  const res = await fetch(`${GRAPH}/${phoneNumberId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp", to, type: "template",
      template: { name, language: { code: language }, ...(components.length ? { components } : {}) },
    }),
  });
  if (!res.ok) throw new Error(await readError(res));
  return ((await res.json()) as { messages: { id: string }[] }).messages[0]!.id;
}

/** A free-form text reply. Meta allows these only within 24 hours of the person's last message. */
export async function waSendText(token: string, phoneNumberId: string, to: string, text: string) {
  const res = await fetch(`${GRAPH}/${phoneNumberId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to, type: "text", text: { preview_url: false, body: text.slice(0, 4096) } }),
  });
  if (!res.ok) throw new Error(await readError(res));
  return ((await res.json()) as { messages: { id: string }[] }).messages[0]!.id;
}

// ---------- LinkedIn ----------
export const LI_SCOPES = "openid profile email w_member_social";

export function liVersion() {
  const d = new Date();
  d.setUTCMonth(d.getUTCMonth() - 3);
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export async function liExchange(code: string, redirectUri: string, clientId: string, clientSecret: string) {
  const res = await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirectUri, client_id: clientId, client_secret: clientSecret }),
  });
  if (!res.ok) throw new Error(`LinkedIn sign-in failed: ${await readError(res)}`);
  return (await res.json()) as { access_token: string; expires_in: number; scope?: string };
}

export async function liUserinfo(token: string) {
  const res = await fetch("https://api.linkedin.com/v2/userinfo", { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Couldn't read LinkedIn profile: ${await readError(res)}`);
  return (await res.json()) as { sub: string; name?: string; email?: string; picture?: string };
}

export async function liPublish(token: string, memberSub: string, text: string) {
  const res = await fetch("https://api.linkedin.com/rest/posts", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`, "content-type": "application/json",
      "LinkedIn-Version": liVersion(), "X-Restli-Protocol-Version": "2.0.0",
    },
    body: JSON.stringify({
      author: `urn:li:person:${memberSub}`, commentary: text, visibility: "PUBLIC",
      distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
      lifecycleState: "PUBLISHED", isReshareDisabledByAuthor: false,
    }),
  });
  if (!res.ok) throw new Error(`LinkedIn rejected the post: ${await readError(res)}`);
  return res.headers.get("x-restli-id") ?? "";
}
