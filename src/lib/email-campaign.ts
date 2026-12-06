import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Design } from "@/components/crm/EmailBuilder";

/** One email campaign row as the setup screens use it. */
export type EmailCampaign = {
  id: string; name: string; subject: string; body: string; design: Design | null; status: string;
  audience_type: string; list_id: string | null; from_name: string; recipients: number; opens: number; clicks: number; failed: number;
  scheduled_at: string | null; sent_at: string | null; created_at: string; updated_at: string; workspace_id: string;
};

export const STATUS_LABEL: Record<string, string> = { draft: "Draft", scheduled: "Scheduled", sending: "Sending", sent: "Sent", paused: "Needs attention" };
export const statusTone = (s: string) => s === "sent" ? "positive" : s === "scheduled" || s === "sending" ? "info" : s === "paused" ? "warning" : "neutral";

export const preheaderOf = (c: Pick<EmailCampaign, "design">) => c.design?.settings?.["preheader"] ?? "";
export const settingOf = (c: Pick<EmailCampaign, "design">, key: string) => c.design?.settings?.[key] ?? "";

/** The four steps on the setup screen; Schedule and Send unlock when all four are done. */
export function setupSteps(c: EmailCampaign | null, sender: { email?: string | undefined; verified: boolean }) {
  const designed = !!c && (!!c.design?.blocks?.length || !!c.body.trim());
  const steps = {
    sender: !!sender.email && sender.verified,
    recipients: !!c && (c.audience_type !== "list" || !!c.list_id),
    subject: !!c && !!c.subject.trim(),
    design: designed,
  };
  const done = Object.values(steps).filter(Boolean).length;
  return { steps, done, ready: done === 4 };
}

export function useEmailCampaign(id: string | undefined) {
  return useQuery({
    queryKey: ["email-campaign", id],
    enabled: !!id && id !== "new",
    queryFn: async () => {
      const { data, error } = await supabase.from("email_campaigns").select("*").eq("id", id!).maybeSingle();
      if (error) throw error;
      return data as unknown as EmailCampaign | null;
    },
  });
}

/** How many people in the audience can get the email: opted in, with an address. */
export function useAudienceCount(c: Pick<EmailCampaign, "audience_type" | "list_id"> | null | undefined) {
  return useQuery({
    queryKey: ["email-audience", c?.audience_type, c?.list_id],
    enabled: !!c && (c.audience_type !== "list" || !!c.list_id),
    queryFn: async () => {
      let ids: string[] | null = null;
      if (c!.audience_type === "list") {
        const { data } = await supabase.from("contact_lists").select("contact_ids").eq("id", c!.list_id!).maybeSingle();
        const listIds: string[] = data?.contact_ids ?? [];
        if (!listIds.length) return { total: 0, eligible: 0 };
        ids = listIds;
      }
      const inList = ids;
      const base = () => { let q = supabase.from("contacts").select("id", { count: "exact", head: true }).eq("status", "active"); if (inList) q = q.in("id", inList.slice(0, 1000)); return q; };
      const [{ count: total }, { count: eligible }] = await Promise.all([base(), base().eq("email_opt_in", true).not("email", "is", null)]);
      return { total: inList ? inList.length : total ?? 0, eligible: eligible ?? 0 };
    },
  });
}

export const pct = (n: number, d: number) => (d ? `${(Math.round((n / d) * 1000) / 10).toFixed(1)}%` : "—");
