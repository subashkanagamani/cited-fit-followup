import { createFileRoute } from "@tanstack/react-router";
import { EntityPage } from "@/components/crm/EntityPage";

export const Route = createFileRoute("/_authenticated/custom-fields")({
  head: () => ({ meta: [{ title: "Custom fields — RevoLogic" }] }),
  component: () => <EntityPage table="custom_fields" description="Extra fields that appear on every contact's form." />,
});
