import { createFileRoute } from "@tanstack/react-router";
import { EntityPage } from "@/components/crm/EntityPage";

export const Route = createFileRoute("/_authenticated/companies")({
  head: () => ({ meta: [{ title: "Companies — RevoLogic" }, { name: "description", content: "Manage company records and sales accounts." }, { property: "og:title", content: "Companies — RevoLogic" }, { property: "og:description", content: "Manage company records and sales accounts." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: () => <EntityPage table="companies" importable description="Accounts your team is selling to." />,
});
