import { createFileRoute } from "@tanstack/react-router";
import { EntityPage } from "@/components/crm/EntityPage";

export const Route = createFileRoute("/_authenticated/automations")({
  head: () => ({ meta: [{ title: "Automations — RevoLogic" }, { name: "description", content: "Workflow rules, triggers, and automation activity." }, { property: "og:title", content: "Automations — RevoLogic" }, { property: "og:description", content: "Workflow rules, triggers, and automation activity." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: () => (
    <EntityPage table="automations" description="When something happens, do something automatically. Switch an automation to Active to start it." />
  ),
});
