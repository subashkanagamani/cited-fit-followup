import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function useSession() {
  const qc = useQueryClient();
  const { data: session, isSuccess } = useQuery({
    queryKey: ["session"],
    queryFn: async () => {
      const { data } = await supabase.auth.getSession();
      return data.session || null;
    },
    staleTime: Infinity,
    gcTime: Infinity,
  });

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_e, s) => {
      qc.setQueryData(["session"], s || null);
    });
    return () => data.subscription.unsubscribe();
  }, [qc]);

  return { session, user: session?.user ?? null, ready: isSuccess };
}

export function useMyRole(userId?: string) {
  return useQuery({
    queryKey: ["my-role", userId],
    enabled: !!userId,
    queryFn: async () => {
      if (!userId) return "employee";
      const { data: ws } = await supabase.rpc("current_workspace_id");
      if (!ws) return "employee";
      const { data } = await supabase.from("saas_workspace_members").select("role").eq("user_id", userId).eq("workspace_id", ws).maybeSingle();
      return data?.role === "owner" ? "owner" : data?.role === "admin" ? "admin" : "employee";
    },
    staleTime: 30000,
  });
}
