import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { EntityPage } from "@/components/crm/EntityPage";
import { useCustomFieldDefs } from "@/components/crm/useCustomFieldDefs";

export const Route = createFileRoute("/_authenticated/contacts/")({
  head: () => ({ meta: [{ title: "Contacts — RevoLogic" }] }),
  component: ContactsPage,
});

function ContactsPage() {
  const navigate = useNavigate();
  const extra = useCustomFieldDefs();
  return (
    <EntityPage
      table="contacts" importable extraFields={extra}
      description="Everyone you're talking to. Import a CSV with columns like first_name, last_name, email, mobile."
      onRowClick={(r) => navigate({ to: "/contacts/$id", params: { id: r.id } })}
    />
  );
}
