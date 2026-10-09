import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { EntityPage } from "@/components/crm/EntityPage";
import { useCustomFieldDefs } from "@/components/crm/useCustomFieldDefs";
import { LinkedinImportDialog } from "@/components/crm/LinkedinImportDialog";
import { ContactImportDialog } from "@/components/crm/ContactImportDialog";

export const Route = createFileRoute("/_authenticated/contacts/")({
  head: () => ({ meta: [{ title: "Contacts — RevoLogic" }] }),
  component: ContactsPage,
});

function ContactsPage() {
  const navigate = useNavigate();
  const extra = useCustomFieldDefs();
  return (
    <EntityPage
      table="contacts" extraFields={extra} headerExtra={<><LinkedinImportDialog /><ContactImportDialog /></>}
      description="Everyone you're talking to. Add people from LinkedIn profile links or a LinkedIn search, or import a CSV, Excel file or pasted list."
      onRowClick={(r) => navigate({ to: "/contacts/$id", params: { id: r.id } })}
    />
  );
}
