import { createFileRoute } from "@tanstack/react-router";
import { Badge } from "@/components/ui/badge";
import { EntityPage } from "@/components/crm/EntityPage";
import { matchSegment, useRows } from "@/lib/crm-data";

export const Route = createFileRoute("/_authenticated/segments")({
  head: () => ({ meta: [{ title: "Segments — RevoLogic" }] }),
  component: SegmentsPage,
});

function SegmentsPage() {
  const { data: contacts = [] } = useRows("contacts");
  return (
    <EntityPage
      table="segments"
      description="Groups that update automatically from a rule."
      rowActions={(r) => (
        <Badge variant="outline" className="mr-2">
          {contacts.filter((c) => matchSegment(c, r.rule_field, r.rule_op, r.rule_value)).length} match
        </Badge>
      )}
    />
  );
}
