import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export interface BuyingSignal {
  id: string;
  kind: "open" | "click" | "positive_reply" | "interested" | "booked" | "visit";
  label: string;
  detail: string;
  at: string;
  contactId: string | null;
}

const KIND_LABEL: Record<BuyingSignal["kind"], string> = {
  open: "Opened an email",
  click: "Clicked a link",
  positive_reply: "Positive reply",
  interested: "Marked interested",
  booked: "Meeting booked",
  visit: "Visited your website",
};

/** Recent buying signals across email, LinkedIn and the workspace website. */
export const listSignals = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<BuyingSignal[]> => {
    const { data: ws } = await context.supabase.rpc("current_workspace_id");
    if (!ws) return [];
    const since = new Date(Date.now() - 30 * 86400000).toISOString();

    const [events, conversations, visits] = await Promise.all([
      context.supabase
        .from("email_delivery_events")
        .select("id, kind, occurred_at, recipient_id")
        .in("kind", ["email.opened", "email.clicked"])
        .gte("occurred_at", since)
        .order("occurred_at", { ascending: false })
        .limit(200),
      context.supabase
        .from("outreach_conversations")
        .select("id, name, classification, sentiment, updated_at, contact_id")
        .or("sentiment.eq.positive,classification.in.(interested,booked)")
        .order("updated_at", { ascending: false })
        .limit(50),
      context.supabase
        .from("visitor_events")
        .select("id, url, email, contact_id, occurred_at")
        .gte("occurred_at", since)
        .order("occurred_at", { ascending: false })
        .limit(100),
    ]);
    for (const result of [events, conversations, visits]) if (result.error) throw result.error;

    const recipientIds = [...new Set((events.data ?? []).map((event) => event.recipient_id))];
    const { data: recipients, error: recipientError } = recipientIds.length
      ? await context.supabase.from("campaign_recipients").select("id, contact_id").in("id", recipientIds)
      : { data: [], error: null };
    if (recipientError) throw recipientError;
    const contactByRecipient = new Map((recipients ?? []).map((row) => [row.id, row.contact_id]));

    const contactIds = [
      ...new Set([
        ...(recipients ?? []).map((row) => row.contact_id),
        ...(conversations.data ?? []).map((row) => row.contact_id),
        ...(visits.data ?? []).map((row) => row.contact_id),
      ].filter((id): id is string => !!id)),
    ];
    const { data: contacts, error: contactError } = contactIds.length
      ? await context.supabase.from("contacts").select("id, first_name, last_name, email").in("id", contactIds)
      : { data: [], error: null };
    if (contactError) throw contactError;
    const contactName = new Map(
      (contacts ?? []).map((contact) => [
        contact.id,
        [contact.first_name, contact.last_name].filter(Boolean).join(" ") || contact.email || "A prospect",
      ]),
    );

    const signals: BuyingSignal[] = [];
    for (const event of events.data ?? []) {
      const contactId = contactByRecipient.get(event.recipient_id) ?? null;
      signals.push({
        id: event.id,
        kind: event.kind === "email.clicked" ? "click" : "open",
        label: contactId ? (contactName.get(contactId) ?? "A prospect") : "A prospect",
        detail: KIND_LABEL[event.kind === "email.clicked" ? "click" : "open"],
        at: event.occurred_at,
        contactId,
      });
    }
    for (const chat of conversations.data ?? []) {
      const kind: BuyingSignal["kind"] = chat.classification === "booked" ? "booked" : chat.classification === "interested" ? "interested" : "positive_reply";
      signals.push({
        id: `conv-${chat.id}`,
        kind,
        label: chat.name || (chat.contact_id ? (contactName.get(chat.contact_id) ?? "LinkedIn conversation") : "LinkedIn conversation"),
        detail: KIND_LABEL[kind],
        at: chat.updated_at,
        contactId: chat.contact_id,
      });
    }
    for (const visit of visits.data ?? []) {
      let page = visit.url;
      try { page = new URL(visit.url).pathname || visit.url; } catch { /* keep raw url */ }
      signals.push({
        id: visit.id,
        kind: "visit",
        label: visit.contact_id ? (contactName.get(visit.contact_id) ?? visit.email ?? "A known visitor") : visit.email ?? "An identified visitor",
        detail: `${KIND_LABEL.visit}: ${page}`,
        at: visit.occurred_at,
        contactId: visit.contact_id,
      });
    }

    const weight: Record<BuyingSignal["kind"], number> = { booked: 0, interested: 1, positive_reply: 2, click: 3, visit: 4, open: 5 };
    return signals
      .sort((a, b) => weight[a.kind] - weight[b.kind] || b.at.localeCompare(a.at))
      .slice(0, 50);
  });
