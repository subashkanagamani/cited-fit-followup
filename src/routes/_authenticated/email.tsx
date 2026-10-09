import { createFileRoute } from "@tanstack/react-router";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CampaignPage } from "@/components/crm/CampaignPage";
import { EntityPage } from "@/components/crm/EntityPage";

export const Route = createFileRoute("/_authenticated/email")({
  head: () => ({ meta: [{ title: "Email — RevoLogic" }] }),
  component: () => (
    <Tabs defaultValue="campaigns" className="space-y-6">
      <TabsList><TabsTrigger value="campaigns">Campaigns</TabsTrigger><TabsTrigger value="templates">Templates</TabsTrigger></TabsList>
      <TabsContent value="campaigns"><CampaignPage channel="email" description="Sent through Amazon SES to opted-in contacts, or to one list." /></TabsContent>
      <TabsContent value="templates"><EntityPage table="email_templates" description="Reusable email content." /></TabsContent>
    </Tabs>
  ),
});
