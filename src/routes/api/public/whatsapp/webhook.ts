import { createFileRoute } from "@tanstack/react-router";

type Status = { id: string; status: string; errors?: { title?: string }[] };
type Msg = { from: string; text?: { body: string }; type: string };

export const Route = createFileRoute("/api/public/whatsapp/webhook")({
  server: {
    handlers: {
      // Meta's one-time verification handshake.
      GET: async ({ request }) => {
        const u = new URL(request.url);
        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        const { data } = await db.from("integrations").select("config").eq("provider", "whatsapp").maybeSingle();
        const expected = (data?.config as Record<string, string> | undefined)?.["verify_token"];
        if (expected && u.searchParams.get("hub.mode") === "subscribe" && u.searchParams.get("hub.verify_token") === expected) {
          return new Response(u.searchParams.get("hub.challenge") ?? "", { status: 200 });
        }
        return new Response("Forbidden", { status: 403 });
      },
      POST: async ({ request }) => {
        const raw = await request.text();
        const p = await import("@/lib/providers.server");
        const { hmacSha256Hex } = await import("@/lib/secure-box.server");
        const wa = await p.loadIntegration<{ app_secret: string }>("whatsapp");
        if (!wa) return new Response("Not configured", { status: 404 });
        const sig = request.headers.get("x-hub-signature-256") ?? "";
        if (sig !== `sha256=${await hmacSha256Hex(wa.secret.app_secret, raw)}`) return new Response("Bad signature", { status: 401 });

        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        const body = JSON.parse(raw) as { entry?: { changes?: { value?: { statuses?: Status[]; messages?: Msg[] } }[] }[] };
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
