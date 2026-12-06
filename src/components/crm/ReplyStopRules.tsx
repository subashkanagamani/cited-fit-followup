import { Ban, MessageSquareReply, UserX } from "lucide-react";
import { Switch } from "@/components/ui/switch";

export type CampaignChannels = { linkedin: boolean; email: boolean; whatsapp: boolean; invites?: boolean };

/** Plain-language stop conditions every lead follows, worded for the channels the sequence uses. */
export function ReplyStopRules({ stopOnReply, onChange, channels = { linkedin: true, email: false, whatsapp: false, invites: true } }: { stopOnReply: boolean; onChange?: (value: boolean) => void; channels?: CampaignChannels }) {
  const replyWhen = channels.linkedin ? "Lead replies on LinkedIn" : "Lead replies to your outreach";
  const replyThen = !stopOnReply ? "Replies are counted, but this campaign keeps sending"
    : channels.linkedin ? `All remaining steps stop for this lead, in every campaign that stops on reply${channels.email || channels.whatsapp ? ". Email and WhatsApp replies reach your own inbox: stop the lead from the campaign's Audience tab" : ""}`
    : "Email and WhatsApp replies reach your own inbox. Stop the lead from the campaign's Audience tab and no more steps go out";
  const rows = [
    { icon: MessageSquareReply, when: replyWhen, then: replyThen, toggle: true },
    { icon: Ban, when: channels.email && !channels.linkedin ? "Lead unsubscribes, bounces or is marked do-not-contact" : "Lead unsubscribes or is marked do-not-contact", then: "Skipped before every step" },
    ...(channels.invites ?? channels.linkedin ? [{ icon: UserX, when: "Connection request isn't accepted", then: "Moves to the No path after the wait you set" }] : []),
  ];
  return (
    <section className="rounded-lg border bg-muted/30 p-4" aria-label="Stop conditions">
      <h4 className="font-medium">Stop conditions</h4>
      <p className="text-xs text-muted-foreground">Checked before each step for every lead.</p>
      <ul className="mt-3 space-y-3">
        {rows.map(({ icon: Icon, when, then, toggle }) => (
          <li key={when} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 text-sm">
            <Icon className="mt-0.5 size-4 shrink-0 text-primary" />
            <div className="min-w-0"><p className="font-medium">If: {when}</p><p className="text-muted-foreground">Then: {then}</p></div>
            {toggle && onChange ? <Switch checked={stopOnReply} onCheckedChange={onChange} aria-label="Stop outreach when the lead replies" /> : <span />}
          </li>
        ))}
      </ul>
    </section>
  );
}
