import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { SettingsPage, SettingsSection } from "@/components/crm/SettingsLayout";
import { WhatsappAutomations, WhatsappOverview, WhatsappProfile, WhatsappQuickReplies, WhatsappTemplates } from "@/components/crm/WhatsappSettings";
import { WhatsappOptinTools } from "@/components/campaigns/WhatsappAutomation";
import { useWaAccount, useWaTemplates } from "@/components/campaigns/WhatsappUi";
import { fullName } from "@/lib/crm-data";
import { shortWhen } from "@/lib/dates";
import { pageHead } from "@/lib/page-head";

const TABS = [["overview", "Overview"], ["templates", "Templates"], ["automation", "Automatic replies"], ["quick", "Quick replies"], ["optins", "Opt-ins & links"], ["profile", "Profile"]] as const;
type Tab = (typeof TABS)[number][0];

// Settings → Channels → WhatsApp. Conversations are in the Inbox; broadcasts in Campaigns.
export const Route = createFileRoute("/_authenticated/whatsapp/")({
  validateSearch: (s: Record<string, unknown>): { tab?: Tab } => (TABS.some(([k]) => k === s["tab"]) ? { tab: s["tab"] as Tab } : {}),
  head: () => pageHead("WhatsApp", "Your WhatsApp Business number, templates, automatic replies, quick replies and profile."),
  component: WhatsappPage,
});

function WhatsappPage() {
  const { tab = "overview" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: account, isLoading } = useWaAccount();
  const connected = !!account?.connected;
  const { data: templates = [], error: tplError } = useWaTemplates(connected);

  if (!isLoading && !connected) return <SettingsPage title="WhatsApp" description="Not connected yet.">
    <SettingsSection title="Connect your WhatsApp Business number" description="Uses Meta’s official WhatsApp Business API. Takes a few minutes." actions={<Button asChild><Link to="/whatsapp/connect">Connect WhatsApp</Link></Button>} />
  </SettingsPage>;

  return (
    <SettingsPage wide title="WhatsApp" description={account?.connected && account.number ? `${account.number} · ${account.name}` : "Loading…"}
      actions={<>
        <Button variant="outline" asChild><Link to="/inbox" search={{}}>Open Inbox</Link></Button>
        {tab === "templates" ? <Button asChild><Link to="/whatsapp/templates/$templateId" params={{ templateId: "new" }}><Plus />New template</Link></Button>
          : <Button variant="outline" asChild><Link to="/campaigns" search={{ type: "whatsapp" }}>Broadcasts</Link></Button>}
      </>}
      tabs={<nav className="page-tabs" aria-label="WhatsApp settings">{TABS.map(([k, l]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => navigate({ search: k === "overview" ? {} : { tab: k } })}>{l}{k === "templates" && <span className="page-tab-count">{templates.length}</span>}</button>)}</nav>}>
      <div className={tab === "templates" ? "" : "max-w-[56rem] space-y-6"}>
        {tab === "overview" && account?.connected && <WhatsappOverview account={account} />}
        {tab === "templates" && <WhatsappTemplates templates={templates} error={tplError as Error | null} />}
        {tab === "automation" && <WhatsappAutomations />}
        {tab === "quick" && <WhatsappQuickReplies />}
        {tab === "profile" && <WhatsappProfile />}
        {tab === "optins" && <OptIns phone={account?.connected ? account.number ?? "" : ""} />}
      </div>
    </SettingsPage>
  );
}

function OptIns({ phone }: { phone: string }) {
  const { data: optins } = useQuery({ queryKey: ["wa-optins"], queryFn: async () => {
    const { data, count } = await supabase.from("contacts").select("id, first_name, last_name, mobile, consent_source, consent_at", { count: "exact" }).eq("whatsapp_opt_in", true).not("mobile", "is", null).order("consent_at", { ascending: false, nullsFirst: false }).limit(200);
    return { rows: data ?? [], count: count ?? 0 };
  } });
  return <>
    <WhatsappOptinTools phone={phone} />
    <SettingsSection title="Opted-in contacts" description={`${(optins?.count ?? 0).toLocaleString("en-IN")} people can receive broadcasts and templates.`} flush>
      <div className="divide-y">{(optins?.rows ?? []).map(c => <div key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm">
        <Link to="/prospects/$id" params={{ id: c.id }} className="min-w-40 flex-1 font-medium hover:underline">{fullName(c)}</Link>
        <span className="text-muted-foreground">{c.mobile}</span><span className="text-muted-foreground">{c.consent_source || "—"}</span><span className="w-24 text-right text-muted-foreground">{c.consent_at ? shortWhen(c.consent_at) : ""}</span>
      </div>)}{!optins?.rows.length && <p className="px-5 py-6 text-sm text-muted-foreground">No opted-in contacts yet.</p>}</div>
    </SettingsSection>
  </>;
}
