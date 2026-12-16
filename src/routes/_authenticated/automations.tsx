import { createFileRoute } from "@tanstack/react-router";
import { AutomationConditions } from '@/components/crm/AutomationConditions';
import { EntityPage } from "@/components/crm/EntityPage";
import { SettingsPage } from "@/components/crm/SettingsLayout";
import { pageHead } from '@/lib/page-head';

export const Route = createFileRoute("/_authenticated/automations")({
  head: () => pageHead('Automations', 'Workflow rules that act automatically when something happens to a prospect or deal.'),
  component: AutomationsPage,
});

function AutomationsPage() {
  return <SettingsPage wide title="Automations" description="When something happens to a prospect or deal, act automatically.">
    <EntityPage table="automations" embedded compact rowActions={row => <AutomationConditions row={row} />} />
  </SettingsPage>;
}
