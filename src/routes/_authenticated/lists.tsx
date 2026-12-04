import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EntityPage } from "@/components/crm/EntityPage";

export const Route = createFileRoute("/_authenticated/lists")({
  head: () => ({ meta: [{ title: "Lists — RevoLogic" }, { name: "description", content: "Manage contact lists and campaign audiences." }, { property: "og:title", content: "Lists — RevoLogic" }, { property: "og:description", content: "Manage contact lists and campaign audiences." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: () => (
    <EntityPage
      table="contact_lists"
      headerExtra={<Button variant="outline" className="h-10" asChild><Link to="/segments">Smart lists</Link></Button>}
      description="Hand-picked groups of prospects to use as a campaign audience. Smart lists fill themselves from rules."
      rowActions={(r) => <Badge variant="outline" className="mr-2">{(r.contact_ids ?? []).length} people</Badge>}
    />
  ),
});
