import { createFileRoute } from "@tanstack/react-router";
import { EntityPage } from "@/components/crm/EntityPage";

export const Route = createFileRoute("/_authenticated/automations")({
  head: () => ({ meta: [{ title: "Automations — RevoLogic" }] }),
  component: () => (
    <EntityPage table="automations" description="When something happens, do something automatically. Switch an automation to Active to start it." />
  ),
});
