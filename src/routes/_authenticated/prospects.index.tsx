import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";
import { ProspectsTable } from "@/components/crm/ProspectsTable";

export const Route = createFileRoute("/_authenticated/prospects/")({
  head: () => pageHead('Prospects', 'Find, import and organise the people you will contact.'),
  component: ProspectsTable,
});
