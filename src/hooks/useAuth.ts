import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_e, s) => { setSession(s); setReady(true); });
    supabase.auth.getSession().then(({ data: d }) => { setSession(d.session); setReady(true); });
    return () => data.subscription.unsubscribe();
  }, []);
  return { session, user: session?.user ?? null, ready };
}

export function useMyRole(userId?: string) {
  return useQuery({
    queryKey: ["my-role", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data: ws } = await supabase.rpc("current_workspace_id");
      if (!ws) return "employee";
      const { data } = await supabase.from("saas_workspace_members").select("role").eq("user_id", userId!).eq("workspace_id", ws).maybeSingle();
      return data?.role === "owner" ? "owner" : data?.role === "admin" ? "admin" : "employee";
    },
  });
}
