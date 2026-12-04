import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { LayoutGrid, List } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EntityPage } from "@/components/crm/EntityPage";
import { EntityForm } from "@/components/crm/EntityForm";
import { PageHeader } from "@/components/crm/PageHeader";
import { DEAL_STAGES, ENTITIES } from "@/lib/crm-config";
import { fullName, logActivity, money, useRows, useSave, type Row } from "@/lib/crm-data";

export const Route = createFileRoute("/_authenticated/deals")({
  head: () => ({ meta: [{ title: "Deals — RevoLogic" }, { name: "description", content: "Manage opportunities and your sales pipeline." }, { property: "og:title", content: "Deals — RevoLogic" }, { property: "og:description", content: "Manage opportunities and your sales pipeline." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: DealsPage,
});

function DealsPage() {
  const [view, setView] = useState<"board" | "table">("board");
  const toggle = (
    <Button variant="outline" onClick={() => setView(view === "board" ? "table" : "board")}>
      {view === "board" ? <><List className="size-4" />Table</> : <><LayoutGrid className="size-4" />Board</>}
    </Button>
  );
  return view === "table" ? <EntityPage table="deals" importable headerExtra={toggle} description="Every opportunity in one list." /> : <Board toggle={toggle} />;
}

function Board({ toggle }: { toggle: React.ReactNode }) {
  const { data: deals = [] } = useRows("deals");
  const { data: contacts = [] } = useRows("contacts");
  const save = useSave("deals");
  const [editing, setEditing] = useState<Row | null>(null);
  const [open, setOpen] = useState(false);
  const [over, setOver] = useState<string | null>(null);

  const move = async (id: string, stage: string) => {
    const d = deals.find((x) => x.id === id);
    if (!d || d.stage === stage) return;
    const status = stage === "won" ? "won" : stage === "lost" ? "lost" : "open";
    await save.mutateAsync({ id, name: d.name, stage, status, probability: stage === "won" ? 100 : stage === "lost" ? 0 : d.probability });
    await logActivity("deal", id, "deal_stage_changed", `${d.name} moved to ${DEAL_STAGES.find((s) => s.value === stage)?.label}`);
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Pipeline" description="Drag cards between stages.">
        {toggle}
        <Button onClick={() => { setEditing(null); setOpen(true); }}>New deal</Button>
      </PageHeader>
      <div className="flex gap-4 overflow-x-auto pb-4">
        {DEAL_STAGES.map((s) => {
          const col = deals.filter((d) => d.stage === s.value);
          return (
            <div key={s.value}
              onDragOver={(e) => { e.preventDefault(); setOver(s.value); }}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => { setOver(null); move(e.dataTransfer.getData("id"), s.value); }}
              className={`w-72 shrink-0 rounded-xl p-3 transition-colors ${over === s.value ? "bg-accent" : "bg-muted"}`}>
              <div className="mb-3 flex items-baseline justify-between px-1">
                <h3 className="text-sm font-semibold">{s.label} <span className="text-muted-foreground">{col.length}</span></h3>
                <span className="text-xs text-muted-foreground">{money(col.reduce((a, d) => a + Number(d.amount), 0))}</span>
              </div>
              <div className="min-h-24 space-y-2">
                {col.map((d) => (
                  <button key={d.id} draggable onDragStart={(e) => e.dataTransfer.setData("id", d.id)}
                    onClick={() => { setEditing(d); setOpen(true); }}
                    className="block w-full cursor-grab rounded-lg border bg-card p-3 text-left shadow-soft active:cursor-grabbing">
                    <p className="text-sm font-medium">{d.name}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{fullName(contacts.find((c) => c.id === d.contact_id)) || "No contact"}</p>
                    <p className="mt-2 text-sm font-semibold text-primary">{money(d.amount)}</p>
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <EntityForm open={open} onOpenChange={setOpen} fields={ENTITIES.deals.fields} initial={editing}
        title={editing ? "Edit deal" : "New deal"} saving={save.isPending}
        onSubmit={(v) => save.mutate(v, { onSuccess: (d) => { setOpen(false); logActivity("deal", d.id, editing ? "deal_updated" : "deal_created", `${editing ? "Updated" : "Created"} deal ${d.name}`); } })} />
    </div>
  );
}
