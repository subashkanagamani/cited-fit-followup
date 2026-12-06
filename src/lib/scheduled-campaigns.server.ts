// Sends email campaigns and WhatsApp broadcasts that have a scheduled send time, without anyone
// keeping the page open. A campaign is claimed by moving it from "scheduled" to "sending" in one
// update, so two overlapping runs cannot both start it; recipients are then claimed one by one by
// runCampaignBatch, which never sends the same recipient twice.

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

const BATCHES_PER_CAMPAIGN = 10;
const TABLE = { email: "email_campaigns", whatsapp: "whatsapp_campaigns" } as const;

export async function runScheduledCampaigns(maxPerChannel = 3) {
  const db = await admin();
  const { runCampaignBatch } = await import("./campaign-send.server");
  const now = new Date().toISOString();
  const results: { channel: string; id: string; sent?: number; remaining?: number; error?: string }[] = [];

  for (const channel of ["email", "whatsapp"] as const) {
    const table = TABLE[channel];
    const { data: due, error } = await db.from(table).select("id").eq("status", "scheduled").lte("scheduled_at", now).order("scheduled_at").limit(maxPerChannel);
    if (error) throw error;
    const claimed: { id: string; owner_id: string | null }[] = [];
    for (const c of due ?? []) {
      const { data } = await db.from(table).update({ status: "sending" }).eq("id", c.id).eq("status", "scheduled").select("id, owner_id").maybeSingle();
      if (data) claimed.push(data);
    }
    // Scheduled campaigns that were already started and still have recipients waiting.
    if (claimed.length < maxPerChannel) {
      const { data: running } = await db.from(table).select("id, owner_id").eq("status", "sending").not("scheduled_at", "is", null).gt("recipients", 0).lte("scheduled_at", now).limit(maxPerChannel - claimed.length);
      for (const r of running ?? []) if (!claimed.some(c => c.id === r.id)) claimed.push(r);
    }
    for (const c of claimed) {
      try {
        let last = { remaining: 0, total: 0, failed: 0 };
        for (let i = 0; i < BATCHES_PER_CAMPAIGN; i++) {
          last = await runCampaignBatch({ reader: db, channel, campaignId: c.id, userId: c.owner_id });
          if (!last.remaining) break;
        }
        results.push({ channel, id: c.id, sent: last.total - last.remaining, remaining: last.remaining });
      } catch (e) {
        // Leave the campaign visible as needing attention instead of retrying it forever.
        await db.from(table).update({ status: "paused" }).eq("id", c.id).eq("status", "sending");
        results.push({ channel, id: c.id, error: (e as Error).message.slice(0, 300) });
      }
    }
  }
  return { campaigns: results };
}
