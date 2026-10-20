import { AwsClient } from "aws4fetch";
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
export async function resendCheck(apiKey: string) {
  const res = await fetch("https://api.resend.com/domains", { headers: { Authorization: `Bearer ${apiKey}` } });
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
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject, html, headers, text: html.replace(/<br>/g, "\n").replace(/<[^>]+>/g, "") }),
  });
  if (!res.ok) throw new Error(`Resend [${res.status}]: ${await readError(res)}`);
  return ((await res.json()) as { id: string }).id;
}

// ---------- Amazon SES (legacy) ----------
export function sesClient(secret: { access_key_id: string; secret_access_key: string }, region: string) {
  return new AwsClient({ accessKeyId: secret.access_key_id, secretAccessKey: secret.secret_access_key, region, service: "ses" });
}

export async function sesCheck(secret: { access_key_id: string; secret_access_key: string }, region: string) {
  const res = await sesClient(secret, region).fetch(`https://email.${region}.amazonaws.com/v2/email/account`);
  if (!res.ok) throw new Error(`Amazon SES rejected these details: ${await readError(res)}`);
  const j = (await res.json()) as { ProductionAccessEnabled?: boolean; SendQuota?: { Max24HourSend?: number } };
  return { production: !!j.ProductionAccessEnabled, dailyQuota: j.SendQuota?.Max24HourSend ?? 0 };
}

export async function sesSend(
  aws: AwsClient, region: string, from: string, to: string, subject: string, html: string,
) {
  const res = await aws.fetch(`https://email.${region}.amazonaws.com/v2/email/outbound-emails`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      FromEmailAddress: from,
      Destination: { ToAddresses: [to] },
      Content: { Simple: { Subject: { Data: subject }, Body: { Html: { Data: html }, Text: { Data: html.replace(/<[^>]+>/g, "") } } } },
    }),
  });
  if (!res.ok) throw new Error(await readError(res));
  return ((await res.json()) as { MessageId: string }).MessageId;
}

// ---------- WhatsApp (Meta Cloud API) ----------
export async function waCheck(token: string, phoneNumberId: string) {
  const res = await fetch(`${GRAPH}/${phoneNumberId}?fields=display_phone_number,verified_name,quality_rating`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`Meta rejected these details: ${await readError(res)}`);
  return (await res.json()) as { display_phone_number: string; verified_name: string; quality_rating?: string };
}

export async function waTemplates(token: string, wabaId: string) {
  const res = await fetch(`${GRAPH}/${wabaId}/message_templates?fields=name,language,status,category,components&limit=200`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`Couldn't load templates: ${await readError(res)}`);
  const j = (await res.json()) as { data: { name: string; language: string; status: string; category: string; components: { type: string; text?: string }[] }[] };
  return j.data.map((t) => ({
    name: t.name, language: t.language, status: t.status, category: t.category,
    body: t.components.find((c) => c.type === "BODY")?.text ?? "",
  }));
}

export async function waSendTemplate(token: string, phoneNumberId: string, to: string, name: string, language: string, params: string[]) {
  const res = await fetch(`${GRAPH}/${phoneNumberId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp", to, type: "template",
      template: {
        name, language: { code: language },
        ...(params.length ? { components: [{ type: "body", parameters: params.map((text) => ({ type: "text", text })) }] } : {}),
      },
    }),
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
