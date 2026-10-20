import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/invite/$token")({
  head: () => ({ meta: [{ title: "Join a workspace — RevoLogic" }, { name: "description", content: "Accept your invitation to a RevoLogic workspace." }, { property: "og:title", content: "Join a workspace — RevoLogic" }, { property: "og:description", content: "Accept your invitation to a RevoLogic workspace." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  ssr: false,
  component: InvitePage,
});

function InvitePage() {
  const { token } = Route.useParams();
  const { user, ready } = useSession();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const { data: invite, isLoading } = useQuery({
    queryKey: ["invite", token],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_workspace_invite", { _token: token });
      if (error) throw error;
      return data?.[0] ?? null;
    },
  });

  const accept = async () => {
    setBusy(true);
    const { error } = await supabase.rpc("accept_workspace_invite", { _token: token });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    qc.clear();
    toast.success("You joined the workspace");
    navigate({ to: "/dashboard" });
  };

  const valid = invite && invite.status === "pending" && !invite.expired;
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-md space-y-4 rounded-2xl border bg-card p-8 shadow-soft">
        {isLoading || !ready ? <p className="text-muted-foreground">Loading invite…</p> : !valid ? (
          <>
            <h1 className="text-xl font-semibold">This invite isn't valid</h1>
            <p className="text-sm text-muted-foreground">It may have expired, been cancelled or already used. Ask your workspace owner for a new one.</p>
            <Button asChild variant="outline"><Link to="/auth">Go to sign in</Link></Button>
          </>
        ) : (
          <>
            <h1 className="text-xl font-semibold">Join {invite.workspace_name}</h1>
            <p className="text-sm text-muted-foreground">You've been invited as <span className="font-medium capitalize text-foreground">{invite.role}</span> using <span className="font-medium text-foreground">{invite.email}</span>.</p>
            {user ? (
              user.email?.toLowerCase() === invite.email.toLowerCase() ? (
                <>
                  <p className="text-xs text-muted-foreground">Your existing workspaces stay available. Joining opens the invited workspace.</p>
                  <Button className="w-full" disabled={busy} onClick={accept}>Accept invite</Button>
                </>
              ) : (
                <p className="text-sm text-destructive">You're signed in as {user.email}. Sign out and sign in with {invite.email} to accept.</p>
              )
            ) : (
              <Button asChild className="w-full"><Link to="/auth" search={{ redirect: `/invite/${token}` }}>Sign in or create account</Link></Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
