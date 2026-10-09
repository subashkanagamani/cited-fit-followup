import { createFileRoute } from "@tanstack/react-router";
import { Badge } from "@/components/ui/badge";
import { EntityPage } from "@/components/crm/EntityPage";

export const Route = createFileRoute("/_authenticated/lists")({
  head: () => ({ meta: [{ title: "Lists — RevoLogic" }, { name: "description", content: "Manage contact lists and campaign audiences." }, { property: "og:title", content: "Lists — RevoLogic" }, { property: "og:description", content: "Manage contact lists and campaign audiences." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: () => (
    <EntityPage
      table="contact_lists"
      description="Hand-picked groups of contacts. Add people to a list from their contact page."
      rowActions={(r) => <Badge variant="outline" className="mr-2">{(r.contact_ids ?? []).length} contacts</Badge>}
    />
  ),
});
