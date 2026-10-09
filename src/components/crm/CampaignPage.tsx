import { Send } from "lucide-react";
import { EntityPage } from "./EntityPage";
import { Button } from "@/components/ui/button";
import { logActivity, useRows, useSave, type Row } from "@/lib/crm-data";
import type { TableName } from "@/lib/crm-config";

const CHANNEL: Record<string, { optIn: string; need: string; kind: string; countKey: string }> = {
  email_campaigns: { optIn: "email_opt_in", need: "email", kind: "email_sent", countKey: "recipients" },
  whatsapp_campaigns: { optIn: "whatsapp_opt_in", need: "mobile", kind: "whatsapp_sent", countKey: "recipients" },
  linkedin_campaigns: { optIn: "", need: "linkedin_url", kind: "linkedin_request_sent", countKey: "requests_sent" },
};

export function CampaignPage({ table, description }: { table: TableName; description: string }) {
  const ch = CHANNEL[table]!;
  const { data: contacts = [] } = useRows("contacts");
  const { data: lists = [] } = useRows("contact_lists");
  const save = useSave(table);

  const audience = (c: Row) => {
    const useList = table === "linkedin_campaigns" ? !!c.list_id : c.audience_type === "list";
    const ids = useList ? new Set<string>(lists.find((l) => l.id === c.list_id)?.contact_ids ?? []) : null;
    return contacts.filter((p) => (!ids || ids.has(p.id)) && p[ch.need] && (!ch.optIn || p[ch.optIn]) && p.status === "active");
  };

  const markSent = async (c: Row) => {
    const people = audience(c);
    await save.mutateAsync({ id: c.id, name: c.name, status: "sent", sent_at: new Date().toISOString(), [ch.countKey]: people.length });
    await Promise.all(people.slice(0, 500).map((p) => logActivity("contact", p.id, ch.kind, `${c.name}`)));
  };

  return (
    <EntityPage
      table={table}
      description={description}
      rowActions={(r) => r.status !== "sent" && (
        <Button size="sm" variant="outline" onClick={() => markSent(r)} disabled={save.isPending}>
          <Send className="size-3.5" />Mark sent ({audience(r).length})
        </Button>
      )}
    />
  );
}
