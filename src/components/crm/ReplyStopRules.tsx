import { Ban, MessageSquareReply, UserX } from "lucide-react";
import { Switch } from "@/components/ui/switch";

/** Plain-language stop conditions every lead in a LinkedIn campaign follows. */
export function ReplyStopRules({ stopOnReply, onChange }: { stopOnReply: boolean; onChange?: (value: boolean) => void }) {
  const rows = [
    { icon: MessageSquareReply, when: "Lead replies on LinkedIn", then: stopOnReply ? "All remaining steps stop for this lead, in every campaign that stops on reply" : "Replies are counted, but this campaign keeps sending", toggle: true },
    { icon: Ban, when: "Lead unsubscribes or is marked do-not-contact", then: "Skipped before every step" },
    { icon: UserX, when: "Connection request isn't accepted", then: "Moves to the No path after the wait you set" },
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
