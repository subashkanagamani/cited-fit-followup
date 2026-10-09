import { createFileRoute } from "@tanstack/react-router";
import { Badge } from "@/components/ui/badge";
import { EntityPage } from "@/components/crm/EntityPage";

export const Route = createFileRoute("/_authenticated/lists")({
  head: () => ({ meta: [{ title: "Lists — RevoLogic" }] }),
  component: () => (
    <EntityPage
      table="contact_lists"
      description="Hand-picked groups of contacts. Add people to a list from their contact page."
      rowActions={(r) => <Badge variant="outline" className="mr-2">{(r.contact_ids ?? []).length} contacts</Badge>}
    />
  ),
});
