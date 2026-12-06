import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, Info, MoreHorizontal, Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader, FilterChip } from "@/components/crm/PageHeader";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { StatusPill, useSender } from "@/components/campaigns/CampaignUi";
import { STATUS_LABEL, statusTone, pct, type EmailCampaign } from "@/lib/email-campaign";
import { pageHead } from "@/lib/page-head";
import { shortWhen } from "@/lib/dates";
import { format } from "date-fns";

export const Route = createFileRoute("/_authenticated/email/")({
  head: () => pageHead("Email campaigns", "Designed emails sent to a whole list, with opens, clicks and unsubscribes."),
  component: EmailCampaigns,
});

function useCounts() {
  return useQuery({
    queryKey: ["campaign-channel-counts"],
    queryFn: async () => {
      const [li, wa] = await Promise.all([
        supabase.from("linkedin_campaigns").select("id", { count: "exact", head: true }),
        supabase.from("whatsapp_campaigns").select("id", { count: "exact", head: true }),
      ]);
      return { linkedin: li.count ?? 0, whatsapp: wa.count ?? 0 };
    },
  });
}

function EmailCampaigns() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const sender = useSender();
  const [drafts, setDrafts] = useState(false);
  const { data: counts } = useCounts();
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["email-campaigns"],
    queryFn: async () => {
      const { data, error } = await supabase.from("email_campaigns").select("*").order("updated_at", { ascending: false }).limit(500);
      if (error) throw error;
      return data as unknown as EmailCampaign[];
    },
  });
  const shown = drafts ? rows.filter(r => r.status === "draft") : rows;
  const open = (c: EmailCampaign) => navigate(c.status === "sent" || c.status === "sending" ? { to: "/email/$campaignId/report", params: { campaignId: c.id } } : { to: "/email/$campaignId", params: { campaignId: c.id } });

  const duplicate = async (c: EmailCampaign) => {
    const { data, error } = await supabase.from("email_campaigns").insert({ name: `${c.name} (copy)`, subject: c.subject, body: c.body, design: c.design as never, audience_type: c.audience_type, list_id: c.list_id, from_name: c.from_name, status: "draft" }).select("id").single();
    if (error) { toast.error(error.message); return; }
    qc.invalidateQueries({ queryKey: ["email-campaigns"] });
    navigate({ to: "/email/$campaignId", params: { campaignId: data.id } });
  };
  const remove = async (c: EmailCampaign) => {
    if (!confirm(`Delete “${c.name}”? This can't be undone.`)) return;
    const { error } = await supabase.from("email_campaigns").delete().eq("id", c.id).in("status", ["draft", "scheduled"]);
    if (error) toast.error(error.message); else { toast.success("Campaign deleted"); qc.invalidateQueries({ queryKey: ["email-campaigns"] }); }
  };

  return (
    <div className="space-y-5">
      <PageHeader title="Campaigns" subtitle={sender.email ? `Email campaigns · sent from ${sender.email}` : "Email campaigns · add a sender to start sending"}>
        <Button variant="outline" asChild><Link to="/email/templates"><FileText />Templates</Link></Button>
        <Button asChild><Link to="/email/$campaignId" params={{ campaignId: "new" }}><Plus />Create an email campaign</Link></Button>
      </PageHeader>

      <div className="flex flex-wrap items-center gap-2">
        <Link to="/campaigns" className="filter-chip">All <span className="filter-chip-count">{rows.length + (counts?.linkedin ?? 0) + (counts?.whatsapp ?? 0)}</span></Link>
        <Link to="/campaigns" className="filter-chip">LinkedIn <span className="filter-chip-count">{counts?.linkedin ?? 0}</span></Link>
        <FilterChip active={!drafts} onClick={() => setDrafts(false)} count={rows.length}>Email</FilterChip>
        <Link to="/whatsapp" className="filter-chip">WhatsApp <span className="filter-chip-count">{counts?.whatsapp ?? 0}</span></Link>
        <FilterChip active={drafts} onClick={() => setDrafts(true)} count={rows.filter(r => r.status === "draft").length}>Drafts</FilterChip>
      </div>

      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full min-w-[860px] text-left">
          <thead className="border-b bg-muted/40 text-xs text-muted-foreground"><tr>{["Campaign", "Status", "Recipients", "Opened", "Clicked", "Date", ""].map(h => <th key={h} className="px-5 py-3 font-semibold">{h}</th>)}</tr></thead>
          <tbody className="divide-y">
            {shown.map(c => (
              <tr key={c.id} className="cursor-pointer hover:bg-muted/30" onClick={() => open(c)}>
                <td className="max-w-[420px] px-5 py-3.5"><p className="truncate text-sm font-semibold">{c.name || "Untitled campaign"}</p><p className="truncate text-xs text-muted-foreground">Subject: {c.subject || "not written yet"}</p></td>
                <td className="px-5"><StatusPill tone={statusTone(c.status)}>{STATUS_LABEL[c.status] ?? c.status}</StatusPill></td>
                <td className="px-5 text-sm">{c.recipients ? c.recipients.toLocaleString("en-IN") : "—"}</td>
                <td className="px-5 text-sm">{c.status === "sent" ? <><p className="font-semibold">{pct(c.opens, c.recipients)}</p><p className="text-xs text-muted-foreground">{c.opens} opens</p></> : "—"}</td>
                <td className="px-5 text-sm">{c.status === "sent" ? <><p className="font-semibold">{pct(c.clicks, c.recipients)}</p><p className="text-xs text-muted-foreground">{c.clicks} clicks</p></> : "—"}</td>
                <td className="whitespace-nowrap px-5 text-sm text-muted-foreground">{c.status === "scheduled" && c.scheduled_at ? format(new Date(c.scheduled_at), "EEE d MMM, HH:mm") : c.sent_at ? format(new Date(c.sent_at), "d MMM, HH:mm") : `Edited ${shortWhen(c.updated_at).toLowerCase()}`}</td>
                <td className="px-3" onClick={e => e.stopPropagation()}>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" aria-label="More actions"><MoreHorizontal /></Button></DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => open(c)}>{c.status === "sent" ? "View report" : "Open"}</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => duplicate(c)}>Duplicate</DropdownMenuItem>
                      {["draft", "scheduled"].includes(c.status) && <DropdownMenuItem className="text-destructive" onSelect={() => remove(c)}>Delete</DropdownMenuItem>}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </td>
              </tr>
            ))}
            {!isLoading && !shown.length && <tr><td colSpan={7} className="py-14 text-center"><p className="font-semibold">{drafts ? "No drafts" : "No email campaigns yet"}</p><p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">Send one designed email — a newsletter, offer or announcement — to a whole list.</p>{!drafts && <Button className="mt-4" asChild><Link to="/email/$campaignId" params={{ campaignId: "new" }}><Plus />Create an email campaign</Link></Button>}</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="flex items-start gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm text-accent-foreground"><Info className="mt-0.5 size-4 shrink-0" /><span><b>Email campaigns</b> send one designed email to a whole list. For one-to-one cold outreach, use an outreach sequence instead.</span></p>
    </div>
  );
}
