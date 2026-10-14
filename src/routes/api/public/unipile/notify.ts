import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const Body = z.object({ status: z.string().max(50), account_id: z.string().min(1).max(200), name: z.string().min(10).max(100) });

export const Route = createFileRoute("/api/public/unipile/notify")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const parsed = Body.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return new Response("Bad request", { status: 400 });
        const { status, account_id, name } = parsed.data;
        if (!/SUCCESS|RECONNECTED/i.test(status)) return new Response("ignored");
        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        // One-time state proves a signed-in teammate started this connection.
        const { data: st } = await db.from("oauth_states").delete().eq("state", name).in("return_to", ["unipile", "unipile_mail"]).select().maybeSingle();
        if (!st || Date.now() - new Date(st.created_at).getTime() > 60 * 60 * 1000) return new Response("Unknown link", { status: 403 });
        const u = await import("@/lib/unipile.server");
        const up = await u.loadUnipile();
        if (!up) return new Response("Not configured", { status: 500 });
        // Confirm the account really exists in our Unipile workspace.
        const acct = await up.call(`/accounts/${encodeURIComponent(account_id)}`);
        if (st.return_to === "unipile_mail") {
          const type = String(acct["type"] ?? "MAIL").toUpperCase();
          const provider = type.includes("GOOGLE") ? "GOOGLE" : type.includes("OUTLOOK") || type.includes("MICROSOFT") ? "OUTLOOK" : "MAIL";
          const params = ((acct["connection_params"] ?? {}) as Record<string, Record<string, unknown>>);
          const email = String(params["mail"]?.["username"] ?? params["mail"]?.["email"] ?? acct["name"] ?? "");
          const { data: prof } = await db.from("profiles").select("full_name").eq("id", st.user_id).maybeSingle();
          await db.from("mailboxes").delete().eq("user_id", st.user_id).eq("email", email).neq("unipile_account_id", account_id);
          await db.from("mailboxes").upsert({
            user_id: st.user_id, unipile_account_id: account_id, provider, email, name: String((prof as { full_name?: string } | null)?.full_name ?? ""), status: "ok", last_error: null, updated_at: new Date().toISOString(),
          } as never, { onConflict: "unipile_account_id" });
          return new Response("ok");
        }
        // A reconnect creates a brand-new provider account id, so drop this
        // user's previous connection rows — only the fresh one should remain.
        await db.from("unipile_accounts").delete().eq("user_id", st.user_id).neq("unipile_account_id", account_id);
        await db.from("unipile_accounts").upsert({
          user_id: st.user_id, unipile_account_id: account_id, name: String(acct["name"] ?? "LinkedIn account"), status: "ok", updated_at: new Date().toISOString(),
        }, { onConflict: "unipile_account_id" });
        return new Response("ok");
      },
    },
  },
});
