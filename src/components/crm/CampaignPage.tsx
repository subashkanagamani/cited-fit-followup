import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Send, Users, Palette } from "lucide-react";
import { ChannelCampaignWizard } from "./ChannelCampaignWizard";
import { EmailBuilder } from "./EmailBuilder";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { usePagination } from "@/hooks/usePagination";
import { ListPagination } from "./ListPagination";
import { EntityPage } from "./EntityPage";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getIntegrationStatus, sendCampaignBatch } from "@/lib/integrations.functions";
import type { Row } from "@/lib/crm-data";

function Recipients({ campaignId, onClose }: { campaignId: string | null; onClose: () => void }) {
  const { data = [] } = useQuery({
    queryKey: ["recipients", campaignId],
    enabled: !!campaignId,
    queryFn: async () => {
      if (!campaignId) return [];
      return (await supabase.from("campaign_recipients").select("*").eq("campaign_id", campaignId).order("created_at").limit(1000)).data ?? [];
    },
  });
  const pagination = usePagination(data, campaignId ?? "");
  return (
    <Dialog open={!!campaignId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle>Recipients</DialogTitle></DialogHeader>
        {data.length === 0 ? <p className="text-sm text-muted-foreground">Not sent yet.</p> : (
          <Table>
            <TableHeader><TableRow><TableHead>To</TableHead><TableHead>Status</TableHead><TableHead>Details</TableHead></TableRow></TableHeader>
            <TableBody>
              {pagination.pageRows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>{r.address}</TableCell>
                  <TableCell><Badge variant={r.status === "failed" ? "destructive" : "secondary"}>{r.status}</Badge></TableCell>
                  <TableCell className="max-w-sm text-xs text-muted-foreground">{r.error}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <ListPagination {...pagination} />
      </DialogContent>
    </Dialog>
  );
}

export function CampaignPage({ channel, description, banner }: { channel: "email" | "whatsapp"; description: string; banner?: ReactNode }) {
  const table = channel === "email" ? "email_campaigns" : "whatsapp_campaigns";
  const qc = useQueryClient();
  const send = useServerFn(sendCampaignBatch);
  const status = useServerFn(getIntegrationStatus);
  const { data: integ } = useQuery({ queryKey: ["integrations"], queryFn: () => status() });
  const connected = channel === "email" ? !!integ?.resend?.config?.["from_email"] : !!integ?.whatsapp;
  const [progress, setProgress] = useState<{ id: string; done: number; total: number } | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [creating,setCreating] = useState(false);
  const [designing, setDesigning] = useState<Row | null>(null);

  const run = async (c: Row) => {
    setProgress({ id: c.id, done: 0, total: 0 });
    try {
      for (let i = 0; i < 1000; i++) {
        const r = await send({ data: { channel, campaignId: c.id } });
        setProgress({ id: c.id, done: r.total - r.remaining, total: r.total });
        if (!r.remaining) {
          if (r.failed) toast.warning(`${r.total - r.failed} sent, ${r.failed} failed. ${r.lastError ?? ""}`);
          else toast.success(`Sent to ${r.total} contacts`);
          break;
        }
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setProgress(null);
      qc.invalidateQueries();
    }
  };

  if (integ && !connected) return (
    <div className="space-y-4">
      {banner}
      <section className="mx-auto max-w-xl rounded-lg border bg-card p-8 text-center shadow-soft">
        <span className="mx-auto grid size-12 place-items-center rounded-lg bg-accent text-primary"><Send className="size-6" /></span>
        <h2 className="mt-4 text-lg font-semibold">{channel === "email" ? "Set up email newsletters" : "Set up WhatsApp"}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{channel === "email" ? "Send one email to many prospects at once, from your own domain." : "Send approved WhatsApp templates to prospects who agreed to hear from you."}</p>
        <p className="mt-4 text-sm"><span className="font-medium">You need:</span> {channel === "email" ? "a domain you own and access to its DNS settings." : "a Meta business account, a WhatsApp phone number and approved templates."}</p>
        {channel === "email" ? <p className="mt-5 text-sm text-muted-foreground">Open the <b className="text-foreground">Sender domain</b> tab above to verify your domain. Campaigns appear here once it is verified.</p> : <Button asChild className="mt-5"><Link to="/connections">Connect WhatsApp</Link></Button>}
      </section>
    </div>
  );

  return (
    <div className="space-y-4">
      {integ && !connected && (
        <div className="rounded-xl border border-warning bg-card p-4 text-sm">
          {channel === "email" ? <>No verified sender domain yet, so campaigns can't be sent. Open the <b>Sender domain</b> tab to set it up.</> : <>WhatsApp Business isn't connected yet, so campaigns can't be sent.{" "}<Link to="/connections" className="font-medium text-primary">Connect it</Link></>}
        </div>
      )}
      {banner}
      {progress && (
        <div className="rounded-xl border bg-card p-4">
          <p className="mb-2 text-sm">Sending… {progress.done} of {progress.total || "?"}</p>
          <Progress value={progress.total ? (progress.done / progress.total) * 100 : 5} />
        </div>
      )}
      <EntityPage
        table={table}
        description={description}
        onCreate={channel === "email" ? () => setDesigning({ name: "", subject: "", body: "", audience_type: "all_contacts", status: "draft" }) : () => setCreating(true)}
        rowActions={(r) => (
          <>
            {channel === "email" && r.status !== "sent" && <Button size="sm" variant="ghost" onClick={() => setDesigning(r)}><Palette className="size-3.5" />Design</Button>}
            <Button size="sm" variant="ghost" onClick={() => setViewing(r.id)}><Users className="size-3.5" />Recipients</Button>
            {r.status !== "sent" && (
              <Button size="sm" variant="outline" onClick={() => run(r)} disabled={!connected || !!progress}>
                <Send className="size-3.5" />{r.status === "sending" ? "Resume" : "Send now"}
              </Button>
            )}
          </>
        )}
      />
      {channel === "email" && <EmailBuilder table="email_campaigns" row={designing} onClose={() => setDesigning(null)} />}
      {creating && <ChannelCampaignWizard channel="whatsapp" onClose={() => setCreating(false)} />}
      <Recipients campaignId={viewing} onClose={() => setViewing(null)} />
    </div>
  );
}
