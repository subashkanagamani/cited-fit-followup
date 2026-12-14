import type { ReactNode } from "react";
import { chooseSender, sendersOf } from "@/lib/sender-choice";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Check } from "lucide-react";
import { getIntegrationStatus } from "@/lib/integrations.functions";
import { cn } from "@/lib/utils";

const TONE = {
  neutral: "bg-muted text-muted-foreground",
  info: "bg-[#EFF6FF] text-[#1D4ED8]",
  positive: "bg-success-soft text-success",
  warning: "bg-warning-soft text-[#B45309]",
  danger: "bg-coral-soft text-destructive",
} as const;
export type Tone = keyof typeof TONE;

/** Small status label: "Draft", "• Scheduled", "• Sent". A dot only for live states. */
export function StatusPill({ tone = "neutral", dot = tone !== "neutral", children }: { tone?: Tone; dot?: boolean; children: ReactNode }) {
  return <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold", TONE[tone])}>{dot && <span className="size-1.5 rounded-full bg-current" />}{children}</span>;
}

/** Full-screen editors (design, preview, template builder) use this bar instead of the app menu. */
export function FocusBar({ back, eyebrow, title, children }: { back: { to: string; params?: Record<string, string>; search?: Record<string, string> }; eyebrow: ReactNode; title: ReactNode; children?: ReactNode }) {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b bg-card px-4 md:px-6">
      <Link to={back.to} params={back.params as never} search={back.search as never} aria-label="Back" className="grid size-9 shrink-0 place-items-center rounded-lg border bg-card text-foreground hover:bg-muted"><ArrowLeft className="size-4" /></Link>
      <div className="min-w-0 flex-1"><p className="truncate text-xs text-muted-foreground">{eyebrow}</p><p className="truncate text-[15px] font-bold">{title}</p></div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </header>
  );
}

/** Numbered steps across the top of a wizard: done steps get a green tick, the current one is violet. */
export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="hidden items-center gap-2 lg:flex" aria-label="Steps">
      {steps.map((s, i) => (
        <li key={s} className="flex items-center gap-2">
          {i > 0 && <span className="h-px w-6 bg-border" />}
          <span className={cn("grid size-6 place-items-center rounded-full text-xs font-bold", i < current ? "bg-success text-white" : i === current ? "border-2 border-primary text-primary" : "border text-muted-foreground")}>{i < current ? <Check className="size-3.5" /> : i + 1}</span>
          <span className={cn("text-sm", i === current ? "font-semibold text-foreground" : "text-muted-foreground")}>{s}</span>
        </li>
      ))}
    </ol>
  );
}

/** A white card with the standard border and radius used across the redesign. */
export function Panel({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cn("rounded-xl border bg-card", className)}>{children}</section>;
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "warning" | "danger" | undefined }) {
  return (
    <Panel className="p-4">
      <p className="text-[13px] text-muted-foreground">{label}</p>
      <p className={cn("mt-1 text-2xl font-extrabold tracking-tight", tone === "warning" && "text-[#D97706]", tone === "danger" && "text-destructive")}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
    </Panel>
  );
}

/** Connection state of email (Resend sender) and WhatsApp, shared by every campaign screen. */
export function useIntegrations() {
  return useQuery({ queryKey: ["integrations"], queryFn: () => getIntegrationStatus(), staleTime: 60_000 });
}

/** The newsletter sender: the campaign's chosen one when given and still valid, otherwise the workspace default. */
export function useSender(wanted?: string) {
  const { data, isLoading } = useIntegrations();
  const cfg = (data?.resend?.config ?? null) as Record<string, unknown> | null;
  const all = sendersOf(cfg);
  const pick = chooseSender(cfg, wanted);
  return { isLoading, email: pick?.email, name: pick?.name ?? "", verified: !!pick?.verified, all };
}
