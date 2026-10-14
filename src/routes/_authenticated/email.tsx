import { createFileRoute } from "@tanstack/react-router";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CampaignPage } from "@/components/crm/CampaignPage";
import { EntityPage } from "@/components/crm/EntityPage";
import { EmailSenderDomain } from "@/components/crm/EmailSenderDomain";
import { EmailBuilder } from "@/components/crm/EmailBuilder";
import { Button } from "@/components/ui/button";
import { Palette } from "lucide-react";
import { useState } from "react";
import type { Row } from "@/lib/crm-data";

function Templates() {
  const [row, setRow] = useState<Row | null>(null);
  return (
    <>
      <EntityPage table="email_templates" description="Reusable emails. Write a simple one, or click Design to build a rich email with drag and drop." rowActions={(r) => <Button size="sm" variant="ghost" onClick={() => setRow(r)}><Palette className="size-3.5" />Design</Button>} />
      <EmailBuilder table="email_templates" row={row} onClose={() => setRow(null)} />
    </>
  );
}

export const Route = createFileRoute("/_authenticated/email")({
  head: () => ({ meta: [{ title: "Email — RevoLogic" }, { name: "description", content: "Manage email campaigns and reusable message templates." }, { property: "og:title", content: "Email — RevoLogic" }, { property: "og:description", content: "Manage email campaigns and reusable message templates." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: () => (
    <Tabs defaultValue="campaigns" className="space-y-6">
      <TabsList><TabsTrigger value="campaigns">Campaigns</TabsTrigger><TabsTrigger value="templates">Templates</TabsTrigger><TabsTrigger value="domain">Sender domain</TabsTrigger></TabsList>
      <TabsContent value="campaigns"><CampaignPage channel="email" description="Create a campaign, then click Design to build it with drag and drop, or write a simple email in the Body field." /></TabsContent>
      <TabsContent value="templates"><Templates /></TabsContent>
      <TabsContent value="domain"><EmailSenderDomain /></TabsContent>
    </Tabs>
  ),
});
