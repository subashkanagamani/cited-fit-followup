import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, CheckCheck, ExternalLink, FileText, Image as ImageIcon, Phone, Reply, Video } from "lucide-react";
import { listWhatsappTemplates } from "@/lib/integrations.functions";
import { whatsappAccount } from "@/lib/whatsapp-broadcast.functions";
import { cn } from "@/lib/utils";

export type WaTemplate = Awaited<ReturnType<typeof listWhatsappTemplates>>[number];
export type WaButton = { type: string; text: string; url?: string | undefined; phone_number?: string | undefined };

export function useWaAccount() {
  return useQuery({ queryKey: ["wa-account"], queryFn: () => whatsappAccount(), staleTime: 60_000 });
}
export function useWaTemplates(enabled = true) {
  return useQuery({ queryKey: ["wa-templates"], queryFn: () => listWhatsappTemplates(), enabled, staleTime: 30_000 });
}

/** Number of {{n}} variables a template body uses. */
export const variableCount = (body: string) => new Set([...body.matchAll(/\{\{(\d+)\}\}/g)].map(m => m[1])).size;
export const fillVars = (body: string, values: string[]) => body.replace(/\{\{(\d+)\}\}/g, (m, n: string) => values[Number(n) - 1] || m);

export const CATEGORY_LABEL: Record<string, string> = { MARKETING: "Marketing", UTILITY: "Utility", AUTHENTICATION: "Authentication" };
export const LANGUAGES: [string, string][] = [["en", "English"], ["en_US", "English (US)"], ["en_GB", "English (UK)"], ["hi", "Hindi"], ["ta", "Tamil"], ["te", "Telugu"], ["kn", "Kannada"], ["ml", "Malayalam"], ["mr", "Marathi"], ["bn", "Bengali"], ["gu", "Gujarati"], ["ar", "Arabic"]];
export const languageName = (code: string) => LANGUAGES.find(l => l[0] === code)?.[1] ?? code;

/** WhatsApp-style phone mock-up showing a template message as the recipient will see it. */
export function PhonePreview({ business, header, body, footer, buttons = [], className }: { business: string; header?: { format?: string | undefined; text?: string | undefined } | null; body: string; footer?: string; buttons?: WaButton[]; className?: string }) {
  const media = header?.format && ["IMAGE", "VIDEO", "DOCUMENT"].includes(header.format) ? header.format : null;
  const MediaIcon = media === "VIDEO" ? Video : media === "DOCUMENT" ? FileText : ImageIcon;
  return (
    <div className={cn("w-[290px] shrink-0 rounded-[38px] border-[9px] border-[#0F172A] bg-[#0F172A] shadow-xl", className)}>
      <div className="overflow-hidden rounded-[29px] bg-[#ECE5DD]">
        <div className="flex items-center gap-2 bg-[#075E54] px-3 py-2.5 text-white">
          <ArrowLeft className="size-4" />
          <span className="grid size-7 place-items-center rounded-full bg-white/90 text-[10px] font-bold text-[#075E54]">{business.slice(0, 2).toUpperCase()}</span>
          <div className="min-w-0"><p className="truncate text-xs font-semibold">{business} <span className="inline-block size-2.5 rounded-full bg-[#25D366] align-middle" /></p><p className="text-[10px] opacity-80">Business account</p></div>
        </div>
        <div className="h-[430px] space-y-2 overflow-y-auto p-3">
          <p className="mx-auto w-fit rounded-md bg-white/80 px-2 py-0.5 text-[10px] text-muted-foreground">Today</p>
          <div className="max-w-[92%] rounded-lg rounded-tl-none bg-white p-1.5 text-[12px] leading-snug text-[#111B21] shadow-sm">
            {media && <div className="mb-1.5 grid h-28 place-items-center rounded-md bg-[#DBEAFE] text-[#2563EB]"><div className="text-center"><MediaIcon className="mx-auto size-5" /><p className="mt-1 text-[10px]">{media.toLowerCase()} header</p></div></div>}
            {header?.format === "TEXT" && header.text && <p className="px-1 pb-1 font-bold">{header.text}</p>}
            <p className="whitespace-pre-wrap break-words px-1">{body || "Your message appears here."}</p>
            {footer && <p className="px-1 pt-1 text-[10px] text-[#667781]">{footer}</p>}
            <p className="flex items-center justify-end gap-1 px-1 text-[9px] text-[#667781]">12:30 <CheckCheck className="size-3 text-[#53BDEB]" /></p>
          </div>
          {buttons.map((b, i) => <div key={i} className="flex max-w-[92%] items-center justify-center gap-1.5 rounded-lg bg-white py-2 text-[12px] font-medium text-[#0B7FD4] shadow-sm">{b.type === "URL" ? <ExternalLink className="size-3.5" /> : b.type === "PHONE_NUMBER" ? <Phone className="size-3.5" /> : <Reply className="size-3.5" />}{b.text || "Button"}</div>)}
        </div>
      </div>
    </div>
  );
}
