// Direct mailbox sending (server only): Google, Microsoft and any SMTP provider.
import { open } from "./secure-box.server";
import { buildMime, smtpSend, type SmtpConfig } from "./smtp.server";
import { normalizedEmail, threadReference, type ThreadMessage } from './email-inbox';

export const GATEWAY_BASE_URL = "https://connector-gateway.lovable.dev";
export const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/userinfo.profile",
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/gmail.readonly",
];
export const MICROSOFT_SCOPES = ["openid", "profile", "email", "offline_access", "User.Read", "Mail.Send", "Mail.Read"];
export const CONNECTOR: Record<"GOOGLE" | "OUTLOOK", { id: string; env: string; scopes: string[] }> = {
  GOOGLE: { id: "google_mail", env: "GOOGLE_MAIL_APP_USER_CONNECTOR_CLIENT_API_KEY", scopes: GOOGLE_SCOPES },
  OUTLOOK: { id: "microsoft_outlook", env: "MICROSOFT_OUTLOOK_APP_USER_CONNECTOR_CLIENT_API_KEY", scopes: MICROSOFT_SCOPES },
};

export type MailboxRow = { provider: string; email: string; name: string; secret_ciphertext: string | null };
type Secret = { kind: "oauth"; key: string } | ({ kind: "smtp"; imap?: { host: string; port: number } } & SmtpConfig);

export class ReconnectNeeded extends Error {}

async function secretOf(mb: MailboxRow) {
  if (!mb.secret_ciphertext) throw new ReconnectNeeded("This email account needs to be reconnected");
  return open<Secret>(mb.secret_ciphertext);
}

async function gw(mb: MailboxRow, key: string, path: string, init?: RequestInit) {
  const { callAsAppUser, appUserReconnectRequired } = await import("@/integrations/lovable/appUserConnector");
  const c = CONNECTOR[mb.provider as "GOOGLE" | "OUTLOOK"];
  const res = await callAsAppUser({ gatewayBaseUrl: GATEWAY_BASE_URL, connectionAPIKey: key, connectorId: c.id, path, ...(init ? { init } : {}), requiredScopes: c.scopes });
  if (await appUserReconnectRequired(res)) throw new ReconnectNeeded("Your email access needs to be renewed — reconnect this account");
  if (!res.ok) { const t = await res.text(); console.error(`Mail provider error [${res.status}]: ${t}`); throw new Error(`Email provider error [${res.status}]: ${t.slice(0, 250)}`); }
  return res;
}

const b64url = (s: string) => btoa(Array.from(new TextEncoder().encode(s), (b) => String.fromCharCode(b)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** Returns a reference used to thread the next email. */
export async function sendFromMailbox(mb: MailboxRow, to: { email: string; name: string }, subject: string, html: string, thread?: string | null): Promise<string> {
  const s = await secretOf(mb);
  const domain = mb.email.split("@")[1] || "mail.local";
  const messageId = `<${crypto.randomUUID()}@${domain}>`;
  const prev = thread ? (JSON.parse(thread) as { mid?: string; tid?: string }) : null;
  if (s.kind === "smtp") {
    const mime = buildMime({ from: mb.email, fromName: mb.name, to: to.email, subject, html, messageId, inReplyTo: prev?.mid ?? null });
    await smtpSend(s, mb.email, to.email, mime);
    return JSON.stringify({ mid: messageId });
  }
  if (mb.provider === "GOOGLE") {
    const mime = buildMime({ from: mb.email, fromName: mb.name, to: to.email, subject, html, messageId, inReplyTo: prev?.mid ?? null });
    const res = await gw(mb, s.key, "/gmail/v1/users/me/messages/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ raw: b64url(mime), ...(prev?.tid ? { threadId: prev.tid } : {}) }) });
    const j = (await res.json()) as { threadId?: string };
    return JSON.stringify({ mid: prev?.mid ?? messageId, tid: j.threadId ?? prev?.tid });
  }
  // Microsoft: reply into the saved conversation when we have one, so follow-ups stay threaded.
  if (prev?.tid) {
    const f = encodeURIComponent(`conversationId eq '${prev.tid.replace(/'/g, "''")}'`);
    const found = (await (await gw(mb, s.key, `/me/messages?$top=1&$orderby=receivedDateTime desc&$select=id&$filter=${f}`)).json()) as { value?: { id: string }[] };
    const lastId = found.value?.[0]?.id;
    if (lastId) {
      await gw(mb, s.key, `/me/messages/${encodeURIComponent(lastId)}/reply`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ comment: html }) });
      return JSON.stringify({ tid: prev.tid });
    }
  }
  const res = await gw(mb, s.key, "/me/messages", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subject, body: { contentType: "HTML", content: html }, toRecipients: [{ emailAddress: { address: to.email, name: to.name || to.email } }] }) });
  const draft = (await res.json()) as { id: string; conversationId?: string };
  await gw(mb, s.key, `/me/messages/${encodeURIComponent(draft.id)}/send`, { method: "POST" });
  return JSON.stringify({ tid: draft.conversationId });
}

/** Fail closed when reply detection is unsupported or unavailable. */
export async function contactReplied(mb: MailboxRow, email: string, since: string) {
  const s = await secretOf(mb);
  if (s.kind === "smtp") {
    if (!s.imap) throw new Error("This mailbox was connected without IMAP, so replies can't be checked. Reconnect it with IMAP (Gmail and Outlook fill this in for you).");
    const { imapHasMessageFrom } = await import("./imap.server");
    return imapHasMessageFrom({ host: s.imap.host, port: s.imap.port, username: s.username, password: s.password }, email, since);
  }
  try {
    if (mb.provider === "GOOGLE") {
      const q = encodeURIComponent(`from:${email} after:${Math.floor(new Date(since).getTime() / 1000)}`);
      const j = (await (await gw(mb, s.key, `/gmail/v1/users/me/messages?maxResults=1&q=${q}`)).json()) as { resultSizeEstimate?: number; messages?: unknown[] };
      return !!j.messages?.length;
    }
    const f = encodeURIComponent(`from/emailAddress/address eq '${email.replace(/'/g, "''")}' and receivedDateTime ge ${new Date(since).toISOString()}`);
    const j = (await (await gw(mb, s.key, `/me/messages?$top=1&$select=id&$filter=${f}`)).json()) as { value?: unknown[] };
    return !!j.value?.length;
  } catch (e) { throw e; }
}

export async function providerProfile(provider: "GOOGLE" | "OUTLOOK", key: string) {
  const mb = { provider, email: "", name: "", secret_ciphertext: null };
  if (provider === "GOOGLE") {
    const j = (await (await gw(mb, key, "/gmail/v1/users/me/profile")).json()) as { emailAddress: string };
    return { email: j.emailAddress, name: "" };
  }
  const j = (await (await gw(mb, key, "/me?$select=mail,userPrincipalName,displayName")).json()) as { mail?: string; userPrincipalName?: string; displayName?: string };
  return { email: j.mail || j.userPrincipalName || "", name: j.displayName ?? "" };
}

type GmailPart = { mimeType?: string; body?: { data?: string }; parts?: GmailPart[]; headers?: { name: string; value: string }[] };
const decodeBody = (s: string) => {
  const raw = s.replace(/-/g, '+').replace(/_/g, '/');
  return new TextDecoder().decode(Uint8Array.from(atob(raw.padEnd(Math.ceil(raw.length / 4) * 4, '=')), c => c.charCodeAt(0)));
};
function partText(part: GmailPart): string {
  if (part.mimeType === 'text/plain' && part.body?.data) return decodeBody(part.body.data);
  const plain = (part.parts ?? []).map(partText).filter(Boolean);
  if (plain.length) return plain.join('\n');
  if (part.mimeType === 'text/html' && part.body?.data) return decodeBody(part.body.data).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
  return '';
}

/** Read only the enrolled provider thread; never perform a mailbox-wide contact match. */
export async function readMailboxThread(mb: MailboxRow, ref: string): Promise<ThreadMessage[]> {
  const prev = threadReference(ref);
  if (!prev) throw new Error('This enrollment has no readable provider thread');
  const s = await secretOf(mb);
  if (s.kind !== 'oauth') throw new Error('SMTP sends only; Google or Microsoft access is required to read replies');
  if (mb.provider === 'GOOGLE') {
    const j = await (await gw(mb, s.key, `/gmail/v1/users/me/threads/${encodeURIComponent(prev.tid)}?format=full`)).json() as { messages?: { id: string; internalDate: string; payload: GmailPart }[] };
    return (j.messages ?? []).map(m => {
      const header = (name: string) => m.payload.headers?.find(h => h.name.toLowerCase() === name)?.value ?? '';
      const from = normalizedEmail(header('from'));
      return { providerId: m.id, at: new Date(Number(m.internalDate)).toISOString(), from, body: partText(m.payload).slice(0, 100000), subject: header('subject'), inbound: from !== normalizedEmail(mb.email), messageId: header('message-id') || null };
    });
  }
  const f = encodeURIComponent(`conversationId eq '${prev.tid.replace(/'/g, "''")}'`);
  const j = await (await gw(mb, s.key, `/me/messages?$top=100&$select=id,receivedDateTime,from,body,subject,internetMessageId&$filter=${f}`, { headers: { Prefer: 'outlook.body-content-type="text"' } })).json() as { value?: { id: string; receivedDateTime: string; from?: { emailAddress?: { address?: string } }; body?: { content?: string }; subject?: string; internetMessageId?: string }[] };
  return (j.value ?? []).map(m => {
    const from = normalizedEmail(m.from?.emailAddress?.address ?? '');
    return { providerId: m.id, at: new Date(m.receivedDateTime).toISOString(), from, body: (m.body?.content ?? '').slice(0, 100000), subject: m.subject ?? '', inbound: from !== normalizedEmail(mb.email), messageId: m.internetMessageId ?? null };
  });
}

export async function replyToMailboxThread(mb: MailboxRow, inboundId: string, to: { email: string; name: string }, subject: string, html: string, ref: string) {
  const s = await secretOf(mb);
  if (s.kind !== 'oauth') throw new Error('This mailbox cannot read or reply to provider threads');
  if (mb.provider === 'OUTLOOK') {
    await gw(mb, s.key, `/me/messages/${encodeURIComponent(inboundId)}/reply`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: { body: { contentType: 'HTML', content: html } } }) });
    return ref;
  }
  return sendFromMailbox(mb, to, subject, html, ref);
}
