import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { FileText, Globe, Inbox, Mail, MessageCircle, QrCode, Reply } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useSender } from "@/components/campaigns/CampaignUi";
import { useWaAccount, useWaTemplates } from "@/components/campaigns/WhatsappUi";
import { listMailboxes } from "@/lib/mailboxes.functions";
import { cn } from "@/lib/utils";

function Tool({ to, search, icon, children }: { to: string; search?: Record<string, string>; icon: ReactNode; children: ReactNode }) {
  return <Link to={to as never} search={search as never} className="inline-flex items-center gap-1.5 rounded-lg border bg-card px-3 py-1.5 text-sm font-medium hover:border-primary/50 hover:text-primary">{icon}{children}</Link>;
}

/**
 * The setup strip shown in Campaigns when the Email or WhatsApp filter is on: whether the channel is
 * ready to send, and one click to its templates and settings. Campaigns stays the only list of
 * campaigns; these pages hold what campaigns use.
 */
export function ChannelTools({ channel }: { channel: "email" | "whatsapp" }) {
  const sender = useSender();
  const listBoxes = useServerFn(listMailboxes);
  const { data: boxes = [] } = useQuery({ queryKey: ["mailboxes"], queryFn: () => listBoxes(), enabled: channel === "email" });
  const { data: wa } = useWaAccount();
  const connected = !!wa?.connected;
  const { data: templates = [] } = useWaTemplates(channel === "whatsapp" && connected);
  if (channel === "email") {
    const ready = sender.verified || boxes.length > 0;
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card px-4 py-3">
        <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", ready ? "bg-success-soft text-success" : "bg-warning-soft text-[#B45309]")}><Mail className="size-4" /></span>
        <div className="min-w-[16rem] flex-1 text-sm">
          <p className="font-medium">{sender.verified ? `Email newsletters send from ${sender.email}` : sender.email ? `Verify ${sender.email} to send email newsletters` : "Add a sender domain to send email newsletters"}</p>
          <p className="text-muted-foreground">{boxes.length ? `${boxes.length} ${boxes.length === 1 ? "mailbox" : "mailboxes"} connected for 1:1 emails in outreach sequences.` : "Connect a mailbox to send 1:1 emails in outreach sequences."}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Tool to="/email/templates" icon={<FileText className="size-4" />}>Templates</Tool>
          <Tool to="/email/templates" search={{ tab: "sender" }} icon={<Globe className="size-4" />}>Sender domain</Tool>
          <Tool to="/email-accounts" icon={<Inbox className="size-4" />}>Mailboxes</Tool>
        </div>
      </div>
    );
  }
  const approved = templates.filter(t => t.status === "APPROVED").length;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card px-4 py-3">
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", connected ? "bg-success-soft text-success" : "bg-warning-soft text-[#B45309]")}><MessageCircle className="size-4" /></span>
      <div className="min-w-[16rem] flex-1 text-sm">
        <p className="font-medium">{connected ? `WhatsApp Business: ${wa.number || "connected"}${wa.name ? ` · ${wa.name}` : ""}` : "WhatsApp Business isn't connected yet"}</p>
        <p className="text-muted-foreground">{connected ? `${approved} approved ${approved === 1 ? "template" : "templates"}. Broadcasts go only to contacts who opted in.` : "Connect your number through Meta's official API to send broadcasts and WhatsApp steps."}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {connected ? <>
          <Tool to="/whatsapp" search={{ tab: "templates" }} icon={<FileText className="size-4" />}>Templates</Tool>
          <Tool to="/whatsapp" search={{ tab: "optins" }} icon={<QrCode className="size-4" />}>Opt-ins</Tool>
          <Tool to="/whatsapp" search={{ tab: "automation" }} icon={<Reply className="size-4" />}>Auto-replies</Tool>
        </> : <Button asChild size="sm"><Link to="/whatsapp/connect">Connect WhatsApp</Link></Button>}
      </div>
    </div>
  );
}
