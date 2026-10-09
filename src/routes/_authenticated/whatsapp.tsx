import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Badge } from "@/components/ui/badge";
import { CampaignPage } from "@/components/crm/CampaignPage";
import { getIntegrationStatus, listWhatsappTemplates } from "@/lib/integrations.functions";

export const Route = createFileRoute("/_authenticated/whatsapp")({
  head: () => ({ meta: [{ title: "WhatsApp — RevoLogic" }, { name: "description", content: "Manage WhatsApp campaigns and approved templates." }, { property: "og:title", content: "WhatsApp — RevoLogic" }, { property: "og:description", content: "Manage WhatsApp campaigns and approved templates." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: WhatsappPage,
});

function Templates() {
  const status = useServerFn(getIntegrationStatus);
  const list = useServerFn(listWhatsappTemplates);
  const { data: integ } = useQuery({ queryKey: ["integrations"], queryFn: () => status() });
  const { data = [], error, isLoading } = useQuery({ queryKey: ["wa-templates"], enabled: !!integ?.whatsapp, queryFn: () => list() });
  if (!integ?.whatsapp) return null;
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-sm font-medium">Approved templates from your WhatsApp Business account</p>
      {isLoading && <p className="mt-2 text-sm text-muted-foreground">Loading…</p>}
      {error && <p className="mt-2 text-sm text-destructive">{(error as Error).message}</p>}
      <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {data.map((t) => (
          <div key={t.name + t.language} className="rounded-lg border p-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <code className="font-medium">{t.name}</code>
              <Badge variant={t.status === "APPROVED" ? "default" : "outline"}>{t.status.toLowerCase()}</Badge>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{t.language} · {t.category.toLowerCase()}</p>
            <p className="mt-2 line-clamp-3 text-xs">{t.body}</p>
          </div>
        ))}
        {!isLoading && !error && data.length === 0 && <p className="text-sm text-muted-foreground">No templates yet. Create one in Meta WhatsApp Manager.</p>}
      </div>
    </div>
  );
}

function WhatsappPage() {
  return <CampaignPage channel="whatsapp" banner={<Templates />} description="Template messages to opted-in contacts with a mobile number (include the country code)." />;
}
