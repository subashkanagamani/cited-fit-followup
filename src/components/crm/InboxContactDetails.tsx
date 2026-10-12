import { Copy, Linkedin, Mail, Phone, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";

export function ConversationAvatar({ name, picture, large = false }: { name: string; picture?: string | null | undefined; large?: boolean }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase();
  return <Avatar className={large ? "size-14" : "size-10"}>{picture && <AvatarImage src={picture} alt={`${name}'s profile photo`} className="object-cover" referrerPolicy="no-referrer" />}<AvatarFallback className="bg-accent text-sm font-semibold text-primary">{initials || <UserRound className="size-4" />}</AvatarFallback></Avatar>;
}

export function InboxContactDetails({ name, picture, contact, company, children }: { name: string; picture?: string | null | undefined; contact?: Record<string, unknown> | undefined; company?: string | undefined; children: React.ReactNode }) {
  const email = String(contact?.["email"] || "");
  const phone = String(contact?.["phone"] || contact?.["mobile"] || "");
  const profile = String(contact?.["linkedin_url"] || "");
  const safeProfile = /^https:\/\/(www\.)?linkedin\.com\//i.test(profile) ? profile : "";
  const copy = async (value: string) => { try { await navigator.clipboard.writeText(value); toast.success("Copied to clipboard"); } catch { toast.error("Could not copy to clipboard"); } };
  return <div className="min-w-0 space-y-6">
    <div className="flex min-w-0 items-center gap-3"><ConversationAvatar name={name} picture={picture || String(contact?.["profile_picture"] || "")} large /><div className="min-w-0 flex-1"><h3 className="break-words text-sm font-semibold leading-6">{name}</h3><p className="mt-0.5 break-words text-xs text-muted-foreground">{String(contact?.["job_title"] || contact?.["headline"] || "LinkedIn contact")}</p></div>{safeProfile && <Button asChild variant="ghost" size="icon" className="size-8 shrink-0 text-primary" title="Open LinkedIn profile"><a href={safeProfile} target="_blank" rel="noopener noreferrer" aria-label="Open LinkedIn profile"><Linkedin className="size-4" /></a></Button>}</div>
    <div className="space-y-5 border-t pt-5">
      <div><p className="mb-2 text-xs text-muted-foreground">Email address</p><div className="flex min-w-0 items-center gap-2"><Mail className="size-4 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1 truncate text-sm" title={email}>{email || "Not available"}</span>{email && <Button variant="ghost" size="icon" className="size-7 shrink-0" aria-label="Copy email address" title="Copy email address" onClick={() => copy(email)}><Copy className="size-3.5" /></Button>}</div></div>
      {[{ label: "Company", value: company }, { label: "Position", value: contact?.["job_title"] }, { label: "City", value: contact?.["city"] }, { label: "Country", value: contact?.["country"] }].map(field => <div key={field.label}><p className="mb-1 text-xs text-muted-foreground">{field.label}</p><p className="break-words text-sm">{String(field.value || "Not available")}</p></div>)}
      <div><p className="mb-1 text-xs text-muted-foreground">Phone number</p><div className="flex min-w-0 items-center gap-2"><Phone className="size-3.5 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1 break-words text-sm">{phone || "Not available"}</span>{phone && <Button variant="ghost" size="icon" className="size-7" aria-label="Copy phone number" title="Copy phone number" onClick={() => copy(phone)}><Copy className="size-3.5" /></Button>}</div></div>
    </div>
    <details className="group border-t pt-4"><summary className="cursor-pointer text-xs font-semibold text-muted-foreground">Conversation settings</summary><div className="mt-4 space-y-4">{children}</div></details>
  </div>;
}