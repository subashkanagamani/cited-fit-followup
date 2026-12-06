// Automatic WhatsApp replies and STOP/START handling for one inbound message (server only).
// Called by the webhook only for a message it stored for the first time, so a Meta retry never
// sends a second reply.
import { decideReply, parseAutomation } from "./whatsapp-automation";

type Contact = { id: string } | null | undefined;

export async function handleInboundAutomation(ws: string, phoneNumberId: string, from: string, text: string | undefined, inboundId: string, contact: Contact) {
  if (!text) return;
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { loadIntegration, waSendText } = await import("./providers.server");
  const wa = await loadIntegration<{ access_token?: string }>("whatsapp", ws);
  const token = wa?.secret.access_token;
  if (!wa || !token) return;
  const automation = parseAutomation(wa.config["automation"]);
  const now = new Date();
  const decision = decideReply(automation, text, now);
  if (decision.kind === "none") return;

  if (decision.kind === "optout" || decision.kind === "optin") {
    if (contact) {
      const optIn = decision.kind === "optin";
      await db.from("contacts").update({ whatsapp_opt_in: optIn }).eq("id", contact.id).eq("workspace_id", ws);
      await db.from("activities").insert({ workspace_id: ws, entity_type: "contact", entity_id: contact.id, kind: optIn ? "whatsapp_opted_in" : "whatsapp_opted_out", summary: optIn ? "Subscribed again on WhatsApp (replied START)" : "Unsubscribed from WhatsApp (replied STOP)" });
    }
  } else {
    if (contact) {
      const { data: allowed } = await db.rpc("outreach_contact_allowed", { _contact: contact.id });
      if (allowed === false) return;
    }
    // Don't repeat the same automatic reply to one person within 12 hours (away) or 10 minutes (keywords).
    const since = new Date(now.getTime() - (decision.kind === "away" ? 12 * 3600000 : 600000)).toISOString();
    const { count } = await db.from("whatsapp_messages").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("address", from).eq("direction", "outbound").eq("body", decision.reply ?? "").gte("created_at", since);
    if (count) return;
  }
  if (!decision.reply) return;
  const id = await waSendText(token, phoneNumberId, from, decision.reply);
  await db.from("whatsapp_messages").insert({ workspace_id: ws, phone_number_id: phoneNumberId, address: from, contact_id: contact?.id ?? null, direction: "outbound", body: decision.reply, provider_message_id: id, status: "sent", request_key: `auto:${inboundId}` } as never);
}
