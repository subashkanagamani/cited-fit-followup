import { lazy, Suspense, type ComponentProps, type ComponentType } from "react";
import { Loader2 } from "lucide-react";
import type { SequenceFlow as SequenceFlowType } from "@/components/crm/SequenceFlow";
import type { CampaignStatistics as CampaignStatisticsType } from "@/components/crm/CampaignStatistics";
import type { AccountStatistics as AccountStatisticsType } from "@/components/crm/AccountStatistics";
import type { CustomReports as CustomReportsType } from "@/components/crm/CustomReports";

// Heavy screens parts (the sequence canvas and charts) load only when they are shown, so the
// pages around them open faster and don't download diagram or chart code they may never use.

const Spinner = () => <div className="grid min-h-40 place-items-center"><Loader2 className="size-5 animate-spin text-primary" /></div>;

function deferred<C extends ComponentType<never>>(load: () => Promise<C>) {
  const Lazy = lazy(async () => ({ default: await load() })) as unknown as ComponentType<Record<string, unknown>>;
  return function Deferred(props: ComponentProps<C>) {
    return <Suspense fallback={<Spinner />}><Lazy {...(props as Record<string, unknown>)} /></Suspense>;
  };
}

export const SequenceFlow = deferred<typeof SequenceFlowType>(() => import("@/components/crm/SequenceFlow").then(m => m.SequenceFlow));
export const CampaignStatistics = deferred<typeof CampaignStatisticsType>(() => import("@/components/crm/CampaignStatistics").then(m => m.CampaignStatistics));
export const AccountStatistics = deferred<typeof AccountStatisticsType>(() => import("@/components/crm/AccountStatistics").then(m => m.AccountStatistics));
export const CustomReports = deferred<typeof CustomReportsType>(() => import("@/components/crm/CustomReports").then(m => m.CustomReports));
