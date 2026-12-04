import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { pageHead } from "@/lib/page-head";
import { EntityPage } from "@/components/crm/EntityPage";
import { useCustomFieldDefs } from "@/components/crm/useCustomFieldDefs";
import { LinkedinImportDialog } from "@/components/crm/LinkedinImportDialog";
import { ContactImportDialog } from "@/components/crm/ContactImportDialog";

import { OutreachLeads } from '@/components/crm/OutreachOperations';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export const Route = createFileRoute("/_authenticated/contacts/")({
  head: () => pageHead('Prospects', 'Find, import and organise the people you will contact.'),
  component: ContactsPage,
});

function ContactsPage() {
  const navigate = useNavigate();
  const extra = useCustomFieldDefs();
  return (
    <Tabs defaultValue="directory" className="space-y-5"><TabsList><TabsTrigger value="directory">All people</TabsTrigger><TabsTrigger value="operations">Duplicates & clean-up</TabsTrigger></TabsList><TabsContent value="directory"><EntityPage
      table="contacts" extraFields={extra} headerExtra={<><Button variant="outline" asChild><Link to="/lead-finder"><Sparkles className="size-4" />Find leads</Link></Button><LinkedinImportDialog /><ContactImportDialog /></>}
      description="Everyone you're talking to. Add people from LinkedIn profile links or a LinkedIn search, or import a CSV, Excel file or pasted list."
      onRowClick={(r) => navigate({ to: "/contacts/$id", params: { id: r.id } })}
    /></TabsContent><TabsContent value="operations"><OutreachLeads defaultTab="duplicates" /></TabsContent></Tabs>
  );
}
