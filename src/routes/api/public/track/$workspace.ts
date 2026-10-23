import { createFileRoute } from "@tanstack/react-router";

const PIXEL = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

/**
 * Public website-visitor tracking pixel. The workspace id in the path scopes the
 * visit; `e` (email) identifies a known lead, `u` the page, `r` the referrer.
 * No private data is returned — always a 1x1 gif.
 */
export const Route = createFileRoute("/api/public/track/$workspace")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const pixel = () =>
          new Response(new Uint8Array(PIXEL), {
            headers: { "Content-Type": "image/gif", "Cache-Control": "no-store, no-cache, must-revalidate" },
          });
        try {
          const url = new URL(request.url);
          const email = (url.searchParams.get("e") ?? "").slice(0, 320).toLowerCase();
          const page = (url.searchParams.get("u") ?? "").slice(0, 1000);
          const referrer = (url.searchParams.get("r") ?? "").slice(0, 1000);
          if (!page || !/^https?:\/\//.test(page)) return pixel();

          const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
          const { data: workspace } = await db
            .from("saas_workspaces")
            .select("id")
            .eq("id", params.workspace)
            .eq("status", "active")
            .maybeSingle();
          if (!workspace) return pixel();

          let contactId: string | null = null;
          if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            const { data: contact } = await db
              .from("contacts")
              .select("id")
              .eq("workspace_id", workspace.id)
              .ilike("email", email)
              .limit(1)
              .maybeSingle();
            contactId = contact?.id ?? null;
          }

          await db.from("visitor_events").insert({
            workspace_id: workspace.id,
            contact_id: contactId,
            email: email || null,
            url: page,
            referrer: referrer || null,
            user_agent: (request.headers.get("user-agent") ?? "").slice(0, 500),
          });
        } catch (error) {
          console.error("visitor tracking failed", error);
        }
        return pixel();
      },
    },
  },
});
