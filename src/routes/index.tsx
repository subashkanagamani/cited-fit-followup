import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, BadgeCheck, Building2, Check, Clock3, Eye, Gauge, Inbox, Kanban, Linkedin, Mail, MessageCircle, Search, ShieldCheck, Sparkles, Upload, UserPlus, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AppLogo } from "@/components/crm/AppLogo";
import { PublicNavigation } from "@/components/public/PublicShell";

/**
 * Public homepage. Every claim here describes something the app does today; planned features stay off this page.
 * The product preview is drawn in HTML (no screenshot), so it stays sharp and follows the theme.
 */
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "RevoLogic — LinkedIn, email and WhatsApp outreach in one place" },
      { name: "description", content: "Research each lead, send from your own LinkedIn, mailboxes and official WhatsApp number at a safe pace, and handle every reply in one inbox. Built for B2B teams and agencies in India." },
      { property: "og:type", content: "website" },
      { property: "og:title", content: "RevoLogic — outreach that reaches the right people" },
      { property: "og:description", content: "LinkedIn, email and WhatsApp sequences, AI research you approve, and one inbox for every reply." },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

const CHANNELS: { icon: LucideIcon; name: string; text: string; points: string[] }[] = [
  { icon: Linkedin, name: "LinkedIn", text: "From your own LinkedIn accounts.", points: ["Connection requests with a note", "Messages once they accept", "Profile views, likes and InMail"] },
  { icon: Mail, name: "Email", text: "From your own Gmail, Outlook or any mailbox.", points: ["Mailbox rotation and daily limits", "Replies detected automatically", "Opens and clicks tracked"] },
  { icon: MessageCircle, name: "WhatsApp", text: "Through Meta's official Business API.", points: ["Approved templates, not a personal number", "Opt-ins respected", "Chat freely once they reply"] },
];

const STEPS: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: Upload, title: "Bring your leads", text: "Upload a CSV or a LinkedIn search. Duplicates and do-not-contact people are removed for you." },
  { icon: Search, title: "Let AI do the research", text: "Answer a few questions about your offer. AI reads each lead's company, scores the fit and drafts their messages, with every fact linked to its source." },
  { icon: BadgeCheck, title: "Approve, then send", text: "Nothing AI-written goes out until you approve it. Campaigns send at a safe daily pace, and replies stop the follow-ups." },
];

const FEATURES: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: Inbox, title: "One inbox for every reply", text: "LinkedIn, email and WhatsApp replies from your campaign leads, with Unread and Needs reply counts that drop as soon as you open one." },
  { icon: Sparkles, title: "AI research you can check", text: "Each lead gets a fit score, the reason for it and quoted sources. Edit or approve before anything is sent." },
  { icon: Kanban, title: "A pipeline that updates itself", text: "Contacted, Connected, Replied, Interested, Meeting, Won: stages move from real activity, not from typing." },
  { icon: Gauge, title: "Safe sending pace", text: "Daily limits per account, an automatic pause when LinkedIn's weekly invite limit is hit, and manual replies that never wait." },
  { icon: Clock3, title: "Edit after launch", text: "Change a message or a delay while a campaign runs. Steps that haven't gone out yet use the new version." },
  { icon: Wallet, title: "Spending caps", text: "Set a daily or monthly cap on paid operations like AI research, so costs stop where you decide." },
];

function SequencePreview() {
  const steps: { icon: LucideIcon; label: string; meta: string; state: "done" | "now" | "next" }[] = [
    { icon: UserPlus, label: "LinkedIn connection request", meta: "Day 1 · accepted", state: "done" },
    { icon: Linkedin, label: "LinkedIn message", meta: "Day 3 · sent", state: "done" },
    { icon: Mail, label: "Email follow-up", meta: "Day 6 · scheduled", state: "now" },
    { icon: MessageCircle, label: "WhatsApp template", meta: "Day 9 · if no reply", state: "next" },
  ];
  return (
    <div aria-hidden="true" className="relative mx-auto w-full max-w-md">
      <div className="absolute -inset-6 -z-10 rounded-[2rem] bg-primary/10 blur-2xl" />
      <div className="rounded-2xl border bg-card p-5 shadow-[0_24px_60px_-20px_oklch(0.38_0.178_294/35%)]">
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold">Founders · Pune SaaS</p>
          <span className="rounded-full bg-success-soft px-2 py-0.5 text-xs font-semibold text-success">Active</span>
        </div>
        <ol className="mt-4 space-y-2.5">
          {steps.map(s => (
            <li key={s.label} className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 ${s.state === "now" ? "border-primary bg-accent" : ""}`}>
              <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${s.state === "next" ? "bg-muted text-muted-foreground" : "bg-primary text-primary-foreground"}`}><s.icon className="size-4" /></span>
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{s.label}</span><span className="block text-xs text-muted-foreground">{s.meta}</span></span>
              {s.state === "done" && <Check className="size-4 text-success" />}
            </li>
          ))}
        </ol>
      </div>
      <div className="ml-auto -mt-4 w-[85%] translate-x-4 rounded-2xl border bg-card p-4 shadow-[0_20px_50px_-24px_oklch(0.38_0.178_294/40%)]">
        <div className="flex items-center gap-2 text-xs text-muted-foreground"><Inbox className="size-3.5" />New reply · LinkedIn<span className="ml-auto rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground">Unread</span></div>
        <p className="mt-2 text-sm">"Thanks for the note. Can we speak on Thursday afternoon?"</p>
        <div className="mt-3 flex gap-2"><span className="rounded-md bg-success-soft px-2 py-1 text-xs font-semibold text-success">Interested</span><span className="rounded-md border px-2 py-1 text-xs">Suggest reply</span></div>
      </div>
    </div>
  );
}

function Landing() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="relative overflow-hidden">
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-[640px] bg-[radial-gradient(60%_60%_at_75%_10%,oklch(0.38_0.178_294/14%),transparent_70%)]" />
        <PublicNavigation />
        <section className="relative mx-auto grid max-w-6xl items-center gap-14 px-6 pb-20 pt-10 lg:grid-cols-[1.05fr_1fr] lg:pt-16">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-semibold text-primary"><ShieldCheck className="size-3.5" />Built for B2B teams and agencies in India</p>
            <h1 className="mt-5 text-balance text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl lg:text-[3.4rem]">Reach the right people on LinkedIn, email and WhatsApp.</h1>
            <p className="mt-5 max-w-xl text-pretty text-lg text-muted-foreground">RevoLogic researches each lead, sends from your own accounts at a safe pace, and puts every reply in one inbox, so you spend your time on conversations, not tabs.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg"><Link to="/auth">Start free<ArrowRight /></Link></Button>
              <Button asChild size="lg" variant="outline"><Link to="/pricing">See pricing</Link></Button>
            </div>
            <ul className="mt-8 grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
              {["Official WhatsApp Business API", "Your own LinkedIn and mailboxes", "AI messages wait for your approval", "Pricing in rupees"].map(t => <li key={t} className="flex items-center gap-2"><Check className="size-4 shrink-0 text-primary" />{t}</li>)}
            </ul>
          </div>
          <SequencePreview />
        </section>
      </div>

      <section className="border-y bg-card/60">
        <div className="mx-auto max-w-6xl px-6 py-20">
          <p className="text-sm font-semibold text-primary">One sequence, three channels</p>
          <h2 className="mt-2 max-w-2xl text-3xl font-semibold tracking-tight">Follow up where each buyer actually answers.</h2>
          <p className="mt-3 max-w-2xl text-muted-foreground">Mix LinkedIn, email and WhatsApp steps in one sequence. When someone replies on any of them, the rest of their steps stop.</p>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {CHANNELS.map(c => (
              <div key={c.name} className="rounded-2xl border bg-card p-6">
                <span className="grid size-10 place-items-center rounded-xl bg-accent text-primary"><c.icon className="size-5" /></span>
                <h3 className="mt-4 text-lg font-semibold">{c.name}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{c.text}</p>
                <ul className="mt-4 space-y-2 text-sm">{c.points.map(p => <li key={p} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" />{p}</li>)}</ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-20">
        <p className="text-sm font-semibold text-primary">How it works</p>
        <h2 className="mt-2 max-w-2xl text-3xl font-semibold tracking-tight">From a list of names to booked conversations.</h2>
        <ol className="mt-10 grid gap-5 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="relative rounded-2xl border bg-card p-6">
              <span className="text-sm font-semibold text-muted-foreground">Step {i + 1}</span>
              <s.icon className="mt-3 size-6 text-primary" />
              <h3 className="mt-3 text-lg font-semibold">{s.title}</h3>
              <p className="mt-1.5 text-sm text-muted-foreground">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mx-auto max-w-6xl px-6 pb-20">
        <p className="text-sm font-semibold text-primary">What's inside</p>
        <h2 className="mt-2 max-w-2xl text-3xl font-semibold tracking-tight">Everything from first touch to meeting booked.</h2>
        <div className="mt-10 grid gap-x-10 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(f => (
            <div key={f.title} className="flex gap-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-primary"><f.icon className="size-5" /></span>
              <div><h3 className="font-semibold">{f.title}</h3><p className="mt-1 text-sm text-muted-foreground">{f.text}</p></div>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-ink text-ink-foreground">
        <div className="mx-auto grid max-w-6xl gap-10 px-6 py-20 lg:grid-cols-2 lg:items-center">
          <div>
            <p className="inline-flex items-center gap-2 text-sm font-semibold opacity-80"><Building2 className="size-4" />For agencies</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight">Run outreach for every client from one login.</h2>
            <p className="mt-4 max-w-lg opacity-80">Each client gets their own workspace, with their own LinkedIn and email accounts, prospects, campaigns and inbox. Switch between clients in one click and send each one a report on their results.</p>
            <Button asChild size="lg" variant="secondary" className="mt-8"><Link to="/contact">Talk to us about agency plans<ArrowRight /></Link></Button>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {[
              { icon: Building2, t: "Separate client workspaces", d: "Client data never mixes." },
              { icon: Eye, t: "Client reports", d: "Results across your clients, by date range." },
              { icon: ShieldCheck, t: "Pause or archive a client", d: "Stops their outreach at once." },
              { icon: UserPlus, t: "Team access per client", d: "Invite staff only where they work." },
            ].map(x => (
              <li key={x.t} className="rounded-2xl bg-white/10 p-5"><x.icon className="size-5 opacity-90" /><p className="mt-3 font-semibold">{x.t}</p><p className="mt-1 text-sm opacity-75">{x.d}</p></li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-20 text-center">
        <h2 className="mx-auto max-w-2xl text-3xl font-semibold tracking-tight">Start your first campaign today.</h2>
        <p className="mx-auto mt-3 max-w-xl text-muted-foreground">Connect a LinkedIn account or a mailbox, upload your leads, and launch in minutes.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Button asChild size="lg"><Link to="/auth">Start free<ArrowRight /></Link></Button>
          <Button asChild size="lg" variant="outline"><Link to="/contact">Book a demo</Link></Button>
        </div>
      </section>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-8 text-sm text-muted-foreground">
          <Link to="/" aria-label="RevoLogic home"><AppLogo className="h-7" /></Link>
          <nav aria-label="Footer" className="flex flex-wrap gap-5"><Link to="/pricing" className="hover:text-foreground">Pricing</Link><Link to="/integrations-overview" className="hover:text-foreground">Integrations</Link><Link to="/contact" className="hover:text-foreground">Contact</Link><Link to="/auth" className="hover:text-foreground">Sign in</Link></nav>
          <p>© {new Date().getFullYear()} RevoLogic</p>
        </div>
      </footer>
    </div>
  );
}
