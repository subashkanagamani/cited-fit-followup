import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Target } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export type RetargetSegment = { key: string; label: string; hint: string; contactIds: string[] };

/**
 * Retargeting (as in AiSensy and Brevo): save one audience slice of a sent campaign — e.g. read but
 * no reply, or didn't open — as a new list, and start a follow-up campaign to it. Opt-out and
 * consent are rechecked when the follow-up sends, so a list never overrides consent.
 */
export function RetargetMenu({ campaignName, segments, onCreated }: { campaignName: string; segments: RetargetSegment[]; onCreated: (listId: string, segment: RetargetSegment) => Promise<void> }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const pick = async (s: RetargetSegment) => {
    const ids = [...new Set(s.contactIds)];
    if (!ids.length) return void toast.error("Nobody is in this group.");
    setBusy(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      const { data, error } = await supabase.from("contact_lists").insert({ name: `${campaignName} · ${s.label}`.slice(0, 120), description: `Retarget list from “${campaignName}”: ${s.hint}`, contact_ids: ids, owner_id: auth.user?.id ?? null } as never).select("id").single();
      if (error) throw error;
      qc.invalidateQueries({ queryKey: ["contact_lists"] });
      await onCreated((data as { id: string }).id, s);
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button variant="outline" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Target />}Retarget</Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel>Follow up with a group</DropdownMenuLabel>
        {segments.map(s => <DropdownMenuItem key={s.key} disabled={!s.contactIds.length} className="flex-col items-start gap-0.5 py-2" onSelect={() => void pick(s)}><span className="flex w-full justify-between font-medium">{s.label}<span className="text-muted-foreground">{new Set(s.contactIds).size}</span></span><span className="text-xs text-muted-foreground">{s.hint}</span></DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
