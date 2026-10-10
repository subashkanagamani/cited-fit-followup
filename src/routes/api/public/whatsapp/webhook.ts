import { createFileRoute } from "@tanstack/react-router";

type Status = { id: string; status: string; errors?: { title?: string }[] };
type Msg = { from: string; text?: { body: string }; type: string };
type WaBody = { entry?: { changes?: { value?: { metadata?: { phone_number_id?: string }; statuses?: Status[]; messages?: Msg[] } }[] }[] };

type Admin = Awaited<ReturnType<typeof admin>>;
async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

// Each workspace connects its own WhatsApp number; find the owning integration row.
async function findWhatsappIntegration(db: Admin, phoneNumberId?: string) {
  let q = db.from("integrations").select("config, secret_ciphertext").eq("provider", "whatsapp");
  if (phoneNumberId) q = q.eq("config->>phone_number_id", phoneNumberId);
  const { data } = await q.limit(phoneNumberId ? 1 : 50);
  return data ?? [];
}

export const Route = createFileRoute("/api/public/whatsapp/webhook")({
  server: {
    handlers: {
      // Meta's one-time verification handshake.
      GET: async ({ request }) => {
        const u = new URL(request.url);
        const db = await admin();
        const rows = await findWhatsappIntegration(db);
        const token = u.searchParams.get("hub.verify_token");
        const match = rows.find((r) => (r.config as Record<string, string>)["verify_token"] === token);
        if (match && u.searchParams.get("hub.mode") === "subscribe") {
          return new Response(u.searchParams.get("hub.challenge") ?? "", { status: 200 });
        }
        return new Response("Forbidden", { status: 403 });
      },
      POST: async ({ request }) => {
        const raw = await request.text();
        const { hmacSha256Hex, open } = await import("@/lib/secure-box.server");
        const db = await admin();
        const body = JSON.parse(raw) as WaBody;
        const phoneNumberId = body.entry?.[0]?.changes?.[0]?.value?.metadata?.phone_number_id;
        const rows = await findWhatsappIntegration(db, phoneNumberId);
        if (!rows.length) return new Response("Not configured", { status: 404 });
        const sig = request.headers.get("x-hub-signature-256") ?? "";
        let verified = false;
        for (const row of rows) {
          const secret = await open<{ app_secret: string }>(row.secret_ciphertext!);
          if (sig === `sha256=${await hmacSha256Hex(secret.app_secret, raw)}`) { verified = true; break; }
        }
        if (!verified) return new Response("Bad signature", { status: 401 });

        const touched = new Set<string>();
        for (const e of body.entry ?? []) for (const ch of e.changes ?? []) {
          for (const s of ch.value?.statuses ?? []) {
            const { data: r } = await db.from("campaign_recipients")
              .update({ status: s.status === "failed" ? "failed" : s.status, error: s.errors?.[0]?.title ?? null, updated_at: new Date().toISOString() })
              .eq("provider_message_id", s.id).select("campaign_id").maybeSingle();
            if (r) touched.add(r.campaign_id);
          }
          for (const m of ch.value?.messages ?? []) {
            const { data: r } = await db.from("campaign_recipients").update({ status: "replied", updated_at: new Date().toISOString() })
              .eq("channel", "whatsapp").eq("address", m.from).order("created_at", { ascending: false }).limit(1).select("campaign_id, contact_id").maybeSingle();
            if (r) {
              touched.add(r.campaign_id);
              if (r.contact_id) await db.from("activities").insert({ entity_type: "contact", entity_id: r.contact_id, kind: "whatsapp_replied", summary: `WhatsApp reply: ${(m.text?.body ?? m.type).slice(0, 200)}` });
            }
          }
        }
        for (const id of touched) {
          const count = async (statuses: string[]) => (await db.from("campaign_recipients").select("id", { count: "exact", head: true }).eq("campaign_id", id).in("status", statuses)).count ?? 0;
          await db.from("whatsapp_campaigns").update({
            delivered: await count(["delivered", "read", "replied"]), replies: await count(["replied"]), failed: await count(["failed"]),
          }).eq("id", id);
        }
        return new Response("ok");
      },
    },
  },
});
