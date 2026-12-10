import { useEffect, useState } from "react";
import { Layers, Linkedin, Mail, MailPlus, MessageCircle, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/**
 * Every kind of campaign, named by channel. The three sequences share one builder (1:1, step by step,
 * stop on reply) and only start from different playbooks; newsletters and broadcasts send one message to a list.
 */
export type CampaignType = "linkedin" | "email_sequence" | "multichannel" | "email" | "whatsapp" | "ai";
/** Everything you build step by step yourself; "ai" is the separate AI campaign flow. */
export const MANUAL_TYPES: CampaignType[] = ["linkedin", "email_sequence", "multichannel", "email", "whatsapp"];
export type SequencePreset = "linkedin" | "email" | "multichannel";
export const presetOf = (t: CampaignType): SequencePreset | null => t === "linkedin" ? "linkedin" : t === "email_sequence" ? "email" : t === "multichannel" ? "multichannel" : null;

const TYPES: { key: CampaignType; group: "ai" | "sequence" | "broadcast"; title: string; text: string; tags: string[]; icon: typeof Mail; tone: string }[] = [
  { key: "ai", group: "ai", title: "AI campaign", text: "Upload leads and answer a few questions. AI researches each lead and writes their messages; you approve before anything sends.", tags: ["LinkedIn", "Email", "Researched per lead"], icon: Sparkles, tone: "bg-accent text-primary" },
  { key: "linkedin", group: "sequence", title: "LinkedIn campaign", text: "Profile visits, connection requests and messages from your LinkedIn accounts.", tags: ["Connect", "Follow up"], icon: Linkedin, tone: "bg-accent text-primary" },
  { key: "email_sequence", group: "sequence", title: "Email sequence", text: "1:1 cold emails and follow-ups from your own mailboxes, in the same thread.", tags: ["Cold email", "Follow-ups"], icon: MailPlus, tone: "bg-coral-soft text-destructive" },
  { key: "multichannel", group: "sequence", title: "Multichannel sequence", text: "LinkedIn, email and WhatsApp steps in one flow, with conditions.", tags: ["LinkedIn + email", "WhatsApp"], icon: Layers, tone: "bg-accent text-primary" },
  { key: "email", group: "broadcast", title: "Email newsletter", text: "One designed email to a whole list: newsletters, offers, announcements.", tags: ["Newsletters", "Promotions"], icon: Mail, tone: "bg-coral-soft text-destructive" },
  { key: "whatsapp", group: "broadcast", title: "WhatsApp broadcast", text: "An approved WhatsApp template to everyone in a list who opted in.", tags: ["Offers", "Reminders"], icon: MessageCircle, tone: "bg-success-soft text-success" },
];

/** "What do you want to send?" — the first step of every new campaign. `only` narrows it to one channel's options. */
export function ChooseCampaignType({ open, onClose, onChoose, initial, only }: { open: boolean; onClose: () => void; onChoose: (t: CampaignType) => void; initial?: CampaignType | undefined; only?: CampaignType[] | undefined }) {
  const options = TYPES.filter(t => !only?.length || only.includes(t.key));
  const first = initial && options.some(o => o.key === initial) ? initial : options[0]!.key;
  const [sel, setSel] = useState<CampaignType>(first);
  useEffect(() => { if (open) setSel(first); }, [open, first]);
  const picked = options.find(t => t.key === sel) ?? options[0]!;
  const groups = (["ai", "sequence", "broadcast"] as const).map(g => ({ g, items: options.filter(o => o.group === g) })).filter(x => x.items.length);
  return (
    <Dialog open={open} onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle className="text-xl">What do you want to send?</DialogTitle><DialogDescription>{options.some(o => o.key === "ai") ? "Let AI write a message for each lead, or build a sequence or broadcast yourself." : "Sequences reach people one by one and stop when they reply. Broadcasts send one message to a whole list."}</DialogDescription></DialogHeader>
        <div role="radiogroup" aria-label="Campaign type" className="space-y-4">
          {groups.map(({ g, items }) => (
            <div key={g} className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g === "ai" ? "AI · written for each lead" : g === "sequence" ? "Manual sequences · 1:1 outreach you write" : "Manual broadcasts · one message to a list"}</p>
              <div className={cn("grid gap-3", items.length > 2 ? "sm:grid-cols-3" : items.length === 1 ? "" : "sm:grid-cols-2")}>
                {items.map(t => { const Icon = t.icon; return (
                  <button key={t.key} type="button" role="radio" aria-checked={sel === t.key} onClick={() => setSel(t.key)} onDoubleClick={() => onChoose(t.key)}
                    className={cn("flex flex-col rounded-xl border p-4 text-left transition", sel === t.key ? "border-primary ring-2 ring-primary" : "hover:border-primary/40")}>
                    <span className={cn("grid size-9 place-items-center rounded-lg", t.tone)}><Icon className="size-4" /></span>
                    <p className="mt-3 font-bold">{t.title}</p>
                    <p className="mt-1 flex-1 text-sm text-muted-foreground">{t.text}</p>
                    <div className="mt-3 flex flex-wrap gap-1.5">{t.tags.map(tag => <span key={tag} className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">{tag}</span>)}</div>
                  </button>
                ); })}
              </div>
            </div>
          ))}
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={() => onChoose(picked.key)}>Continue with {picked.title}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
