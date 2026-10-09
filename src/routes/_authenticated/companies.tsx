import { createFileRoute } from "@tanstack/react-router";
import { EntityPage } from "@/components/crm/EntityPage";

export const Route = createFileRoute("/_authenticated/companies")({
  head: () => ({ meta: [{ title: "Companies — RevoLogic" }] }),
  component: () => <EntityPage table="companies" importable description="Accounts your team is selling to." />,
});
