import { createFileRoute } from "@tanstack/react-router";

const back = (req: Request, q: string) => Response.redirect(new URL(`/linkedin?${q}`, req.url).toString(), 302);

export const Route = createFileRoute("/api/public/linkedin/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const state = url.searchParams.get("state");
        const code = url.searchParams.get("code");
        if (url.searchParams.get("error")) return back(request, `li_error=${encodeURIComponent(url.searchParams.get("error_description") ?? "LinkedIn sign-in was cancelled")}`);
        if (!state || !code || state.length > 100) return back(request, "li_error=Missing+sign-in+details");

        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        // One-time state proves this callback belongs to a signed-in app user who started it.
        const { data: st } = await db.from("oauth_states").delete().eq("state", state).select().maybeSingle();
        if (!st || Date.now() - new Date(st.created_at).getTime() > 15 * 60 * 1000) return back(request, "li_error=Sign-in+link+expired.+Try+again.");

        try {
          const p = await import("@/lib/providers.server");
          const { seal } = await import("@/lib/secure-box.server");
          const { data: ws } = await db.rpc("workspace_of_user", { _user: st.user_id });
          if (!ws) throw new Error("No workspace for this user");
          const li = await p.loadIntegration<{ client_secret: string }>("linkedin", ws);
          if (!li) throw new Error("LinkedIn app is not configured");
          const tok = await p.liExchange(code, st.return_to!, li.config["client_id"]!, li.secret.client_secret);
          const me = await p.liUserinfo(tok.access_token);
          const { error } = await db.from("linkedin_accounts").upsert({
            user_id: st.user_id, member_sub: me.sub, name: me.name ?? null, email: me.email ?? null, picture: me.picture ?? null,
            token_ciphertext: await seal({ token: tok.access_token }), scopes: tok.scope ?? p.LI_SCOPES,
            expires_at: new Date(Date.now() + tok.expires_in * 1000).toISOString(), updated_at: new Date().toISOString(),
          }, { onConflict: "user_id,member_sub" });
          if (error) throw new Error(error.message);
          return back(request, "li_connected=1");
        } catch (e) {
          return back(request, `li_error=${encodeURIComponent((e as Error).message.slice(0, 200))}`);
        }
      },
    },
  },
});
