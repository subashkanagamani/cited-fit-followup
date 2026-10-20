import { createFileRoute } from "@tanstack/react-router";
import { AutomationConditions } from '@/components/crm/AutomationConditions';
import { EntityPage } from "@/components/crm/EntityPage";
import { PageHeader } from "@/components/crm/PageHeader";
import { LinkedinCampaigns } from "@/components/crm/LinkedinCampaigns";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const Route = createFileRoute("/_authenticated/automations")({
  head: () => ({ meta: [{ title: "Automations — RevoLogic" }, { name: "description", content: "Multichannel outreach sequences combining LinkedIn, email, and WhatsApp steps, plus workflow rules." }, { property: "og:title", content: "Automations — RevoLogic" }, { property: "og:description", content: "Multichannel outreach sequences combining LinkedIn, email, and WhatsApp steps, plus workflow rules." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: AutomationsPage,
});

function AutomationsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Multichannel outreach (Automation)" />
      <Tabs defaultValue="sequences" className="space-y-6">
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="sequences">Outreach sequences</TabsTrigger>
          <TabsTrigger value="rules">Workflow rules</TabsTrigger>
        </TabsList>
        <TabsContent value="sequences"><LinkedinCampaigns /></TabsContent>
        <TabsContent value="rules">
          <EntityPage table="automations" rowActions={row=><AutomationConditions row={row}/>} description="When something happens, do something automatically. Switch an automation to Active to start it." />
        </TabsContent>
      </Tabs>
    </div>
  );
}
