import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** Counts shown on the Prospects tabs (People · Companies · Lists · Imports), the same on every tab. */
export function useProspectCounts() {
  return useQuery({
    queryKey: ["prospect-tab-counts"],
    staleTime: 30_000,
    queryFn: async () => {
      const head = { count: "exact" as const, head: true };
      const [people, companies, lists, uploads] = await Promise.all([
        supabase.from("contacts").select("id", head),
        supabase.from("companies").select("id", head),
        supabase.from("contact_lists").select("id", head),
        supabase.from("lead_import_jobs").select("id", head),
      ]);
      return { "/prospects": people.count ?? 0, "/companies": companies.count ?? 0, "/lists": lists.count ?? 0, "/imports": uploads.count ?? 0 } as Record<string, number>;
    },
  });
}
