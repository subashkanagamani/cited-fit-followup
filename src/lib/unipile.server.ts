// Unipile LinkedIn automation (server only).
import { loadIntegration } from "./providers.server";

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export const normalizeDsn = (dsn: string) => dsn.trim().replace(/^https?:\/\//, "").replace(/\/+$/, "").replace(/\/api\/v1$/, "");

export async function unipileCall(dsn: string, apiKey: string, path: string, init: RequestInit = {}) {
  const res = await fetch(`https://${normalizeDsn(dsn)}/api/v1${path}`, {
    ...init,
    headers: { "X-API-KEY": apiKey, accept: "application/json", ...(init.body && !(init.body instanceof FormData) ? { "content-type": "application/json" } : {}), ...(init.headers ?? {}) },
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try { json = text ? JSON.parse(text) : {}; } catch { /* not json */ }
  if (!res.ok) {
    const msg = (json["detail"] as string) ?? (json["title"] as string) ?? (json["message"] as string) ?? text ?? res.statusText;
    throw new Error(`LinkedIn (Unipile) error ${res.status}: ${String(msg).slice(0, 300)}`);
  }
  return json;
}

export async function loadUnipile() {
  const u = await loadIntegration<{ api_key: string }>("unipile");
  if (!u) return null;
  const dsn = u.config["dsn"]!;
  return { dsn, call: (path: string, init?: RequestInit) => unipileCall(dsn, u.secret.api_key, path, init) };
}

const slugOf = (url: string) => /linkedin\.com\/in\/([^/?#]+)/i.exec(url)?.[1] ? decodeURIComponent(/linkedin\.com\/in\/([^/?#]+)/i.exec(url)![1]!) : null;
const fill = (s: string, c: Record<string, unknown> | null) => s.replace(/\{\{\s*first_name\s*\}\}/g, String(c?.["first_name"] ?? ""));
const DAY = 24 * 3600 * 1000;
const LIMIT_KEY: Record<string, "daily_invites" | "daily_views" | "daily_messages"> = {
  view_profile: "daily_views", send_invitation: "daily_invites", send_invitation_plain: "daily_invites", send_message: "daily_messages", withdraw_invitation: "daily_invites",
};

/** Runs up to `max` due automated LinkedIn tasks. Safe to call repeatedly. */
export async function runDueLinkedinTasks(max = 5, onlyCampaign?: string) {
  const u = await loadUnipile();
  if (!u) return { processed: 0, note: "Unipile not connected" };
  const db = await admin();
  let q = db.from("linkedin_tasks").select("*").eq("status", "pending").eq("automated", true).lte("due_at", new Date().toISOString()).order("due_at").limit(max);
  if (onlyCampaign) q = q.eq("campaign_id", onlyCampaign);
  const { data: tasks } = await q;
  let processed = 0;
  const startOfDay = new Date(); startOfDay.setUTCHours(0, 0, 0, 0);

  for (const t of tasks ?? []) {
    const now = new Date().toISOString();
    const later = (ms: number, extra: Record<string, unknown> = {}) => db.from("linkedin_tasks").update({ due_at: new Date(Date.now() + ms).toISOString(), ...extra }).eq("id", t.id);
    const fail = (error: string) => db.from("linkedin_tasks").update({ status: "failed", error: error.slice(0, 500), done_at: now }).eq("id", t.id);
    try {
      const { data: acct } = await db.from("unipile_accounts").select("*").eq("id", t.sender_account_id ?? "").maybeSingle();
      if (!acct) { await fail("The LinkedIn account for this sequence is no longer connected."); continue; }
      // Daily safety limit per account.
      const lk = LIMIT_KEY[t.action] ?? "daily_invites";
      const sameBucket = Object.entries(LIMIT_KEY).filter(([, v]) => v === lk).map(([k]) => k);
      const { count } = await db.from("linkedin_tasks").select("id", { count: "exact", head: true })
        .eq("sender_account_id", acct.id).eq("status", "done").in("action", sameBucket).gte("done_at", startOfDay.toISOString());
      if ((count ?? 0) >= acct[lk]) { await later(DAY / 2); continue; }

      const { data: contact } = t.contact_id ? await db.from("contacts").select("id, first_name, linkedin_url").eq("id", t.contact_id).maybeSingle() : { data: null };
      const slug = contact?.linkedin_url ? slugOf(contact.linkedin_url) : null;
      if (!slug) { await fail("Contact has no valid LinkedIn profile URL (linkedin.com/in/…)."); continue; }
      const aid = encodeURIComponent(acct.unipile_account_id);
      // Fetching the profile also registers a profile view.
      const profile = await u.call(`/users/${encodeURIComponent(slug)}?account_id=${aid}`);
      const providerId = String(profile["provider_id"] ?? "");
      const connected = profile["network_distance"] === "FIRST_DEGREE" || profile["is_relationship"] === true;
      const text = fill(t.message || "", contact);

      if (t.action === "view_profile") {
        // done
      } else if (t.action === "send_invitation" || t.action === "send_invitation_plain") {
        if (connected) { await db.from("linkedin_tasks").update({ status: "skipped", error: "Already connected", done_at: now }).eq("id", t.id); processed++; continue; }
        const body: Record<string, string> = { provider_id: providerId, account_id: acct.unipile_account_id };
        if (t.action === "send_invitation" && text.trim()) body["message"] = text.slice(0, 300);
        await u.call("/users/invite", { method: "POST", body: JSON.stringify(body) });
      } else if (t.action === "send_message") {
        if (!connected) {
          if (t.attempts >= 6) { await db.from("linkedin_tasks").update({ status: "skipped", error: "Not connected after a week of waiting", done_at: now }).eq("id", t.id); continue; }
          await later(DAY, { attempts: t.attempts + 1, error: "Waiting for the connection request to be accepted" });
          continue;
        }
        if (!text.trim()) { await fail("Message text is empty."); continue; }
        const fd = new FormData();
        fd.append("account_id", acct.unipile_account_id);
        fd.append("attendees_ids", providerId);
        fd.append("text", text);
        await u.call("/chats", { method: "POST", body: fd });
      } else if (t.action === "withdraw_invitation") {
        const sent = await u.call(`/users/invite/sent?account_id=${aid}&limit=100`);
        const items = (sent["items"] as Record<string, unknown>[] | undefined) ?? [];
        const inv = items.find((i) => [i["invited_user_id"], i["invited_user_public_id"], i["provider_id"]].some((v) => v === providerId || v === slug));
        if (!inv) { await db.from("linkedin_tasks").update({ status: "skipped", error: connected ? "Already accepted" : "No pending request found", done_at: now }).eq("id", t.id); processed++; continue; }
        await u.call(`/users/invite/sent/${encodeURIComponent(String(inv["id"]))}?account_id=${aid}`, { method: "DELETE" });
      } else { await fail(`Unknown step ${t.action}`); continue; }

      await db.from("linkedin_tasks").update({ status: "done", error: null, done_at: now }).eq("id", t.id);
      if (t.contact_id) await db.from("activities").insert({ entity_type: "contact", entity_id: t.contact_id, kind: `linkedin_${t.action}`, summary: `LinkedIn (auto): ${t.action.replace(/_/g, " ")}`, owner_id: t.owner_id });
      if (t.action.startsWith("send_invitation")) {
        const { count: c2 } = await db.from("linkedin_tasks").select("id", { count: "exact", head: true }).eq("campaign_id", t.campaign_id).in("action", ["send_invitation", "send_invitation_plain"]).eq("status", "done");
        await db.from("linkedin_campaigns").update({ requests_sent: c2 ?? 0 }).eq("id", t.campaign_id);
      }
      processed++;
    } catch (e) {
      const msg = (e as Error).message;
      if (/ 429| 5\d\d/.test(msg) && t.attempts < 3) await later(3600 * 1000, { attempts: t.attempts + 1, error: msg.slice(0, 500) });
      else await fail(msg);
    }
  }
  return { processed };
}
