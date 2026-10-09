import { createFileRoute } from "@tanstack/react-router";
import { CampaignPage } from "@/components/crm/CampaignPage";

export const Route = createFileRoute("/_authenticated/whatsapp")({
  head: () => ({ meta: [{ title: "WhatsApp — RevoLogic" }] }),
  component: () => <CampaignPage table="whatsapp_campaigns" description="Broadcasts to opted-in contacts with a mobile number." />,
});
