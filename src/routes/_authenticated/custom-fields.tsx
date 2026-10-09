import { createFileRoute } from "@tanstack/react-router";
import { EntityPage } from "@/components/crm/EntityPage";

export const Route = createFileRoute("/_authenticated/custom-fields")({
  head: () => ({ meta: [{ title: "Custom fields — RevoLogic" }, { name: "description", content: "Manage custom contact fields for your sales workspace." }, { property: "og:title", content: "Custom fields — RevoLogic" }, { property: "og:description", content: "Manage custom contact fields for your sales workspace." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: () => <EntityPage table="custom_fields" description="Extra fields that appear on every contact's form." />,
});
