import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { format } from "date-fns";
const safeDate = (value: unknown) => { const d = value ? new Date(value as string) : null; return d && !Number.isNaN(d.getTime()) ? format(d, "MMM d, yyyy") : ""; };
import { ArrowDown, ArrowUp, Copy, Download, BarChart3, ShieldCheck, GitBranch, Clock, Eye, MessageSquare, Pencil, Plus, Search, Trash2, UserMinus, UserPlus, Users, X, Flag, ZoomIn, ZoomOut, Maximize2, Hand } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/hooks/useAuth";
import { listUnipileAccounts, runLinkedinNow } from "@/lib/integrations.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { launchLinkedinCampaign } from "@/lib/linkedin.functions";
import { download, toCsv } from "@/lib/csv";
import { enrollOutreachContacts, outreachAccounts } from "@/lib/outreach.functions";

/** Most prospects one launch or "Add leads" enrolls; they're sent to the server 100 at a time to stay within request limits. */
export const MAX_LAUNCH = 1000;
const ENROLL_BATCH = 100;
async function enrollInBatches(enroll: (a: { data: { campaignId: string; contactIds: string[]; senderId: string | null; reenroll: false } }) => Promise<{ added: number }>, campaignId: string, ids: readonly string[], senderId: string | null, onProgress?: (done: number) => void) {
  let added = 0;
  for (let i = 0; i < ids.length; i += ENROLL_BATCH) {
    added += (await enroll({ data: { campaignId, contactIds: ids.slice(i, i + ENROLL_BATCH), senderId, reenroll: false } })).added;
    onProgress?.(Math.min(ids.length, i + ENROLL_BATCH));
  }
  return added;
}
import { listMailboxes } from "@/lib/mailboxes.functions";
import { rotateLeads, sendingOf, STEP_TESTS } from "@/lib/sequence-extras";
import { Badge } from "@/components/ui/badge";
import { useWorkspace } from '@/lib/workspace';

import { SequenceFlow } from "@/components/lazy";
import { ReplyStopRules, type CampaignChannels } from "@/components/crm/ReplyStopRules";
import { useIntegrations, useSender } from "@/components/campaigns/CampaignUi";
import { usePagination } from "@/hooks/usePagination";
import { ListPagination } from "./ListPagination";
import { PageHeader, FilterChip } from "./PageHeader";
import { all, useOutreachBoard } from "@/lib/outreach-board";
import { rate } from "@/lib/outreach-metrics";
import { ago, shortWhen } from "@/lib/dates";
import { useRows } from "@/lib/crm-data";
import { CampaignWrite, ChecksList, type AiBrief } from "./CampaignWrite";
import { ChooseCampaignType, MANUAL_TYPES, presetOf, type CampaignType, type SequencePreset } from "@/components/campaigns/ChooseCampaignType";
import { AiDrafts } from "@/components/campaigns/AiDrafts";
import { isAiCampaign, useAiDrafts } from "@/lib/ai-campaigns";
import { ChannelTools } from "@/components/campaigns/ChannelTools";
import { ChannelCampaignWizard } from "./ChannelCampaignWizard";
import { builderChecks, STEP_INFO, stepInfo, isWritten, stepDays } from "@/lib/campaign-steps";
import { Layers, Linkedin, Mail, MessageCircle, MoreHorizontal, Pause, Play, Sparkles } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { reachableSequenceSteps, type SequenceAction, type SequenceStep } from "@/lib/sequence-graph";
type Action = SequenceAction;
export type Step = SequenceStep;

const ACTIONS: Record<Action, { label: string; icon: typeof Eye; hasMsg: boolean }> = {
  send_email:{label:"Email",icon:MessageSquare,hasMsg:true},
  send_whatsapp:{label:"WhatsApp template",icon:MessageSquare,hasMsg:true},
  view_profile: { label: "View profile", icon: Eye, hasMsg: false },
  send_invitation: { label: "Send invite with note", icon: UserPlus, hasMsg: true },
  send_invitation_plain: { label: "Send invite (no note)", icon: UserPlus, hasMsg: false },
  send_message: { label: "Message", icon: MessageSquare, hasMsg: true },
  withdraw_invitation: { label: "Withdraw invite", icon: UserMinus, hasMsg: false },
};

const HI = "Hi {{first_name}}, ";
/** Which channels a sequence uses (a condition on email data counts as email). */
function sequenceChannels(steps: Step[]) {
  const acts = steps.filter(s => !s.conditionOnly).map(s => s.a);
  return { linkedin: acts.some(a => !["send_email", "send_whatsapp"].includes(a)), email: acts.includes("send_email"), whatsapp: acts.includes("send_whatsapp") };
}
/** Playbooks shown for the kind picked in "What do you want to send?". */
function fitsPreset(steps: Step[], preset?: SequencePreset) {
  if (!preset) return true;
  const c = sequenceChannels(steps), n = [c.linkedin, c.email, c.whatsapp].filter(Boolean).length;
  return preset === "linkedin" ? c.linkedin && n === 1 : preset === "email" ? c.email && n === 1 : n > 1;
}
// Multichannel playbooks with conditions (yes/no are 1-based step targets; steps.length + 1 ends the path).
const T = "no_reply" as const;
const PLAYBOOKS: { name: string; tag: string; steps: Step[] }[] = [
  { name: "3-step cold email", tag: "Email sequence", steps: [
    { a: "send_email", d: 0, m: "Quick question, {{first_name}}\n{{RANDOM | Hi | Hello}} {{first_name}},\n\nI help teams like {{company}} with …. Worth a short chat?", condition: "always", yes: 2 },
    { a: "send_email", d: 3, m: "Re: Quick question\nHi {{first_name}}, just bumping this to the top of your inbox.", condition: "always", yes: 3 },
    { a: "send_email", d: 4, m: "Re: Quick question\nHi {{first_name}}, I'll close the loop here. Reply any time if it becomes a priority.", condition: "always", yes: 4 },
  ] },
  { name: "Bump the openers", tag: "Email sequence", steps: [
    { a: "send_email", d: 0, m: "Idea for {{company}}\nHi {{first_name}},\n\n…", condition: "always", yes: 2 },
    { a: "view_profile", d: 2, m: "", conditionOnly: true, condition: "no_reply", test: "opened", noDelay: 3, yes: 3, no: 4 },
    { a: "send_email", d: 0, m: "Re: Idea for {{company}}\nHi {{first_name}}, noticed this caught your eye. Worth 15 minutes this week?", condition: "always", yes: 5 },
    { a: "send_email", d: 0, m: "Different angle, {{first_name}}\nHi {{first_name}}, trying a different subject in case my first note got buried. …", condition: "always", yes: 5 },
  ] },
  { name: "Email first, then LinkedIn", tag: "Multichannel", steps: [
    { a: "send_email", d: 0, m: "Quick question, {{first_name}}\nHi {{first_name}},\n\nI help teams like {{company}} with …. Worth a short chat?", condition: "always", yes: 2 },
    { a: "view_profile", d: 2, m: "", condition: "always", yes: 3 },
    { a: "send_invitation", d: 1, m: HI + "I sent you a note by email too. Would be glad to connect.", condition: "always", yes: 4 },
    { a: "send_message", d: 2, m: HI + "thanks for connecting! Did you get a chance to see my email?", condition: "always", yes: 5 },
    { a: "send_email", d: 3, m: "Re: Quick question\nHi {{first_name}}, just bumping this up. Should I close the loop?", condition: "always", yes: 6 },
  ] },
  { name: "Follow up by opens", tag: "Email + conditions", steps: [
    { a: "send_email", d: 0, m: "Idea for {{company}}\nHi {{first_name}},\n\n…", condition: "always", yes: 2 },
    { a: "view_profile", d: 1, m: "", conditionOnly: true, condition: T, test: "opened", noDelay: 3, yes: 3, no: 4 },
    { a: "send_invitation", d: 0, m: HI + "saw you had a look at my email. Happy to connect here too.", condition: "always", yes: 6 },
    { a: "send_email", d: 0, m: "Re: Idea for {{company}}\nHi {{first_name}}, did this land in the right inbox?", condition: "always", yes: 5 },
    { a: "send_email", d: 4, m: "Re: Idea for {{company}}\nHi {{first_name}}, I'll stop here. Reply any time if it becomes a priority.", condition: "always", yes: 6 },
  ] },
  { name: "LinkedIn if available, else email", tag: "Multichannel", steps: [
    { a: "view_profile", d: 0, m: "", conditionOnly: true, condition: T, test: "has_linkedin", yes: 2, no: 5 },
    { a: "view_profile", d: 0, m: "", do: "like_post", condition: "always", yes: 3 },
    { a: "send_invitation", d: 1, m: HI + "enjoyed your recent post. Would love to connect.", condition: "always", yes: 4 },
    { a: "send_message", d: 2, m: HI + "thanks for connecting! Quick question about …", condition: "always", yes: 6 },
    { a: "send_email", d: 0, m: "Quick question, {{first_name}}\nHi {{first_name}},\n\n…", condition: "always", yes: 6 },
  ] },
  { name: "Connect, or InMail if not accepted", tag: "LinkedIn engagement", steps: [
    { a: "view_profile", d: 0, m: "", do: "like_post", condition: "always", yes: 2 },
    { a: "send_invitation", d: 1, m: HI + "would be great to connect.", condition: "always", yes: 3 },
    { a: "view_profile", d: 0, m: "", conditionOnly: true, condition: "connected", noDelay: 5, yes: 4, no: 5 },
    { a: "send_message", d: 1, m: HI + "thanks for connecting! …", condition: "always", yes: 6 },
    { a: "view_profile", d: 0, m: HI + "I tried to connect but thought a direct note works better. …", do: "inmail", condition: "always", yes: 6 },
  ] },
  { name: "Email, then WhatsApp nudge", tag: "Email + WhatsApp", steps: [
    { a: "send_email", d: 0, m: "Quick question, {{first_name}}\nHi {{first_name}},\n\n…", condition: "always", yes: 2 },
    { a: "send_email", d: 3, m: "Re: Quick question\nHi {{first_name}}, following up on my note.", condition: "always", yes: 3 },
    { a: "view_profile", d: 2, m: "", conditionOnly: true, condition: T, test: "has_phone", yes: 4, no: 5 },
    { a: "send_whatsapp", d: 0, m: "", condition: "always", yes: 5 },
  ] },
];
const TEMPLATES: { name: string; tag: string; steps: Step[] }[] = [
  { name: "Lite prospecting", tag: "Build connections", steps: [
    { a: "send_invitation_plain", d: 0, m: "" },
    { a: "send_message", d: 1, m: HI + "thanks for connecting! Would love to learn more about what you're working on." },
  ] },
  { name: "Balanced outreach", tag: "Generate leads", steps: [
    { a: "view_profile", d: 0, m: "" },
    { a: "send_invitation_plain", d: 1, m: "" },
    { a: "send_message", d: 1, m: HI + "thanks for connecting. Quick question — how are you handling outreach today?" },
    { a: "send_message", d: 3, m: HI + "just following up on my last note. Open to a short chat this week?" },
  ] },
  { name: "Intensive targeting", tag: "Generate leads", steps: [
    { a: "view_profile", d: 0, m: "" },
    { a: "send_invitation", d: 1, m: HI + "came across your profile and would love to connect." },
    { a: "send_message", d: 0, m: HI + "thanks for accepting! What's your biggest priority this quarter?" },
    { a: "send_message", d: 2, m: HI + "sharing a quick idea that might help — worth 15 minutes?" },
    { a: "send_message", d: 2, m: HI + "last nudge from me — happy to send details if useful." },
  ] },
  { name: "Clean-up pending invites", tag: "Build connections", steps: [
    { a: "view_profile", d: 0, m: "" },
    { a: "send_invitation_plain", d: 0, m: "" },
    { a: "withdraw_invitation", d: 20, m: "" },
  ] },
  { name: "Engage my network", tag: "Engage with network", steps: [
    { a: "send_message", d: 0, m: HI + "hope you're well! Thought of you — are you still focused on the same area?" },
    { a: "send_message", d: 4, m: HI + "following up in case this got buried." },
  ] },
];

export function parseSteps(raw: string[] | null, gap = 2): Step[] {
  return (raw ?? []).flatMap<Step>((s, i) => {
    try { const j = JSON.parse(s); if (j && ACTIONS[j.a as Action]) return [{ a: j.a, d: Number(j.d) || 0, m: j.m ?? "", personalized:j.personalized, nextDelay:j.nextDelay, yesDelay:j.yesDelay, noDelay:j.noDelay, condition: j.condition ?? "always", yes:j.yes, no:j.no, b:j.b, position:j.position, conditionOnly:j.conditionOnly, ...(j.test ? { test: j.test } : {}), ...(j.do ? { do: j.do } : {}), ...(j.newThread ? { newThread: true } : {}) }]; } catch { /* legacy */ }
    return ACTIONS[s as Action] ? [{ a: s as Action, d: i === 0 ? 0 : gap, m: "", condition: "always" }] : [];
  });
}

const pct = (n: number, d: number) => (d ? `${((n / d) * 100).toFixed(1).replace(/\.0$/, "")}%` : "0%");

function useCampaignData() {
  const campaigns = useQuery({ queryKey: ["li-campaigns"], queryFn: async () => (await supabase.from("linkedin_campaigns").select("*").order("created_at", { ascending: false })).data ?? [] });
  const enrollments = useQuery({ queryKey: ["li-enrollments"], queryFn: () => all<any>((a, b) => supabase.from("linkedin_enrollments").select("*").order("id").range(a, b)) });
  const tasks = useQuery({ queryKey: ["linkedin_tasks", "campaign-stats"], queryFn: () => all<any>((a, b) => supabase.from("linkedin_tasks").select("*").order("id").range(a, b)) });
  const lists = useQuery({ queryKey: ["contact_lists"], queryFn: async () => (await supabase.from("contact_lists").select("*").order("created_at", { ascending: false })).data ?? [] });
  return { campaigns: campaigns.data ?? [], enrollments: enrollments.data ?? [], tasks: tasks.data ?? [], lists: lists.data ?? [] };
}

type CampaignRow = { ai?: boolean; key: string; channels: ('linkedin' | 'email' | 'whatsapp')[]; channel: 'linkedin' | 'email' | 'whatsapp' | 'multi'; name: string; sub: string; status: string; li?: any; other?: { to: string; params: Record<string, string>; recipients: number; engaged: number; engagedLabel: string; responded: number; respondedLabel: string; at: string | null; scheduled: string | null } };
const CHANNEL_ICON = { linkedin: Linkedin, email: Mail, whatsapp: MessageCircle, multi: Layers } as const;
export type Chip = 'all' | 'linkedin' | 'email' | 'whatsapp' | 'drafts' | 'approval';

/** Every campaign on every channel in one table; chips filter it, nothing opens a different page. */
export type CampaignKind = 'manual' | 'ai';
export function LinkedinCampaigns({ chip, setChip, kind = 'manual', setKind, startNew = false, clearNew }: { chip: Chip; setChip: (c: Chip) => void; kind?: CampaignKind; setKind?: (k: CampaignKind) => void; startNew?: boolean; clearNew?: () => void }) {
  const qc = useQueryClient();
  const { campaigns, enrollments, lists } = useCampaignData();
  const { data: board } = useOutreachBoard();
  const { data: accounts = [] } = useQuery({ queryKey: ["unipile-accounts"], queryFn: () => listUnipileAccounts() });
  const { data: sequences = [] } = useQuery({ queryKey: ["email-sequences"], queryFn: async () => (await supabase.from("email_sequences").select("*").order("created_at", { ascending: false })).data ?? [] });
  const { data: newsletters = [] } = useRows("email_campaigns");
  const { data: whatsapp = [] } = useRows("whatsapp_campaigns");
  const [q, setQ] = useState("");
  const [newChannel,setNewChannel] = useState<"email"|"whatsapp"|null>(null);
  const [choosing, setChoosing] = useState(startNew);
  // Opened from elsewhere (Home's "New campaign"): offer every kind, AI included. From a tab: that tab's kinds only.
  const [chooseAll, setChooseAll] = useState(startNew);
  useEffect(() => { if (startNew) { setChooseAll(true); setChoosing(true); clearNew?.(); } }, [startNew]);
  const { data: aiDrafts = [] } = useAiDrafts();
  const navigate = useNavigate();
  const [editing, setEditing] = useState<any | null | undefined>(undefined);
  const [preset, setPreset] = useState<SequencePreset>("multichannel");
  const [deleting, setDeleting] = useState<any | null>(null);

  const refresh = () => qc.invalidateQueries();
  const toggle = async (c: any, on: boolean) => {
    if (c.status === "draft") return void setEditing(c);
    const { error } = await supabase.from("linkedin_campaigns").update({ status: on ? "sent" : "paused" }).eq("id", c.id);
    if (error) return void toast.error(error.message);
    const { error: taskError } = await supabase.from("linkedin_tasks").update({ status: on ? "pending" : "paused" }).eq("campaign_id", c.id).eq("status", on ? "paused" : "pending");
    if (taskError) toast.error(taskError.message); else toast.success(on ? "Campaign resumed" : "Campaign paused");
    refresh();
  };
  const duplicate = async (c: any) => {
    const { data, error } = await supabase.from("linkedin_campaigns").insert({ name: `${c.name} (copy)`, list_id: c.list_id, steps: c.steps, message: c.message, automated: c.automated, timezone: c.timezone, work_days: c.work_days, start_hour: c.start_hour, end_hour: c.end_hour, stop_on_reply: c.stop_on_reply, skip_duplicates: c.skip_duplicates, lead_filters: c.lead_filters, status: "draft" }).select().single();
    if (error) toast.error(error.message); else { setEditing(data); refresh(); }
  };
  const remove = async (c: any) => {
    await supabase.from("linkedin_tasks").delete().eq("campaign_id", c.id);
    const { error } = await supabase.from("linkedin_campaigns").delete().eq("id", c.id);
    if (error) toast.error(error.message); else toast.success("Campaign deleted");
    setDeleting(null); refresh();
  };

  const accountName = (id: string | null) => accounts.find(a => a.id === id)?.name || "LinkedIn";
  const started = (c: any) => `started ${c.status === "draft" ? "—" : shortWhen(c.scheduled_start ?? c.created_at)}`;
  const rows: CampaignRow[] = [
    ...campaigns.map((c): CampaignRow => { const ch = sequenceChannels(parseSteps(c.steps)); const list = ([...(ch.linkedin ? ["linkedin"] : []), ...(ch.email ? ["email"] : []), ...(ch.whatsapp ? ["whatsapp"] : [])] as CampaignRow["channels"]); const channels = list.length ? list : ["linkedin" as const]; const kind = channels.length > 1 ? "Multichannel sequence" : channels[0] === "email" ? "Email sequence" : channels[0] === "whatsapp" ? "WhatsApp sequence" : "LinkedIn campaign"; return { ai: isAiCampaign(c), key: `li:${c.id}`, channels, channel: channels.length > 1 ? "multi" : channels[0]!, name: c.name, sub: `${kind} · ${ch.linkedin ? `${accountName(c.sender_account_id)} · ` : ""}${started(c)}`, status: c.status === "sent" ? "active" : c.status, li: c }; }),
    ...sequences.map((s: any): CampaignRow => ({ ai: isAiCampaign(s), key: `seq:${s.id}`, channels: ["email"], channel: "email", name: s.name, sub: `${isAiCampaign(s) ? 'AI email sequence' : 'Mailbox sequence (older)'} · ${started(s)}`, status: s.status })),
    ...newsletters.map((n): CampaignRow => ({ key: `news:${n.id}`, channels: ["email"], channel: "email", name: n.name || "Untitled email campaign", sub: `Email newsletter · ${n.subject ? `“${n.subject}”` : "no subject yet"}`, status: n.status, other: { to: ["sent", "sending"].includes(n.status) ? "/email/$campaignId/report" : "/email/$campaignId", params: { campaignId: n.id }, recipients: n.recipients ?? 0, engaged: n.opens ?? 0, engagedLabel: "opened", responded: n.clicks ?? 0, respondedLabel: "clicked", at: n.sent_at ?? n.updated_at, scheduled: n.status === "scheduled" ? n.scheduled_at : null } })),
    ...whatsapp.map((w): CampaignRow => ({ key: `wa:${w.id}`, channels: ["whatsapp"], channel: "whatsapp", name: w.name, sub: `WhatsApp broadcast · ${w.template_name || "no template yet"}`, status: w.status, other: { to: ["draft", "scheduled"].includes(w.status) ? "/whatsapp/broadcast/$broadcastId" : "/whatsapp/broadcast/$broadcastId/report", params: { broadcastId: w.id }, recipients: w.recipients ?? 0, engaged: w.delivered ?? 0, engagedLabel: "delivered", responded: w.replies ?? 0, respondedLabel: "replied", at: w.sent_at ?? w.updated_at, scheduled: w.status === "scheduled" ? w.scheduled_at : null } })),
  ];
  const begin = (t: CampaignType) => { setChoosing(false); setChooseAll(false); if (t === "ai") return void navigate({ to: "/ai-outreach" }); const p = presetOf(t); if (p) { setPreset(p); setEditing(null); } else if (t === "email") navigate({ to: "/email/$campaignId", params: { campaignId: "new" } }); else navigate({ to: "/whatsapp/broadcast/$broadcastId", params: { broadcastId: "new" } }); };
  // In the Email or WhatsApp view, "New" starts that kind straight away; elsewhere it asks what to send.
  // Same chooser everywhere; a channel filter narrows it to that channel's kinds (e.g. Email: sequence or newsletter).
  const chooserOnly: CampaignType[] | undefined = chooseAll ? undefined : chip === "linkedin" ? ["linkedin", "multichannel"] : chip === "email" ? ["email_sequence", "email"] : chip === "whatsapp" ? ["whatsapp", "multichannel"] : MANUAL_TYPES;
  const startCampaign = () => kind === "ai" ? navigate({ to: "/ai-outreach" }) : setChoosing(true);
  const ofKind = rows.filter(r => kind === "ai" ? !!r.ai : !r.ai);
  const needsApproval = (r: CampaignRow) => !!r.li?.requires_approval && r.li.approval_status !== "approved";
  const match: Record<Chip, (r: CampaignRow) => boolean> = { all: () => true, linkedin: r => r.channels.includes("linkedin"), email: r => r.channels.includes("email"), whatsapp: r => r.channels.includes("whatsapp"), drafts: r => r.status === "draft", approval: needsApproval };
  const shown = ofKind.filter(r => match[chip](r) && r.name.toLowerCase().includes(q.toLowerCase()));
  const pagination = usePagination(shown, JSON.stringify([q, chip]));
  const active = rows.filter(r => r.status === "active").length;
  const replies = [...(board?.byCampaign.values() ?? [])].reduce((n, s) => n + s.replied, 0);
  const chips: [Chip, string][] = kind === "ai" ? [["all", "All"], ["linkedin", "LinkedIn"], ["email", "Email"], ["drafts", "Drafts"]] : [["all", "All"], ["linkedin", "LinkedIn"], ["email", "Email"], ["whatsapp", "WhatsApp"], ["drafts", "Drafts"], ["approval", "Needs approval"]];
  const badge = (status: string) => status === "active" ? <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-1 text-[13px] font-semibold text-success"><span className="size-1.5 rounded-full bg-success" />Active</span> : <span className="inline-flex rounded-full bg-muted px-2.5 py-1 text-[13px] font-semibold capitalize text-foreground">{status}</span>;

  return (
    <div className="space-y-5">
      <PageHeader title="Campaigns" subtitle={`${active} active · ${enrollments.length} prospects enrolled · ${replies} ${replies === 1 ? "reply" : "replies"}`} tabs={
        <nav aria-label="Campaign kind" className="page-tabs">
          {([["manual", "Manual campaigns", rows.filter(r => !r.ai).length], ["ai", "AI campaigns", rows.filter(r => r.ai).length + aiDrafts.length]] as const).map(([k, label, n]) => (
            <Link key={k} to="/campaigns" search={k === "ai" ? { kind: "ai" } : {}} aria-current={kind === k ? "page" : undefined} onClick={e => { if (setKind) { e.preventDefault(); setKind(k); } }}>{label}<span className="page-tab-count">{n}</span></Link>
          ))}
        </nav>}>
        <Button className="h-10" onClick={startCampaign}>{kind === "ai" ? <><Sparkles />New AI campaign</> : <><Plus />New campaign</>}</Button>
      </PageHeader>
      {kind === "ai" && <p className="text-sm text-muted-foreground">AI researches each lead and writes their messages. You approve them before anything sends; launched AI campaigns send like any other.</p>}
      <div className="flex flex-wrap items-center gap-2">
        {chips.map(([value, label]) => <FilterChip key={value} active={chip === value} onClick={() => setChip(value)} count={ofKind.filter(match[value]).length}>{label}</FilterChip>)}
        <div className="relative ml-auto w-full sm:w-72"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search campaigns" aria-label="Search campaigns" className="h-10 bg-card pl-9" /></div>
      </div>
      {kind === "manual" && (chip === "email" || chip === "whatsapp") && <ChannelTools channel={chip} />}
      {kind === "ai" && <AiDrafts />}
      {chip === "approval" && shown.length > 0 && <p className="rounded-lg bg-warning-soft px-4 py-3 text-sm">These campaigns send nothing until their messages are approved. <Link to="/campaign-review" className="font-semibold text-primary hover:underline">Review messages</Link></p>}

      <div className="surface overflow-x-auto">
        <table className="w-full min-w-[820px] text-left">
          <thead><tr><th className="px-5">Campaign</th><th className="px-3">Status</th><th className="px-3">Progress</th><th className="px-3 text-right" title="LinkedIn: accepted · Email: opened · WhatsApp: delivered">Engaged</th><th className="px-3 text-right" title="LinkedIn and WhatsApp: replied · Email: clicked">Responded</th><th className="px-3">Last activity</th><th className="w-12" /></tr></thead>
          <tbody>
            {pagination.pageRows.map(r => {
              const Icon = CHANNEL_ICON[r.channel];
              const s = r.li ? board?.byCampaign.get(r.li.id) : undefined;
              const open = r.li ? <Link to="/campaign-details/$campaignId" params={{ campaignId: r.li.id }} className="font-semibold hover:underline">{r.name}</Link> : r.other ? <Link to={r.other.to as never} params={r.other.params as never} className="font-semibold hover:underline">{r.name}</Link> : <Link to="/sequences" className="font-semibold hover:underline">{r.name}</Link>;
              const o = r.other;
              return (
                <tr key={r.key} className="border-t">
                  <td className="px-5"><div className="flex min-w-0 items-center gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-primary"><Icon className="size-4" aria-label={r.channel} /></span><div className="min-w-0"><p className="truncate text-[15px]">{open}</p><p className="truncate text-[13px] text-muted-foreground">{r.sub}</p></div></div></td>
                  <td className="px-3">{badge(needsApproval(r) ? "needs approval" : r.status)}</td>
                  <td className="px-3">{s && s.contacted ? <div className="w-56 max-w-full"><div className="h-1.5 rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(2, (100 * s.contacted) / Math.max(1, s.enrolled))}%` }} /></div><p className="mt-1.5 text-[13px] text-muted-foreground">{s.contacted} of {s.enrolled} contacted</p></div> : o ? (o.recipients && !["draft", "scheduled"].includes(r.status) ? <span className="text-[13px] text-muted-foreground">Sent to {o.recipients.toLocaleString("en-IN")}</span> : <span className="text-sm text-muted-foreground">{o.scheduled ? `Scheduled ${shortWhen(o.scheduled)}` : "Not sent yet"}</span>) : <span className="text-sm text-muted-foreground">{r.li ? (s?.enrolled ? `${s.enrolled} prospects · not started` : "Not started") : "Not started"}</span>}</td>
                  {o ? [[o.engaged, o.engagedLabel], [o.responded, o.respondedLabel]].map(([n, label], i) => <td key={i} className="px-3 text-right tabular-nums">{o.recipients && !["draft", "scheduled"].includes(r.status) ? <><p className="text-[15px] font-semibold">{rate(Number(n), o.recipients)}</p><p className="text-[13px] text-muted-foreground">{n} {label}</p></> : <span className="text-muted-foreground">—</span>}</td>) : [s?.accepted, s?.replied].map((n, i) => <td key={i} className="px-3 text-right tabular-nums">{s && s.contacted ? <><p className="text-[15px] font-semibold">{rate(n ?? 0, s.contacted)}</p><p className="text-[13px] text-muted-foreground">{n ?? 0} of {s.contacted} {i === 0 ? "accepted" : "replied"}</p></> : <span className="text-muted-foreground">—</span>}</td>)}
                  <td className="px-3 text-sm">{r.status === "draft" && r.li ? <button type="button" className="font-semibold text-primary hover:underline" onClick={() => setEditing(r.li)}>Edit draft →</button> : r.status === "draft" && o ? <Link to={o.to as never} params={o.params as never} className="font-semibold text-primary hover:underline">Edit draft →</Link> : s?.lastAt ? ago(s.lastAt) : o?.at ? ago(o.at) : <span className="text-muted-foreground">—</span>}</td>
                  <td className="pr-3 text-right">{o && <Button size="icon" variant="ghost" asChild aria-label={`Open ${r.name}`}><Link to={o.to as never} params={o.params as never}><BarChart3 /></Link></Button>}{r.li && <DropdownMenu><DropdownMenuTrigger asChild><Button size="icon" variant="ghost" aria-label={`Actions for ${r.name}`}><MoreHorizontal /></Button></DropdownMenuTrigger><DropdownMenuContent align="end">
                    <DropdownMenuItem asChild><Link to="/campaign-details/$campaignId" params={{ campaignId: r.li.id }}><BarChart3 />Open</Link></DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setEditing(r.li)}><Pencil />Edit</DropdownMenuItem>
                    {r.li.status !== "draft" && <DropdownMenuItem onSelect={() => toggle(r.li, r.li.status !== "sent")}>{r.li.status === "sent" ? <><Pause />Pause</> : <><Play />Resume</>}</DropdownMenuItem>}
                    <DropdownMenuItem onSelect={() => duplicate(r.li)}><Copy />Duplicate</DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setDeleting(r.li)}><Trash2 />Delete</DropdownMenuItem>
                  </DropdownMenuContent></DropdownMenu>}</td>
                </tr>
              );
            })}
            {!shown.length && kind === "ai" && <tr><td colSpan={7} className="py-16 text-center"><Sparkles className="mx-auto mb-3 size-8 text-muted-foreground/50" /><p className="font-semibold">{q ? "No AI campaigns match" : aiDrafts.length ? "No AI campaigns launched yet" : "No AI campaigns yet"}</p><p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{q ? "Try another word or clear the search." : aiDrafts.length ? "Open a campaign being drafted, approve its messages and launch it. It then shows up here." : "Upload leads and answer a few questions about your offer. AI researches each lead and writes their messages for you to approve."}</p>{!q && <Button className="mt-4" onClick={startCampaign}><Sparkles />New AI campaign</Button>}</td></tr>}
            {!shown.length && kind === "manual" && <tr><td colSpan={7} className="py-16 text-center"><GitBranch className="mx-auto mb-3 size-8 text-muted-foreground/50" /><p className="font-semibold">{q ? "No campaigns match" : chip === "email" ? "No email campaigns yet" : chip === "whatsapp" ? "No WhatsApp broadcasts yet" : chip === "linkedin" ? "No LinkedIn campaigns yet" : chip === "drafts" ? "No drafts" : chip === "approval" ? "Nothing waiting for approval" : "No campaigns yet"}</p><p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{q ? "Try another word or clear the search." : chip === "email" ? "Send one designed email — a newsletter, offer or announcement — to a whole list." : chip === "whatsapp" ? "Send an approved WhatsApp template to everyone in a list who opted in." : chip === "drafts" || chip === "approval" ? "Campaigns show up here when they need you." : "A campaign contacts a list of prospects step by step and stops when they reply. Its progress shows up here."}</p>{!q && !["drafts", "approval"].includes(chip) && <Button className="mt-4" onClick={startCampaign}><Plus />New campaign</Button>}</td></tr>}
          </tbody>
        </table>
      </div>
      <ListPagination {...pagination} />
      <p className="rounded-xl bg-accent px-5 py-4 text-sm text-secondary-foreground"><span className="mr-2 font-bold text-primary">Tip</span>LinkedIn rates are counted against prospects contacted, the same as on Home and Reports; email and WhatsApp rates against the people each campaign was sent to.</p>
      <ChooseCampaignType open={choosing} onClose={() => setChoosing(false)} onChoose={begin} only={chooserOnly} />
      {newChannel && <ChannelCampaignWizard channel={newChannel} onClose={() => setNewChannel(null)} />}
      {editing !== undefined && <CampaignWizard campaign={editing} preset={editing ? undefined : preset} lists={lists} enrollments={enrollments} onClose={() => { setEditing(undefined); refresh(); }} />}
      <AlertDialog open={!!deleting} onOpenChange={o => !o && setDeleting(null)}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete “{deleting?.name}”?</AlertDialogTitle><AlertDialogDescription>Its remaining steps are cancelled and its results are removed. This can’t be undone.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => deleting && remove(deleting)}>Delete campaign</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    </div>
  );
}

export function CampaignWizard({ campaign, lists, enrollments, onClose, preset }: { campaign: any | null; lists: any[]; enrollments: any[]; onClose: () => void; preset?: SequencePreset | undefined }) {
  const { user } = useSession();
  const { data: workspace } = useWorkspace();
  const listU = useServerFn(outreachAccounts);
  const launchCampaign = useServerFn(enrollOutreachContacts);
  const { data: uAccounts = [] } = useQuery({ queryKey: ["outreach-accounts"], queryFn: () => listU() });
  const listBoxes = useServerFn(listMailboxes);
  const { data: allBoxes = [] } = useQuery({ queryKey: ["mailboxes"], queryFn: () => listBoxes() });
  const myBoxes = (allBoxes as { id: string; user_id: string; email: string; name: string | null; provider: string; status: string; paused: boolean; daily_limit: number }[]).filter(m => m.user_id === (campaign?.owner_id ?? user?.id));
  const savedSending = sendingOf(campaign?.ai_brief);
  const [emailFrom, setEmailFrom] = useState<"mailboxes" | "domain">(savedSending.mailboxes?.length || !campaign ? "mailboxes" : "domain");
  const [mailboxIds, setMailboxIds] = useState<string[]>(savedSending.mailboxes ?? []);
  const [trackOpens, setTrackOpens] = useState(savedSending.track_opens ?? false);
  const [trackClicks, setTrackClicks] = useState(savedSending.track_clicks ?? false);
  const [liAccounts, setLiAccounts] = useState<string[]>(savedSending.linkedin_accounts?.length ? savedSending.linkedin_accounts : campaign?.sender_account_id ? [campaign.sender_account_id] : []);
  const launched = campaign && campaign.status !== "draft";
  const [tab, setTab] = useState(0);
  const [listId, setListId] = useState<string>(campaign?.list_id ?? "");
  const [skipDupes, setSkipDupes] = useState(campaign?.skip_duplicates ?? true);
  const [filters, setFilters] = useState<Record<string, boolean>>({ team_duplicates: true, ...(campaign?.lead_filters ?? {}) });
  const [senderId, setSenderId] = useState(campaign?.sender_account_id ?? "");
  const [timezone, setTimezone] = useState(campaign?.timezone ?? workspace?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [days, setDays] = useState<number[]>(campaign?.work_days ?? [1, 2, 3, 4, 5]);
  const [startHour, setStartHour] = useState(campaign?.start_hour ?? 9);
  const [endHour, setEndHour] = useState(campaign?.end_hour ?? 17);
  const [stopReply, setStopReply] = useState(campaign?.stop_on_reply ?? true);
  const [scheduled, setScheduled] = useState(campaign?.scheduled_start ? new Date(campaign.scheduled_start).toISOString().slice(0,16) : "");
  const [steps, setSteps] = useState<Step[]>(campaign ? parseSteps(campaign.steps, campaign.step_gap_days) : []);
  const [name, setName] = useState(campaign?.name ?? "");
  const [brief, setBrief] = useState<AiBrief>({ offer: campaign?.ai_brief?.offer ?? "", tone: campaign?.ai_brief?.tone ?? "Friendly, short", goal: campaign?.ai_brief?.goal ?? "Start a conversation" });
  const { data: people = [] } = useRows("contacts");
  const { data: companies = [] } = useRows("companies");
  const [automated, setAutomated] = useState(campaign?.automated ?? true);
  const [busy, setBusy] = useState(false);
  const [approval,setApproval]=useState(campaign?.requires_approval??false);
  const [experiment,setExperiment]=useState(campaign?.experiment_enabled??false);
  const [goal,setGoal]=useState(campaign?.goal ?? (workspace?.goal === 'Book sales meetings' ? 'booked' : 'reply'));

  const list = lists.find((l) => l.id === listId);
  const others = enrollments.filter((e) => e.campaign_id !== campaign?.id);
  const inMine = new Set(others.filter((e) => e.owner_id === user?.id).map((e) => e.contact_id));
  const inTeam = new Set(others.map((e) => e.contact_id));
  const leadIds: string[] = (list?.contact_ids ?? []).filter((id: string) => !(skipDupes && inMine.has(id)) && !(filters["team_duplicates"] && inTeam.has(id)));

  const previewLeads = people.filter(p => (launched ? enrollments.filter(e => e.campaign_id === campaign.id).map(e => e.contact_id) : leadIds).includes(p.id)).map(p => ({ ...p, companies: { name: companies.find(c => c.id === p.company_id)?.name ?? "" } }));
  // Which channels this sequence uses decides which senders the Sending step asks for.
  const channels: CampaignChannels = { linkedin: steps.some(s => STEP_INFO[s.a].channel === "LinkedIn"), email: steps.some(s => s.a === "send_email"), whatsapp: steps.some(s => s.a === "send_whatsapp"), invites: steps.some(s => s.a === "send_invitation" || s.a === "send_invitation_plain") };
  const emailSender = useSender();
  const { data: integrationStatus } = useIntegrations();
  const whatsappNumber = integrationStatus?.whatsapp?.config?.["display_phone"] ?? "";
  const linkedinName = uAccounts.find(a => a.id === senderId)?.name || uAccounts.find(a => a.can_campaign)?.name || "";
  const chosenBoxes = emailFrom === "mailboxes" ? myBoxes.filter(m => mailboxIds.includes(m.id)) : [];
  const campaignAccounts = uAccounts.filter(a => a.can_campaign && liAccounts.includes(a.id));
  const senderName = (channels.linkedin ? linkedinName : chosenBoxes[0]?.name || emailSender.name) || linkedinName || "You";
  const emailReady = emailFrom === "mailboxes" ? chosenBoxes.some(m => m.status === "ok" && !m.paused) : emailSender.verified;
  const emailLine = emailFrom === "mailboxes" ? (chosenBoxes.length ? `${chosenBoxes.map(m => m.email).join(", ")}${chosenBoxes.length > 1 ? " (in rotation)" : ""}` : "No mailbox chosen") : emailSender.email ? `${emailSender.name ? `${emailSender.name} · ` : ""}${emailSender.email}${emailSender.verified ? "" : " (not verified)"}` : "Not set up";

  const save = async (launch: boolean) => {
    if (!user) return void toast.error("Sign in again to save this campaign");
    if (!name.trim()) { setTab(0); return void toast.error("Give the campaign a name."); }
    if (!listId) { setTab(0); return void toast.error("Choose a list of prospects."); }
    if (!steps.length) { setTab(1); return void toast.error("Add at least one step."); }
    if (reachableSequenceSteps(steps).size !== steps.length) { setTab(1); return void toast.error("Connect or remove unreachable steps before saving."); }
    if (steps.length > 30) { setTab(1); return void toast.error("Use up to 30 steps in a sequence."); }
    if (!days.length || startHour >= endHour) return void toast.error("Choose working days and a valid sending window.");
    try { new Intl.DateTimeFormat("en", { timeZone: timezone }).format(); } catch { return void toast.error("Choose a valid timezone."); }
    if (launch && steps.some(s => !s.conditionOnly && stepInfo(s).kind && !isWritten(s))) { setTab(1); return void toast.error("Write every message step before launching."); }
    if (launch && builderChecks(steps, previewLeads).some(c => !c.ok && /over LinkedIn/.test(c.text))) { setTab(1); return void toast.error("Shorten the connection note so it fits for every prospect."); }
    const rotation = uAccounts.filter(a => a.can_campaign && liAccounts.includes(a.id) && !a.paused && a.status === "ok");
    const sender = rotation[0] ?? uAccounts.find((a) => a.id === senderId && a.can_campaign) ?? uAccounts.find((a) => a.can_campaign);
    if (launch && automated && channels.linkedin && (!sender || sender.paused || sender.status !== "ok")) { setTab(2); return void toast.error("Choose your own active LinkedIn account."); }
    if (launch && automated && channels.email && !emailReady) { setTab(2); return void toast.error(emailFrom === "mailboxes" ? "Choose at least one connected mailbox to send the email steps from." : "Verify your email sender domain before launching email steps."); }
    if (launch && steps.some(s => s.test === "opened") && !trackOpens) { setTab(2); return void toast.error("Turn on open tracking: the sequence has an “If email opened” condition."); }
    if (launch && steps.some(s => s.test === "clicked") && !trackClicks) { setTab(2); return void toast.error("Turn on click tracking: the sequence has an “If link clicked” condition."); }
    if (launch && automated && channels.whatsapp && !integrationStatus?.whatsapp) { setTab(2); return void toast.error("Connect WhatsApp Business before launching WhatsApp steps."); }
    setBusy(true);
    try {
      const sending = { mailboxes: emailFrom === "mailboxes" ? chosenBoxes.map(m => m.id) : [], linkedin_accounts: (rotation.length ? rotation : sender ? [sender] : []).map(a => a.id), track_opens: trackOpens, track_clicks: trackClicks };
      const payload = { ai_brief: { ...(campaign?.ai_brief && typeof campaign.ai_brief === "object" ? campaign.ai_brief : {}), ...brief, sending }, name: name.trim(), list_id: listId, automated, step_gap_days: 0, message: steps.find((s) => s.m)?.m ?? "", timezone, work_days: days, start_hour: startHour, end_hour: endHour, stop_on_reply: stopReply, skip_duplicates: skipDupes, lead_filters: filters, sender_account_id:automated&&sender?sender.id:null,requires_approval:approval,experiment_enabled:experiment,goal,scheduled_start: scheduled ? new Date(scheduled).toISOString() : null };
      let id = campaign?.id;
      if (id) {
        const { error } = await supabase.rpc("update_linkedin_sequence", { _campaign: id, _steps: steps.map((s) => JSON.stringify(s)) });
        if (error) throw error;
        const { error: settingsError } = await supabase.from("linkedin_campaigns").update(payload).eq("id", id); if (settingsError) throw settingsError;
      } else {
        const { data, error } = await supabase.from("linkedin_campaigns").insert({ ...payload, steps: steps.map((s) => JSON.stringify(s)), owner_id: user.id, status: "draft" }).select("id").single();
        if (error) throw error; id = data.id;
      }
      if (launch) {
        if (leadIds.length > MAX_LAUNCH) throw new Error(`Launch up to ${MAX_LAUNCH.toLocaleString("en-IN")} prospects at a time; add the rest from the campaign page.`);
        // Several LinkedIn accounts: each gets an even share of the leads (rotation).
        const shares = automated && channels.linkedin && rotation.length > 1 ? [...rotateLeads(leadIds, rotation.map(a => a.id))] : [[automated && sender ? sender.id : null, leadIds] as const];
        let added = 0, done = 0;
        const progress = leadIds.length > ENROLL_BATCH ? toast.loading(`Adding prospects… 0 of ${leadIds.length}`) : undefined;
        try {
          for (const [account, ids] of shares) if (ids.length) {
            const before = done;
            added += await enrollInBatches(launchCampaign, id, ids, account, (n) => { done = before + n; if (progress !== undefined) toast.loading(`Adding prospects… ${done} of ${leadIds.length}`, { id: progress }); });
          }
        } finally { if (progress !== undefined) toast.dismiss(progress); }
        toast.success(`Campaign launched for ${added} prospects${shares.length > 1 ? ` across ${shares.length} LinkedIn accounts` : ""}`);
      } else toast.success(launched ? "Campaign updated; pending steps use the new settings" : "Saved as draft");
      onClose();
    } catch (error) { toast.error((error as Error).message); } finally { setBusy(false); }
  };

  const tabs = ["Audience", "Steps & messages", "Sending", "Review"];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="campaign-dialog flex h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] max-w-[1600px] flex-col gap-0 p-0">
        <DialogTitle className="sr-only">{campaign ? "Edit campaign" : "New campaign"}</DialogTitle>
        <div className="grid grid-cols-4 border-b pr-10">
          {tabs.map((t, i) => (
            <Button variant="ghost" key={t} onClick={() => setTab(i)} className={cn("h-auto min-w-0 whitespace-normal rounded-none border-b-2 px-2 py-4 text-left text-xs sm:px-6 sm:text-sm transition-colors", tab === i ? "border-primary text-foreground font-medium" : "border-transparent text-muted-foreground hover:text-foreground")}><span className={cn("mr-1.5 grid size-5 shrink-0 place-items-center rounded-full text-xs", tab === i ? "bg-accent text-primary" : i < tab ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>{i < tab ? "✓" : i + 1}</span>{t}</Button>
          ))}
        </div>
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto p-4 sm:p-6">
          {launched && <p className="mb-4 rounded-md bg-muted p-3 text-sm text-muted-foreground">Active campaign · Pending messages, conditions, delays, and sending settings can be updated.</p>}
          {tab === 0 && (
            <div className="space-y-5">
              <label className="block max-w-xl space-y-2 text-sm font-medium">Campaign name<Input aria-label="Campaign name" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Bengaluru SaaS founders" /></label>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-lg font-semibold">Lists of prospects</h3>
                <Button variant="outline" asChild><Link to="/prospects">Add prospects</Link></Button>
              </div>
              {!lists.length ? (
                <div className="flex flex-col items-center gap-4 py-16 text-center">
                  <div className="grid size-16 place-items-center rounded-full bg-muted"><Users className="size-7 text-muted-foreground" /></div>
                  <p className="text-muted-foreground">No lists yet. Add prospects, then save them into a list.</p>
                  <Button asChild><Link to="/prospects">Go to Prospects</Link></Button>
                </div>
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {lists.map((l) => (
                    <Button variant="outline" key={l.id} disabled={!!launched} onClick={() => setListId(l.id)} className={cn("h-auto flex-col items-stretch whitespace-normal rounded-lg border p-4 text-left transition-colors disabled:opacity-60", listId === l.id ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:border-primary/50")}>
                      <div className="flex items-center justify-between gap-3"><span className="font-medium">{l.name}</span><span className="text-xs text-muted-foreground">{safeDate(l.created_at)}</span></div>
                      <div className="mt-3 text-sm text-muted-foreground">Prospects in list: <span className="font-medium text-foreground">{l.contact_ids?.length ?? 0}</span></div>
                    </Button>
                  ))}
                </div>
              )}
              {list && !launched && (
                <div className="space-y-4 rounded-lg border p-5">
                  <h4 className="text-base font-semibold">Choose lead filtering rules for this lead list</h4>
                  <p className="text-sm text-muted-foreground">Do not add a lead to the campaign if:</p>
                  {([
                    ["mine", "Same prospects found in other campaigns", "(recommended)", ""],
                    ["team_duplicates", "Same prospects found in your teammates' campaigns", "(recommended)", ""],
                    ["open_profile", "Does not have an open profile", "", "Open profiles accept messages from anyone, even without a connection. Checked when the lead's profile is visited."],
                    ["no_photo", "No photo on lead's profile", "", ""],
                    ["min_connections", "Less than 500 connections", "", ""],
                    ["free_account", "Has a free LinkedIn account", "", "Leads without LinkedIn Premium are excluded."],
                  ] as const).map(([key, label, hint, info]) => (
                    <label key={key} className="flex items-center gap-3 text-sm">
                      <Checkbox className="size-5" checked={key === "mine" ? skipDupes : !!filters[key]} onCheckedChange={(v) => key === "mine" ? setSkipDupes(!!v) : setFilters({ ...filters, [key]: !!v })} />
                      <span>{label} {hint && <span className="text-xs text-muted-foreground">{hint}</span>}</span>
                      {info && <span title={info} className="grid size-5 place-items-center rounded-full border text-[10px] font-semibold text-muted-foreground">i</span>}
                    </label>
                  ))}
                  <p className="text-sm text-muted-foreground">{leadIds.length} of {list.contact_ids?.length ?? 0} prospects will be added. Profile rules (open profile, photo, connections, account type) are checked when each lead's profile is visited; leads that don't match are skipped.</p>
                </div>
              )}
            </div>
          )}
          {tab === 1 && (
            <div className="space-y-8">
              <div id="sequence-steps"><SequenceBuilder steps={steps} setSteps={setSteps} readOnly={!!launched} stopOnReply={stopReply} setStopOnReply={setStopReply} channels={channels} preset={preset} /></div>
              {steps.length > 0 && <div className="space-y-4 border-t pt-6">
                <div><h3 className="text-lg font-semibold">Write the messages</h3><p className="text-sm text-muted-foreground">Pick a step on the left to write it. The preview shows it filled in for a real prospect.</p></div>
                <CampaignWrite steps={steps} setSteps={setSteps} brief={brief} setBrief={setBrief} leads={previewLeads} senderName={senderName} testMailbox={chosenBoxes.find(m => m.status === "ok" && !m.paused)?.id} onAddStep={() => document.getElementById("sequence-steps")?.scrollIntoView({ behavior: "smooth" })} />
              </div>}
            </div>
          )}
          {tab === 2 && (
            <div className="max-w-xl space-y-6">
              <h3 className="text-lg font-semibold">Sending</h3>
              <div className="flex items-center justify-between gap-4 border-b py-4">
                <div><p className="font-medium">Run automatically</p></div>
                <Switch checked={automated} disabled={!!launched} onCheckedChange={setAutomated} />
              </div>
              {automated && channels.email && <EmailSending from={emailFrom} setFrom={setEmailFrom} boxes={myBoxes} chosen={mailboxIds} setChosen={setMailboxIds} domain={<SenderCard icon={<Mail className="size-4" />} title="Sender domain" line={emailSender.email ? `${emailSender.name || "Your company"} · ${emailSender.email}` : "No sender address yet"} ok={emailSender.verified} problem={emailSender.email ? "Domain not verified yet" : "Add and verify a sender domain"} to="/email/templates" search={{ tab: "sender" }} action="Manage sender" note="Emails go out through Resend from this address. Best for opted-in contacts, not cold outreach." />} trackOpens={trackOpens} setTrackOpens={setTrackOpens} trackClicks={trackClicks} setTrackClicks={setTrackClicks} disabled={!!launched} />}
              {automated && channels.whatsapp && <SenderCard icon={<MessageCircle className="size-4" />} title="WhatsApp number" line={integrationStatus?.whatsapp ? (whatsappNumber || "Connected") : "Not connected"} ok={!!integrationStatus?.whatsapp} problem="Connect WhatsApp Business" to="/whatsapp/connect" action={integrationStatus?.whatsapp ? "Manage" : "Connect"} note="Only approved templates are sent, and only to contacts who opted in." />}
              {automated && channels.linkedin && <div className="space-y-2"><label className="text-sm">LinkedIn accounts</label>
                {uAccounts.filter((a) => a.can_campaign).length === 0 ? <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">No LinkedIn account yet. <Link to="/linkedin" className="font-medium text-primary">Connect one in Settings</Link>.</p> : <div className="divide-y rounded-lg border">{uAccounts.filter((a) => a.can_campaign).map((a) => { const on = liAccounts.includes(a.id) || (!liAccounts.length && a.id === (senderId || uAccounts.find(x => x.can_campaign)?.id)); return <label key={a.id} className="flex cursor-pointer items-center gap-3 p-3 text-sm"><Checkbox checked={on} disabled={!!launched} onCheckedChange={(v) => { const base = liAccounts.length ? liAccounts : (senderId || uAccounts.find(x => x.can_campaign)?.id) ? [senderId || uAccounts.find(x => x.can_campaign)!.id] : []; const next = v ? [...new Set([...base, a.id])] : base.filter(x => x !== a.id); setLiAccounts(next); if (next[0]) setSenderId(next[0]); }} /><span className="min-w-0 flex-1 truncate font-medium">{a.name || "LinkedIn account"}</span><span className={cn("text-xs", a.status === "ok" && !a.paused ? "text-success" : "text-[#B45309]")}>{a.paused ? "Paused" : a.status === "ok" ? "Ready" : "Needs attention"}</span></label>; })}</div>}
                <p className="text-xs text-muted-foreground">{campaignAccounts.length > 1 ? `Leads are shared evenly across ${campaignAccounts.length} accounts at launch; each lead stays with one account, and every account keeps its own daily limits.` : "Pick more than one account to share the leads between them (account rotation)."}</p>
              </div>}
              <div className="space-y-3 border-t pt-5"><h4 className="flex items-center gap-2 font-medium"><Clock className="size-4 text-primary" />Sending schedule</h4>
                <label className="block text-sm">Timezone<Input className="mt-2" list="li-timezones" value={timezone} onChange={(e) => setTimezone(e.target.value)} /></label><datalist id="li-timezones">{["UTC", "Asia/Kolkata", "America/New_York", "America/Los_Angeles", "Europe/London", "Europe/Stockholm", "Asia/Singapore", "Australia/Sydney"].map((tz) => <option key={tz} value={tz} />)}</datalist>
                <div className="flex flex-wrap gap-2">{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day, index) => <Button key={day} size="sm" variant={days.includes(index) ? "default" : "outline"} onClick={() => setDays(days.includes(index) ? days.filter((d) => d !== index) : [...days,index])}>{day}</Button>)}</div>
                <div className="grid grid-cols-2 gap-3"><label className="text-sm">Start hour<Input type="number" min={0} max={23} value={startHour} onChange={(e) => setStartHour(Math.max(0, Math.min(23, Number(e.target.value))))} /></label><label className="text-sm">End hour<Input type="number" min={1} max={24} value={endHour} onChange={(e) => setEndHour(Math.max(1, Math.min(24, Number(e.target.value))))} /></label></div>
                {!launched && <label className="block text-sm">Start date (optional)<Input type="datetime-local" value={scheduled} onChange={(e) => setScheduled(e.target.value)} /></label>}
              </div>
              <label className="flex items-center justify-between gap-3 border-t py-4 text-sm">Manager approval<Switch checked={approval} onCheckedChange={setApproval}/></label><label className="flex items-center justify-between gap-3 text-sm">A/B message experiment<Switch checked={experiment} disabled={!!launched} onCheckedChange={setExperiment}/></label><Select value={goal} onValueChange={setGoal}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent>{["reply","qualified","booked","won"].map(v=><SelectItem key={v} value={v}>{v}</SelectItem>)}</SelectContent></Select>
              <label className="flex items-center justify-between gap-3 border-t py-4 text-sm"><span className="min-w-0"><span className="flex items-center gap-2 font-medium"><ShieldCheck className="size-4 shrink-0 text-success" />Stop all outreach when the prospect replies</span><span className="mt-1 block text-xs text-muted-foreground">{channels.linkedin ? "A reply on LinkedIn ends every remaining step for that lead." : "When you stop a lead after their reply, no more steps go out to them."}</span></span><Switch checked={stopReply} onCheckedChange={setStopReply} /></label>

            </div>
          )}
          {tab === 3 && <div className="mx-auto max-w-3xl space-y-6"><h2 className="text-xl font-semibold">Review {name || 'campaign'}</h2><dl className="grid gap-4 border-y py-5 sm:grid-cols-2">{[['Audience', `${launched ? previewLeads.length : leadIds.length} prospects · ${list?.name ?? 'No list'}`], ...(channels.linkedin ? [[campaignAccounts.length > 1 ? 'LinkedIn accounts' : 'LinkedIn account', campaignAccounts.length > 1 ? `${campaignAccounts.map(a => a.name || 'LinkedIn account').join(', ')} (leads shared)` : linkedinName || 'Not chosen']] : []), ...(channels.email ? [[emailFrom === 'mailboxes' ? 'Email from' : 'Email sender', emailLine], ['Tracking', [trackOpens && 'opens', trackClicks && 'clicks'].filter(Boolean).join(' and ') || 'Off']] : []), ...(channels.whatsapp ? [['WhatsApp number', integrationStatus?.whatsapp ? (whatsappNumber || 'Connected') : 'Not connected']] : []), ['Schedule', `${days.map(d => ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][d]).join(', ')} · ${startHour}:00–${endHour}:00 · ${timezone}`], ['Stops on reply', stopReply ? 'Yes' : 'No']].map(([k,v]) => <div key={k}><dt className="text-sm text-muted-foreground">{k}</dt><dd className="mt-1 break-words font-medium">{v}</dd></div>)}</dl><ol className="divide-y">{steps.filter(s => !s.conditionOnly).map((s,i) => <li key={i} className="py-4"><p className="font-semibold">Day {stepDays(steps)[i]} · {stepInfo(s).title}</p><p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">{s.m || 'Automatic step'}</p></li>)}</ol><ChecksList checks={builderChecks(steps, previewLeads)} />{approval && <p className="text-sm text-highlight-foreground">Manager approval is required before sending.</p>}</div>}
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t p-4">
          {tab > 0 && <Button variant="outline" onClick={() => setTab(tab - 1)}>Back</Button>}
          <Button variant="outline" disabled={busy} onClick={() => save(false)}>{launched ? "Save changes" : "Save draft"}</Button>
          {tab < 3 ? <Button onClick={() => setTab(tab + 1)}>Continue to {tabs[tab + 1]}</Button> : launched ? (
            <Button disabled={busy} onClick={() => save(false)}>Save changes</Button>
          ) : (<>
            <Button variant="outline" disabled={busy} onClick={() => save(false)}>Save as draft</Button>
            <Button disabled={busy} onClick={() => save(true)}>Save & Launch</Button>
          </>)}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Where sequence emails come from: the team's own mailboxes (1:1, rotation, same thread) or the sender domain. */
function EmailSending({ from, setFrom, boxes, chosen, setChosen, domain, trackOpens, setTrackOpens, trackClicks, setTrackClicks, disabled }: { from: "mailboxes" | "domain"; setFrom: (v: "mailboxes" | "domain") => void; boxes: { id: string; email: string; name: string | null; provider: string; status: string; paused: boolean; daily_limit: number }[]; chosen: string[]; setChosen: (v: string[]) => void; domain: ReactNode; trackOpens: boolean; setTrackOpens: (v: boolean) => void; trackClicks: boolean; setTrackClicks: (v: boolean) => void; disabled: boolean }) {
  const total = boxes.filter(m => chosen.includes(m.id)).reduce((n, m) => n + m.daily_limit, 0);
  return (
    <div className="space-y-3">
      <label className="text-sm">Send emails from</label>
      <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Send emails from">
        {([["mailboxes", "Your mailboxes", "1:1 from Gmail, Outlook or SMTP. Best for cold outreach."], ["domain", "Sender domain", "Through Resend. For contacts who opted in."]] as const).map(([value, title, text]) => <button key={value} type="button" role="radio" aria-checked={from === value} disabled={disabled} onClick={() => setFrom(value)} className={cn("rounded-lg border p-3 text-left transition-colors disabled:opacity-60", from === value ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:border-primary/50")}><span className="block text-sm font-medium">{title}</span><span className="mt-0.5 block text-xs text-muted-foreground">{text}</span></button>)}
      </div>
      {from === "domain" ? domain : boxes.length === 0 ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed p-3"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-primary"><Mail className="size-4" /></span><p className="min-w-0 flex-1 text-sm">No mailbox connected yet.</p><Button size="sm" variant="outline" asChild><Link to="/email-accounts">Connect mailbox</Link></Button></div>
      ) : (<>
        <div className="divide-y rounded-lg border">
          {boxes.map(m => { const ok = m.status === "ok" && !m.paused; return <label key={m.id} className="flex cursor-pointer items-center gap-3 p-3 text-sm"><Checkbox checked={chosen.includes(m.id)} onCheckedChange={v => setChosen(v ? [...chosen, m.id] : chosen.filter(x => x !== m.id))} /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{m.email}</span><span className="block text-xs text-muted-foreground">{m.provider === "GOOGLE" ? "Gmail" : m.provider === "OUTLOOK" ? "Outlook" : "SMTP"} · up to {m.daily_limit} a day</span></span><span className={cn("text-xs", ok ? "text-success" : "text-[#B45309]")}>{m.paused ? "Paused" : ok ? "Ready" : "Reconnect"}</span></label>; })}
        </div>
        <p className="text-xs text-muted-foreground">{chosen.length > 1 ? `Emails rotate across ${chosen.length} mailboxes (up to ${total} a day together). ` : ""}Each lead keeps the same mailbox, follow-ups stay in the same thread, and a reply stops the lead. Gmail and Outlook replies are detected automatically; SMTP mailboxes pause follow-ups for review. <Link to="/email-accounts" className="font-medium text-primary">Manage mailboxes</Link></p>
      </>)}
      <div className="space-y-2 rounded-lg border p-3">
        <label className="flex items-center justify-between gap-3 text-sm"><span>Track opens</span><Switch checked={trackOpens} onCheckedChange={setTrackOpens} /></label>
        <label className="flex items-center justify-between gap-3 text-sm"><span>Track link clicks</span><Switch checked={trackClicks} onCheckedChange={setTrackClicks} /></label>
        <p className="text-xs text-muted-foreground">Needed for “If email opened” and “If link clicked” conditions. Tracking adds a tiny image and rewritten links, which can lower inbox placement for cold emails; leave it off unless you branch on it.</p>
      </div>
    </div>
  );
}

/** One sender in the Sending step: what it is, whether it's ready, and where to fix it. */
function SenderCard({ icon, title, line, ok, problem, to, search, action, note }: { icon: ReactNode; title: string; line: string; ok: boolean; problem: string; to: string; search?: Record<string, string>; action: string; note: string }) {
  return (
    <div className="space-y-2">
      <label className="text-sm">{title}</label>
      <div className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-primary">{icon}</span>
        <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{line}</p><p className={cn("text-xs", ok ? "text-success" : "text-[#B45309]")}>{ok ? "Ready to send" : problem}</p></div>
        <Button size="sm" variant="outline" asChild><Link to={to} search={search as never}>{action}</Link></Button>
      </div>
      <p className="text-xs text-muted-foreground">{note}</p>
    </div>
  );
}

function SequenceBuilder({ steps, setSteps, readOnly, stopOnReply, setStopOnReply, channels, preset }: { steps: Step[]; setSteps: (s: Step[]) => void; readOnly: boolean; stopOnReply: boolean; setStopOnReply: (value: boolean) => void; channels: CampaignChannels; preset?: SequencePreset | undefined }) {
  const {user}=useSession();const qc=useQueryClient();
  const {data:saved=[]}=useQuery({queryKey:["outreach_templates"],queryFn:async()=>{const {data,error}=await supabase.from("outreach_templates").select("*");if(error)throw error;return data??[];}});
  const [picking, setPicking] = useState(steps.length === 0 && !readOnly);
  const [naming, setNaming] = useState<string | null>(null);
  const saveWorkflow = async () => { const name = naming?.trim(); if (!name) return; const { error } = await supabase.from("outreach_templates").insert({ name, steps: steps.map(s => JSON.stringify(s)), owner_id: user?.id ?? null }); if (error) toast.error(error.message); else { toast.success("Workflow saved"); setNaming(null); qc.invalidateQueries({ queryKey: ["outreach_templates"] }); } };
  const stepLabel = (s: Step) => s.conditionOnly ? (s.test ? STEP_TESTS[s.test].label : s.condition === "connected" ? "If accepted" : s.condition === "replied" ? "If replied" : "If no reply") : stepInfo(s).title;

  if (picking && !readOnly) return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h3 className="text-lg font-semibold">Start from a playbook</h3><p className="text-sm text-muted-foreground">Proven sequences with conditions built in. Pick one and edit every step and message, or start from scratch.</p></div>
        <Button variant="outline" onClick={() => { setSteps([]); setPicking(false); }}>Start from scratch</Button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[...PLAYBOOKS,...TEMPLATES,...saved.map(t=>({name:t.name,tag:"Saved template",steps:parseSteps(t.steps)}))].filter(t => fitsPreset(t.steps, preset)).map((t) => (
          <Button variant="outline" key={t.name} onClick={() => { setSteps(t.steps); setPicking(false); }} className="h-auto flex-col items-stretch whitespace-normal rounded-lg border p-4 text-left transition-colors hover:border-primary">
            <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">{t.tag}</span>
            <div className="mt-3 space-y-1.5 rounded-lg bg-muted/60 p-3">
              {t.steps.map((s, i) => { const I = s.conditionOnly ? GitBranch : ACTIONS[s.a].icon; return (
                <div key={i} className={cn("flex items-center gap-2 text-xs", s.conditionOnly && "font-medium text-primary")}><I className="size-3.5 text-primary" />{stepLabel(s)}{s.d > 0 && <span className="ml-auto text-muted-foreground">+{s.d}d</span>}</div>
              ); })}
            </div>
            <p className="mt-3 font-medium">{t.name}</p>
          </Button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {!readOnly && <div className="flex justify-end">{naming !== null ? <div className="flex items-center gap-2"><Input autoFocus aria-label="Workflow name" className="h-8 w-56" placeholder="Workflow name" maxLength={120} value={naming} onChange={e => setNaming(e.target.value)} onKeyDown={e => { if (e.key === "Enter") void saveWorkflow(); if (e.key === "Escape") setNaming(null); }} /><Button size="sm" disabled={!naming.trim() || !steps.length} onClick={() => void saveWorkflow()}>Save</Button><Button size="sm" variant="ghost" onClick={() => setNaming(null)}>Cancel</Button></div> : <Button variant="outline" size="sm" disabled={!steps.length} onClick={() => setNaming("")}>Save as workflow</Button>}<Button variant="ghost" size="sm" onClick={() => setPicking(true)}>Choose a workflow</Button></div>}
      <ReplyStopRules stopOnReply={stopOnReply} onChange={setStopOnReply} channels={channels} />
      <SequenceFlow steps={steps} setSteps={setSteps} readOnly={readOnly} editableDelays editableMessages />
    </div>
  );
}

export function CampaignAudience({ campaign, enrollments, tasks }: { campaign: any; enrollments: any[]; tasks: any[] }) {
  const qc = useQueryClient();
  const { data: contacts = [] } = useQuery({ queryKey: ["contacts"], queryFn: async () => { const { data, error } = await supabase.from("contacts").select("*").limit(2000); if (error) throw error; return data ?? []; } });
  const enroll=useServerFn(enrollOutreachContacts);
  const {data:lists=[]}=useQuery({queryKey:["contact_lists"],queryFn:async()=>{const {data,error}=await supabase.from("contact_lists").select("*");if(error)throw error;return data??[];}});
  const [addList,setAddList]=useState("");
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const leads = enrollments.map((enrollment) => ({ ...enrollment, contact: contacts.find((contact) => contact.id === enrollment.contact_id), steps: tasks.filter((task) => task.contact_id === enrollment.contact_id) }));
  const shown = leads.filter((lead) => (filter === "all" || lead.status === filter) && `${lead.contact?.first_name ?? ""} ${lead.contact?.last_name ?? ""}`.toLowerCase().includes(query.toLowerCase()));
  const pagination = usePagination(shown, JSON.stringify([query, filter, campaign.id]));
  const changeLead = async (lead: any, status: string) => {
    setBusy(true);
    try {
      const { error } = await supabase.from("linkedin_enrollments").update({ status }).eq("id", lead.id); if (error) throw error;
      if (status === "stopped") {
        const { error: taskError } = await supabase.from("linkedin_tasks").update({ status: "skipped", error: "Lead removed from sequence", done_at: new Date().toISOString() }).eq("campaign_id", campaign.id).eq("contact_id", lead.contact_id).in("status", ["pending", "paused"]);
        if (taskError) throw taskError;
      }
      await qc.invalidateQueries(); toast.success(status === "paused" ? "Lead paused" : status === "stopped" ? "Lead stopped" : "Lead resumed");
    } catch (error) { toast.error((error as Error).message); } finally { setBusy(false); }
  };
  const exportResults = () => {
    const rows = leads.map((lead) => ({ first_name: lead.contact?.first_name, last_name: lead.contact?.last_name, linkedin_url: lead.contact?.linkedin_url, status: lead.status, connected_at: lead.connected_at, replied_at: lead.replied_at, completed_steps: lead.steps.filter((task: any) => task.status === "done").length }));
    download(`${campaign.name}-results.csv`, toCsv(rows, ["first_name", "last_name", "linkedin_url", "status", "connected_at", "replied_at", "completed_steps"]));
  };
  return <div className="space-y-5">
    <div className="flex justify-end"><Button variant="outline" size="sm" onClick={exportResults}><Download />Export audience</Button></div>
    <div className="flex flex-wrap gap-3"><Select value={addList} onValueChange={setAddList}><SelectTrigger className="w-64"><SelectValue placeholder="Select list to enroll"/></SelectTrigger><SelectContent>{lists.map(l=><SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent></Select><Button disabled={busy||!addList} onClick={async()=>{const list=lists.find(l=>l.id===addList);if(!list)return;setBusy(true);try{const ids=(list.contact_ids as string[]).slice(0,MAX_LAUNCH);const added=await enrollInBatches(enroll,campaign.id,ids,campaign.sender_account_id);toast.success(`Added ${added} eligible leads${list.contact_ids.length>MAX_LAUNCH?` (first ${MAX_LAUNCH.toLocaleString("en-IN")} of the list; add again for the rest)`:""}`);qc.invalidateQueries();}catch(e){toast.error((e as Error).message);}finally{setBusy(false);}}}><Plus/>Add leads</Button></div>
    <div className="mt-4 flex flex-wrap gap-3"><Input className="max-w-sm" placeholder="Search prospects in this campaign" value={query} onChange={(event) => setQuery(event.target.value)} /><Select value={filter} onValueChange={setFilter}><SelectTrigger className="w-44"><SelectValue /></SelectTrigger><SelectContent>{["all", "active", "connected", "replied", "paused", "stopped", "completed"].map((status) => <SelectItem key={status} value={status}>{status === "all" ? "All leads" : status}</SelectItem>)}</SelectContent></Select></div>
    <div className="divide-y">{pagination.pageRows.map((lead) => <div key={lead.id} className="flex flex-wrap items-center gap-3 py-4"><div className="min-w-0 flex-1"><Button asChild variant="link" className="h-auto p-0"><Link to="/prospects/$id" params={{ id: lead.contact_id }}>{[lead.contact?.first_name, lead.contact?.last_name].filter(Boolean).join(" ") || "Contact"}</Link></Button><p className="mt-1 text-xs text-muted-foreground">{lead.steps.filter((task: any) => ["done", "skipped", "not_taken"].includes(task.status)).length}/{lead.steps.length} steps completed</p>{lead.steps.filter((task: any) => task.status === "failed").map((task: any) => <p key={task.id} className="mt-1 text-xs text-destructive">{task.error}</p>)}</div><Select value={lead.outcome??"unqualified"} onValueChange={async outcome=>{const {error}=await supabase.from("linkedin_enrollments").update({outcome}).eq("id",lead.id);if(error)toast.error(error.message);else qc.invalidateQueries();}}><SelectTrigger className="w-36"><SelectValue/></SelectTrigger><SelectContent>{["unqualified","qualified","booked","won","lost"].map(v=><SelectItem key={v} value={v}>{v}</SelectItem>)}</SelectContent></Select><Badge variant="secondary">{lead.status}</Badge>{["active", "connected", "paused"].includes(lead.status) && <><Button size="sm" variant="outline" disabled={busy} onClick={() => changeLead(lead, lead.status === "paused" ? lead.connected_at ? "connected" : "active" : "paused")}>{lead.status === "paused" ? "Resume" : "Pause"}</Button><Button size="icon" variant="ghost" disabled={busy} title="Stop lead" aria-label="Stop lead" onClick={() => { if(confirm("Stop this lead's remaining steps?")) changeLead(lead, "stopped"); }}><X /></Button></>}</div>)}{!shown.length && <p className="py-10 text-center text-sm text-muted-foreground">No leads found.</p>}</div>
    <ListPagination {...pagination} />
  </div>;
}

