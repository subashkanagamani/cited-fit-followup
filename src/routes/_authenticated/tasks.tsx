import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Check } from "lucide-react";
import { EntityPage } from "@/components/crm/EntityPage";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSave, type Row } from "@/lib/crm-data";

export const Route = createFileRoute("/_authenticated/tasks")({
  head: () => ({ meta: [{ title: "Tasks — RevoLogic" }, { name: "description", content: "Manage calls, meetings, and follow-up tasks." }, { property: "og:title", content: "Tasks — RevoLogic" }, { property: "og:description", content: "Manage calls, meetings, and follow-up tasks." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: TasksPage,
});

function TasksPage() {
  const [tab, setTab] = useState("open");
  const save = useSave("tasks", "task", "title");
  const now = Date.now();
  const filter = (r: Row) =>
    tab === "all" ? true
    : tab === "done" ? r.status === "completed"
    : tab === "overdue" ? r.status !== "completed" && r.status !== "cancelled" && r.due_at && new Date(r.due_at).getTime() < now
    : r.status === "pending" || r.status === "in_progress";
  return (
    <EntityPage
      table="tasks" filter={filter} description="Calls, meetings and follow-ups."
      headerExtra={<>
        <Button variant="outline" asChild><Link to="/linkedin" search={{ tab: "tasks" }}>LinkedIn steps queue</Link></Button>
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="open">Open</TabsTrigger>
            <TabsTrigger value="overdue">Overdue</TabsTrigger>
            <TabsTrigger value="done">Done</TabsTrigger>
            <TabsTrigger value="all">All</TabsTrigger>
          </TabsList>
        </Tabs>
      </>}
      rowActions={(r) => r.status !== "completed" && (
        <Button size="icon" variant="ghost" aria-label="Mark complete" onClick={() => save.mutate({ id: r.id, status: "completed", title: r.title })}>
          <Check className="size-4 text-success" />
        </Button>
      )}
    />
  );
}
