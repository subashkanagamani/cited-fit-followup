import { createFileRoute, Link } from "@tanstack/react-router";
import { Bot, Handshake, Mail, MessageCircle, Users, Upload, Workflow, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import hero from "@/assets/hero.jpg";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "RevoLogic CRM — Contacts, deals and outreach in one place" },
      { name: "description", content: "Manage contacts, companies, deal pipelines, tasks, email, WhatsApp and LinkedIn campaigns, and automations." },
      { property: "og:title", content: "RevoLogic CRM" },
      { property: "og:description", content: "Contacts, deals, campaigns and automations for growing sales teams." },
    ],
  }),
  component: Landing,
});

const FEATURES = [
  { icon: Users, title: "Organise contacts", text: "Companies, lifecycle stages, lead scores, tags and custom fields." },
  { icon: Handshake, title: "Visual pipeline", text: "Drag deals across stages and see what's closing this month." },
  { icon: Mail, title: "Email campaigns", text: "Templates, audiences from lists, scheduling and results." },
  { icon: MessageCircle, title: "WhatsApp & LinkedIn", text: "Plan multi-channel outreach to the right lists." },
  { icon: Bot, title: "Automations", text: "Create tasks, tag contacts and move stages automatically." },
  { icon: Upload, title: "Import & export", text: "Bring your contacts in from CSV and take them anywhere." },
];

function Landing() {
  return (
    <div className="min-h-screen bg-background">
      <section className="relative overflow-hidden bg-ink text-ink-foreground">
        <img src={hero} alt="" className="absolute inset-0 size-full object-cover opacity-70" width={1600} height={1008} />
        <div className="relative mx-auto max-w-6xl px-6">
          <header className="flex items-center justify-between py-6">
            <span className="flex items-center gap-2 font-display text-lg font-semibold">
              <span className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground"><Workflow className="size-5" /></span>RevoLogic
            </span>
            <Button asChild variant="secondary" size="sm"><Link to="/auth">Sign in</Link></Button>
          </header>
          <div className="max-w-2xl py-20 md:py-24">
            <h1 className="text-4xl font-semibold leading-tight md:text-6xl">RevoLogic CRM</h1>
            <p className="mt-5 max-w-xl text-lg opacity-80">Contacts, deals, tasks and campaigns across email, WhatsApp and LinkedIn — with automations doing the busywork.</p>
            <div className="mt-8 flex gap-3">
              <Button asChild size="lg"><Link to="/auth">Get started<ArrowRight /></Link></Button>
            </div>
          </div>
        </div>
      </section>
      <section className="mx-auto grid max-w-6xl gap-6 px-6 py-20 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map((f) => (
          <div key={f.title} className="rounded-2xl border bg-card p-6 shadow-soft">
            <f.icon className="size-6 text-primary" />
            <h3 className="mt-4 text-lg font-semibold">{f.title}</h3>
            <p className="mt-1.5 text-sm text-muted-foreground">{f.text}</p>
          </div>
        ))}
      </section>
      <footer className="border-t py-8 text-center text-sm text-muted-foreground">© {new Date().getFullYear()} RevoLogic</footer>
    </div>
  );
}
