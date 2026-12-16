// Automatic WhatsApp replies for one inbound message (server only): STOP/START, keyword replies, the welcome
// message, the away message and the AI assistant. Called by the webhook only for a message it stored for the first
// time, so a Meta retry never sends a second reply. Every reply is inside the 24-hour window the person just opened.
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
  const { count: inboundCount } = await db.from("whatsapp_messages").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("address", from).eq("direction", "inbound");
  const decision = decideReply(automation, text, now, (inboundCount ?? 0) <= 1);

  const send = async (body: string, kind: "text" | "ai", key: string) => {
    const id = await waSendText(token, phoneNumberId, from, body);
    await db.from("whatsapp_messages").insert({ workspace_id: ws, phone_number_id: phoneNumberId, address: from, contact_id: contact?.id ?? null, direction: "outbound", body, provider_message_id: id, status: "sent", request_key: key, kind } as never);
  };

  if (decision.kind === "optout" || decision.kind === "optin") {
    if (contact) {
      const optIn = decision.kind === "optin";
      await db.from("contacts").update({ whatsapp_opt_in: optIn }).eq("id", contact.id).eq("workspace_id", ws);
      await db.from("activities").insert({ workspace_id: ws, entity_type: "contact", entity_id: contact.id, kind: optIn ? "whatsapp_opted_in" : "whatsapp_opted_out", summary: optIn ? "Subscribed again on WhatsApp (replied START)" : "Unsubscribed from WhatsApp (replied STOP)" });
    }
    if (decision.reply) await send(decision.reply, "text", `auto:${inboundId}`);
    return;
  }

  if (contact) {
    const { data: allowed } = await db.rpc("outreach_contact_allowed", { _contact: contact.id });
    if (allowed === false) return;
  }

  if (decision.kind !== "none" && decision.reply) {
    // Don't repeat the same automatic reply to one person within 12 hours (away) or 10 minutes (keywords).
    const since = new Date(now.getTime() - (decision.kind === "away" ? 12 * 3600000 : 600000)).toISOString();
    const { count } = await db.from("whatsapp_messages").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("address", from).eq("direction", "outbound").eq("body", decision.reply).gte("created_at", since);
    if (!count) await send(decision.reply, "text", `auto:${inboundId}`);
    // A keyword reply answers the message; the welcome message greets and the AI may still answer the question.
    if (decision.kind !== "welcome") return;
  }

  if (automation.ai.enabled) await aiAnswer(ws, phoneNumberId, from, inboundId, contact, automation.ai.handoff_text, send).catch(e => console.error("WhatsApp AI reply failed", (e as Error).message));
}

/** The website-chat assistant answering on WhatsApp, from the same Knowledge and settings, until a teammate takes over. */
async function aiAnswer(ws: string, phoneNumberId: string, from: string, inboundId: string, contact: Contact, handoffText: string, send: (body: string, kind: "text" | "ai", key: string) => Promise<void>) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data: conv } = await db.from("whatsapp_conversations" as never).select("id,mode,status,assigned_to").eq("workspace_id", ws).eq("address", from).maybeSingle() as { data: { id: string; mode: string; status: string; assigned_to: string | null } | null };
  if (!conv || conv.mode !== "ai" || conv.assigned_to) return;
  const bot = await import("./chat-bot.server");
  const d = await bot.db();
  const { data: w } = await d.from("chat_widgets").select("*").eq("workspace_id", ws).maybeSingle();
  if (!w) return;
  const widget = w as import("./chat-bot.server").Widget;

  // One AI budget for website chat and WhatsApp together.
  const monthStart = new Date(); monthStart.setUTCDate(1); monthStart.setUTCHours(0, 0, 0, 0);
  const [{ count: webUsed }, { count: waUsed }] = await Promise.all([
    d.from("chat_messages").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("role", "bot").gte("created_at", monthStart.toISOString()),
    db.from("whatsapp_messages").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("kind" as never, "ai").gte("created_at", monthStart.toISOString()),
  ]);
  const handoff = async () => {
    await db.from("whatsapp_conversations" as never).update({ mode: "human" } as never).eq("id", conv.id);
    if (handoffText) await send(handoffText, "text", `handoff:${inboundId}`);
    await db.from("workspace_notifications").insert({ workspace_id: ws, kind: "website_chat", event_key: `wa-handoff:${inboundId}`, title: "WhatsApp chat waiting for your team", message: `The AI assistant handed a WhatsApp conversation (+${from}) to your team.` } as never);
  };
  if ((webUsed ?? 0) + (waUsed ?? 0) >= widget.monthly_ai_cap) { await handoff(); return; }

  const { data: hist } = await db.from("whatsapp_messages").select("direction,body,kind,created_at").eq("workspace_id", ws).eq("address", from).order("created_at", { ascending: false }).limit(16);
  const history = ((hist ?? []) as { direction: string; body: string; kind: string }[]).reverse()
    .filter(m => m.kind !== "note")
    .map(m => ({ role: m.direction === "inbound" ? "visitor" : m.kind === "ai" ? "bot" : "agent", content: m.body }));
  const lastVisitor = history.filter(h => h.role === "visitor").slice(-2).map(h => h.content).join(" ");
  const knowledge = await bot.retrieve(ws, lastVisitor);
  let lead: Record<string, unknown> = { phone: `+${from}` };
  if (contact) {
    const { data: c } = await db.from("contacts").select("first_name,last_name,email,job_title").eq("id", contact.id).maybeSingle();
    if (c) lead = { ...lead, name: [c.first_name, c.last_name].filter(Boolean).join(" ") || undefined, email: c.email || undefined, job_title: c.job_title || undefined };
  }
  const out = await bot.aiReply(widget, history, knowledge, lead, { handoffOpen: bot.handoffOpen(widget), channel: "whatsapp" });
  if (out.reply.trim()) await send(out.reply.trim(), "ai", `ai:${inboundId}`);

  // What the person shared fills empty contact fields only.
  if (contact) {
    const l = bot.cleanLead(out.lead);
    const { data: c } = await db.from("contacts").select("first_name,last_name,email,job_title").eq("id", contact.id).maybeSingle();
    const patch: { email?: string; job_title?: string; first_name?: string; last_name?: string } = {};
    if (l["email"] && !c?.email) patch["email"] = l["email"];
    if (l["job_title"] && !c?.job_title) patch["job_title"] = l["job_title"];
    if (l["name"] && !c?.first_name && !c?.last_name) { const [first, ...rest] = l["name"].split(/\s+/); patch["first_name"] = first ?? ""; if (rest.length) patch["last_name"] = rest.join(" "); }
    if (Object.keys(patch).length) await db.from("contacts").update(patch).eq("id", contact.id).eq("workspace_id", ws);
  }
  if (out.action === "handoff") await handoff();
}
