import { createFileRoute } from "@tanstack/react-router";
import { CampaignPage } from "@/components/crm/CampaignPage";

export const Route = createFileRoute("/_authenticated/linkedin")({
  head: () => ({ meta: [{ title: "LinkedIn — RevoLogic" }] }),
  component: () => <CampaignPage table="linkedin_campaigns" description="Connection-request campaigns to contacts with a LinkedIn profile." />,
});
