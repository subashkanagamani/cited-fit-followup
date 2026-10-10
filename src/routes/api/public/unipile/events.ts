import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/unipile/events")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = request.headers.get("x-revo-token") ?? "";
        const u = await import("@/lib/unipile.server");
        const p = await import("@/lib/providers.server");
        const integ = await p.loadIntegration<{ webhook_token?: string }>("unipile", p.PLATFORM_WORKSPACE_ID);
        const expected = integ?.secret.webhook_token;
        // Only Unipile knows this token (set when the webhook was registered).
        if (!expected || token.length !== expected.length || token !== expected) return new Response("Unauthorized", { status: 401 });
        const body = await request.json().catch(() => null);
        if (!body || typeof body !== "object") return new Response("Bad request", { status: 400 });
        return new Response(await u.handleUnipileEvent(body as Record<string, unknown>));
      },
    },
  },
});
