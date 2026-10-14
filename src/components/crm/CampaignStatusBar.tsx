import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { LeadStatusCounts } from "@/lib/campaign-status";

const statuses = [
  { key: "finished", label: "Finished", color: "text-sequence-finished", background: "bg-sequence-finished", description: "Total leads that completed their sequence, stopped after replying, failed, or were excluded." },
  { key: "waiting", label: "Waiting", color: "text-sequence-waiting", background: "bg-sequence-waiting", description: "Total leads paused in the sequence or waiting for an invitation acceptance or reply." },
  { key: "continuing", label: "Continuing", color: "text-sequence-continuing", background: "bg-sequence-continuing", description: "Total leads continuing in the sequence, including those waiting for their next scheduled action." },
  { key: "queued", label: "Queued", color: "text-sequence-queued", background: "bg-sequence-queued", description: "Total leads getting ready to enter the sequence; no action has completed yet." },
] as const;

export function CampaignStatusBar({ counts }: { counts: LeadStatusCounts }) {
  const total = statuses.reduce((sum, status) => sum + counts[status.key], 0);
  return <TooltipProvider delayDuration={150}>
    <div role="group" aria-label="Lead status breakdown" className="mt-3">
      <div className="flex h-1.5 w-full gap-1">
        {statuses.map(status => counts[status.key] > 0 && <Tooltip key={status.key}>
          <TooltipTrigger asChild><span aria-label={`${status.label}: ${counts[status.key]} leads`} className={`min-w-1 rounded-full ${status.background}`} style={{ flexGrow: counts[status.key], flexBasis: 0 }} /></TooltipTrigger>
          <TooltipContent className="max-w-[min(22rem,calc(100vw-2rem))] bg-ink text-ink-foreground p-3 leading-relaxed">{status.description}</TooltipContent>
        </Tooltip>)}
        {total === 0 && <span className="w-full rounded-full bg-muted" />}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
        {statuses.map(status => <Tooltip key={status.key}>
          <TooltipTrigger asChild><Button variant="ghost" size="sm" className={`h-auto min-w-0 rounded-sm p-0 text-xs font-semibold tabular-nums hover:bg-transparent ${status.color}`} aria-label={`${status.label}: ${counts[status.key]} leads`}>
            {counts[status.key].toLocaleString()}
          </Button></TooltipTrigger>
          <TooltipContent className="max-w-[min(22rem,calc(100vw-2rem))] bg-ink text-ink-foreground p-3 leading-relaxed"><span className="font-semibold">{status.label}</span><p>{status.description}</p></TooltipContent>
        </Tooltip>)}
      </div>
    </div>
  </TooltipProvider>;
}