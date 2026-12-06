import { useEffect, useState } from "react";
import { Layers, Mail, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export type CampaignType = "sequence" | "email" | "whatsapp";
const TYPES: { key: CampaignType; title: string; text: string; tags: string[]; icon: typeof Mail; tone: string; button: string }[] = [
  { key: "sequence", title: "Outreach sequence", text: "LinkedIn + email steps, one person at a time. Stops when they reply.", tags: ["Cold outreach", "Follow-ups"], icon: Layers, tone: "bg-accent text-primary", button: "Continue with Outreach sequence" },
  { key: "email", title: "Email campaign", text: "One designed email to a list. Newsletters, offers, announcements.", tags: ["Newsletters", "Promotions"], icon: Mail, tone: "bg-coral-soft text-destructive", button: "Continue with Email campaign" },
  { key: "whatsapp", title: "WhatsApp broadcast", text: "An approved WhatsApp template to people who opted in.", tags: ["Offers", "Reminders"], icon: MessageCircle, tone: "bg-success-soft text-success", button: "Continue with WhatsApp broadcast" },
];

/** "What do you want to send?" — the first step of every new campaign. */
export function ChooseCampaignType({ open, onClose, onChoose, initial = "sequence" }: { open: boolean; onClose: () => void; onChoose: (t: CampaignType) => void; initial?: CampaignType }) {
  const [sel, setSel] = useState<CampaignType>(initial);
  useEffect(() => { if (open) setSel(initial); }, [open, initial]);
  const picked = TYPES.find(t => t.key === sel)!;
  return (
    <Dialog open={open} onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-3xl">
        <DialogHeader><DialogTitle className="text-xl">What do you want to send?</DialogTitle><DialogDescription>Pick the type that fits. You can mix channels in a sequence.</DialogDescription></DialogHeader>
        <div role="radiogroup" className="grid gap-3 sm:grid-cols-3">
          {TYPES.map(t => { const Icon = t.icon; return (
            <button key={t.key} type="button" role="radio" aria-checked={sel === t.key} onClick={() => setSel(t.key)} onDoubleClick={() => onChoose(t.key)}
              className={cn("flex flex-col rounded-xl border p-4 text-left transition", sel === t.key ? "border-primary ring-2 ring-primary" : "hover:border-primary/40")}>
              <span className={cn("grid size-9 place-items-center rounded-lg", t.tone)}><Icon className="size-4" /></span>
              <p className="mt-4 font-bold">{t.title}</p>
              <p className="mt-1 flex-1 text-sm text-muted-foreground">{t.text}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">{t.tags.map(tag => <span key={tag} className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">{tag}</span>)}</div>
            </button>
          ); })}
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={() => onChoose(sel)}>{picked.button}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
