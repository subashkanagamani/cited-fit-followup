import { createFileRoute } from "@tanstack/react-router";
import { PUBLIC_APP_URL } from "@/lib/public-url";

const PIXEL = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

/**
 * Open pixel (k=o) and click redirect (k=c) for sequence emails. Each link is signed for one
 * sequence step (task) and, for clicks, one destination, so it records only that lead's own
 * open or click and never redirects anywhere it was not signed for.
 */
export const Route = createFileRoute("/api/public/track/email")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const kind = url.searchParams.get("k") === "c" ? "c" : "o";
        const task = url.searchParams.get("t") ?? "";
        const sig = url.searchParams.get("s") ?? "";
        const dest = kind === "c" ? (url.searchParams.get("u") ?? "") : "";
        const pixel = () => new Response(new Uint8Array(PIXEL), { headers: { "Content-Type": "image/gif", "Cache-Control": "no-store, no-cache, must-revalidate" } });
        let ok = false;
        try {
          const { verifyTracking } = await import("@/lib/email-tracking.server");
          ok = /^https?:\/\//i.test(dest) || kind === "o" ? await verifyTracking(task, kind, sig, dest) : false;
          if (ok) {
            const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
            const { data: t } = await db.from("linkedin_tasks").select("id,contact_id,campaign_id,workspace_id,owner_id,step_order").eq("id", task).maybeSingle();
            if (t?.contact_id) {
              const { data: camp } = await db.from("linkedin_campaigns").select("name").eq("id", t.campaign_id).maybeSingle();
              const activity = kind === "o" ? "email_opened" : "email_clicked";
              const summary = `${kind === "o" ? "Opened" : "Clicked a link in"} email step ${t.step_order} · ${camp?.name ?? "campaign"}`.slice(0, 300);
              const { data: seen } = await db.from("activities").select("id").eq("entity_type", "contact").eq("entity_id", t.contact_id).eq("kind", activity).eq("summary", summary).limit(1);
              if (!seen?.length) await db.from("activities").insert({ entity_type: "contact", entity_id: t.contact_id, kind: activity, summary, owner_id: t.owner_id, workspace_id: t.workspace_id });
            }
          }
        } catch (error) {
          console.error("email tracking failed", error);
        }
        if (kind === "o") return pixel();
        return Response.redirect(ok ? dest : PUBLIC_APP_URL, 302);
      },
    },
  },
});
