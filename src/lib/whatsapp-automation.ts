import { z } from "zod";

// WhatsApp automatic replies (like AiSensy / Gallabox keyword replies and away messages), kept in the
// WhatsApp integration's settings. Replies go out only in answer to a person's own message, which is
// the 24-hour window Meta allows free-form text in.

export const automationSchema = z.object({
  optout: z.object({ enabled: z.boolean(), reply: z.string().trim().max(500) }),
  rules: z.array(z.object({ keywords: z.array(z.string().trim().min(1).max(40)).min(1).max(10), reply: z.string().trim().min(1).max(1000), match: z.enum(["exact", "contains"]) })).max(20),
  away: z.object({ enabled: z.boolean(), text: z.string().trim().max(1000), start_hour: z.number().int().min(0).max(23), end_hour: z.number().int().min(1).max(24), days: z.array(z.number().int().min(0).max(6)).max(7), tz: z.string().min(1).max(60) }),
  // Sent once, to someone messaging this number for the first time.
  welcome: z.object({ enabled: z.boolean(), text: z.string().trim().max(1000) }).default({ enabled: false, text: "" }),
  // The website-chat AI assistant answers WhatsApp messages from the same Knowledge, until a teammate takes over.
  ai: z.object({ enabled: z.boolean(), handoff_text: z.string().trim().max(500) }).default({ enabled: false, handoff_text: "" }),
});
export type WhatsappAutomation = z.infer<typeof automationSchema>;

export const DEFAULT_AUTOMATION: WhatsappAutomation = {
  optout: { enabled: true, reply: "You're unsubscribed and won't get more messages from us here. Reply START to subscribe again." },
  rules: [],
  away: { enabled: false, text: "Thanks for your message! We're away right now and will reply during working hours.", start_hour: 9, end_hour: 18, days: [1, 2, 3, 4, 5], tz: "Asia/Kolkata" },
  welcome: { enabled: false, text: "Hi! Thanks for reaching out. How can we help you today?" },
  ai: { enabled: false, handoff_text: "Let me connect you with someone from our team. They'll reply here shortly." },
};

export function parseAutomation(raw: unknown): WhatsappAutomation {
  try {
    const value = typeof raw === "string" ? JSON.parse(raw) : raw;
    // Older saved settings have no welcome/ai blocks: fill them from the defaults.
    const parsed = automationSchema.safeParse({ ...DEFAULT_AUTOMATION, ...(value && typeof value === "object" ? value : {}) });
    return parsed.success ? parsed.data : DEFAULT_AUTOMATION;
  } catch { return DEFAULT_AUTOMATION; }
}

const STOP = ["stop", "stop promotions", "unsubscribe", "stop all", "opt out", "optout", "cancel", "remove me"];
const START = ["start", "subscribe", "unstop"];
const norm = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();

/** What to do with one inbound text. `optout`/`optin` change consent; `reply` is the text to send (if any). */
export function decideReply(a: WhatsappAutomation, text: string, now: Date, firstContact = false): { kind: "optout" | "optin" | "rule" | "welcome" | "away" | "none"; reply: string | null } {
  const t = norm(text);
  if (a.optout.enabled && STOP.includes(t)) return { kind: "optout", reply: a.optout.reply || null };
  if (a.optout.enabled && START.includes(t)) return { kind: "optin", reply: "You're subscribed again. Reply STOP any time to unsubscribe." };
  for (const r of a.rules) {
    if (r.keywords.some(k => { const key = norm(k); return !!key && (r.match === "exact" ? t === key : ` ${t} `.includes(` ${key} `)); })) return { kind: "rule", reply: r.reply };
  }
  if (firstContact && a.welcome.enabled && a.welcome.text) return { kind: "welcome", reply: a.welcome.text };
  // With the AI assistant on, it answers around the clock instead of the away message.
  if (a.away.enabled && a.away.text && !a.ai.enabled && !inHours(a.away, now)) return { kind: "away", reply: a.away.text };
  return { kind: "none", reply: null };
}

export function inHours(h: WhatsappAutomation["away"], now: Date) {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: h.tz, weekday: "short", hour: "numeric", hourCycle: "h23" }).formatToParts(now);
    const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.find(p => p.type === "weekday")?.value ?? "");
    const hour = Number(parts.find(p => p.type === "hour")?.value);
    return h.days.includes(day) && hour >= h.start_hour && hour < h.end_hour;
  } catch { return true; }
}

/** wa.me click-to-chat link with an optional prefilled message. */
export const chatLink = (phone: string, text: string) => `https://wa.me/${phone.replace(/\D/g, "")}${text.trim() ? `?text=${encodeURIComponent(text.trim())}` : ""}`;
