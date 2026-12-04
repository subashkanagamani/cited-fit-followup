import { createFileRoute } from "@tanstack/react-router";
import { AutomationConditions } from '@/components/crm/AutomationConditions';
import { EntityPage } from "@/components/crm/EntityPage";
import { pageHead } from '@/lib/page-head';

export const Route = createFileRoute("/_authenticated/automations")({
  head: () => pageHead('Automations', 'Workflow rules that act automatically when something happens to a prospect or deal.'),
  component: AutomationsPage,
});

function AutomationsPage() {
  return <EntityPage table="automations" rowActions={row => <AutomationConditions row={row} />} description="When something happens, do something automatically. Switch an automation to Active to start it." />;
}
