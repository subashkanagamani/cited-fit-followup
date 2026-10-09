import { createFileRoute, Link } from "@tanstack/react-router";
import { format } from "date-fns";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/crm/PageHeader";
import { DEAL_STAGES } from "@/lib/crm-config";
import { money, useRows } from "@/lib/crm-data";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard — RevoLogic" }, { name: "description", content: "Sales pipeline, contacts, tasks, and recent activity." }, { property: "og:title", content: "Dashboard — RevoLogic" }, { property: "og:description", content: "Sales pipeline, contacts, tasks, and recent activity." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: Dashboard,
});

function Dashboard() {
  const { data: contacts = [] } = useRows("contacts");
  const { data: deals = [] } = useRows("deals");
  const { data: tasks = [] } = useRows("tasks");
  const { data: activities = [] } = useRows("activities");

  const open = deals.filter((d) => d.status === "open");
  const won = deals.filter((d) => d.status === "won");
  const now = Date.now();
  const due = tasks.filter((t) => t.status !== "completed" && t.status !== "cancelled").sort((a, b) => (a.due_at ?? "z").localeCompare(b.due_at ?? "z"));
  const overdue = due.filter((t) => t.due_at && new Date(t.due_at).getTime() < now);
  const chart = DEAL_STAGES.map((s) => ({ stage: s.label, value: deals.filter((d) => d.stage === s.value).reduce((a, d) => a + Number(d.amount), 0) }));

  const kpis = [
    { label: "Contacts", value: contacts.length },
    { label: "Open pipeline", value: money(open.reduce((a, d) => a + Number(d.amount), 0)) },
    { label: "Won", value: money(won.reduce((a, d) => a + Number(d.amount), 0)) },
    { label: "Overdue tasks", value: overdue.length },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Dashboard" description="How your pipeline looks today." />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((k) => (
          <Card key={k.label} className="shadow-soft">
            <CardContent className="p-5"><p className="text-sm text-muted-foreground">{k.label}</p><p className="mt-1 font-display text-2xl font-semibold">{k.value}</p></CardContent>
          </Card>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle className="text-base">Pipeline by stage</CardTitle></CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart}>
                <XAxis dataKey="stage" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v: number) => money(v)} />
                <Bar dataKey="value" fill="var(--chart-1)" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-center justify-between"><CardTitle className="text-base">Up next</CardTitle><Link to="/tasks" className="text-sm text-primary">All tasks</Link></CardHeader>
          <CardContent className="space-y-2">
            {due.slice(0, 6).map((t) => (
              <div key={t.id} className="rounded-lg border p-3 text-sm">
                <p className="font-medium">{t.title}</p>
                <p className={t.due_at && new Date(t.due_at).getTime() < now ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
                  {t.due_at ? format(new Date(t.due_at), "d MMM, HH:mm") : "No due date"}
                </p>
              </div>
            ))}
            {due.length === 0 && <p className="text-sm text-muted-foreground">Nothing due. Nice.</p>}
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader><CardTitle className="text-base">Recent activity</CardTitle></CardHeader>
        <CardContent>
          <ul className="divide-y">
            {activities.slice(0, 12).map((a) => (
              <li key={a.id} className="flex justify-between py-2.5 text-sm"><span>{a.summary}</span><span className="text-muted-foreground">{format(new Date(a.created_at), "d MMM, HH:mm")}</span></li>
            ))}
            {activities.length === 0 && <li className="py-4 text-sm text-muted-foreground">Activity shows up here as your team works.</li>}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
