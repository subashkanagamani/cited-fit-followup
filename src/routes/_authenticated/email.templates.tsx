import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Palette } from "lucide-react";
import { PageHeader } from "@/components/crm/PageHeader";
import { EntityPage } from "@/components/crm/EntityPage";
import { EmailSenderDomain } from "@/components/crm/EmailSenderDomain";
import { EmailBuilder } from "@/components/crm/EmailBuilder";
import { Button } from "@/components/ui/button";
import { pageHead } from "@/lib/page-head";
import type { Row } from "@/lib/crm-data";

export const Route = createFileRoute("/_authenticated/email/templates")({
  validateSearch: (s: Record<string, unknown>) => ({ tab: s["tab"] === "sender" ? "sender" as const : "templates" as const }),
  head: () => pageHead("Email templates", "Reusable email designs and the domain your campaigns are sent from."),
  component: EmailTemplates,
});

function EmailTemplates() {
  const { tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [row, setRow] = useState<Row | null>(null);
  return (
    <div className="space-y-5">
      <PageHeader title="Email" subtitle="Saved designs you can start a campaign from, and the domain email campaigns are sent from."
        tabs={<nav className="page-tabs" aria-label="Email settings">{(["templates", "sender"] as const).map(t => <button key={t} type="button" aria-pressed={tab === t} onClick={() => navigate({ search: { tab: t } })}>{t === "templates" ? "Templates" : "Sender domain"}</button>)}</nav>}><Button variant="outline" asChild><Link to="/campaigns" search={{ type: "email" }}>All email campaigns</Link></Button></PageHeader>
      {tab === "templates" ? <>
        <EntityPage embedded table="email_templates" description="Reusable emails. Click Design to build a rich email with drag and drop." rowActions={(r) => <Button size="sm" variant="ghost" onClick={() => setRow(r)}><Palette className="size-3.5" />Design</Button>} />
        <EmailBuilder table="email_templates" row={row} onClose={() => setRow(null)} />
      </> : <EmailSenderDomain />}
    </div>
  );
}
