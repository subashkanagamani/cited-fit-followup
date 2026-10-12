import { createFileRoute } from '@tanstack/react-router';
import { Sparkles, Linkedin, Mail, MessageCircle, Workflow } from 'lucide-react';
import { WorkspaceForm } from '@/components/crm/WorkspaceForm';
export const Route = createFileRoute('/_authenticated/onboarding')({
  head: () => ({ meta: [{ title: 'Workspace setup — RevoLogic' }, { name: 'description', content: 'Set your company, outreach goal and ideal buyer profile.' }, { property: 'og:title', content: 'Workspace setup — RevoLogic' }, { property: 'og:description', content: 'Personalize your sales workspace.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' }] }),
  component: Onboarding,
});

const PERKS = [
  { icon: Linkedin, title: 'LinkedIn sequences', text: 'Invites, follow-ups and replies on autopilot.' },
  { icon: Mail, title: 'Email campaigns', text: 'Personalized bulk sends from your own domain.' },
  { icon: MessageCircle, title: 'WhatsApp touches', text: 'Approved templates inside multichannel flows.' },
  { icon: Sparkles, title: 'AI lead finder', text: 'Real buyers of your offer — not competitors.' },
];

function Onboarding() {
  return <div className="mx-auto grid min-h-[calc(100dvh-4rem)] max-w-6xl items-center gap-8 py-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
    <section className="hidden rounded-2xl bg-sidebar p-10 text-sidebar-foreground lg:flex lg:h-full lg:flex-col">
      <div className="flex items-center gap-3 font-display text-xl font-semibold text-sidebar-accent-foreground"><span className="grid size-10 place-items-center rounded-xl bg-primary text-primary-foreground"><Workflow className="size-5" /></span>RevoLogic</div>
      <h1 className="mt-12 font-display text-4xl font-semibold leading-tight text-sidebar-accent-foreground">Your pipeline,<br /><span className="text-primary">on autopilot.</span></h1>
      <p className="mt-4 max-w-sm text-sm text-sidebar-foreground/80">Three quick questions and your workspace is tuned to find, reach and convert the right buyers.</p>
      <ul className="mt-10 space-y-5">{PERKS.map(p => <li key={p.title} className="flex gap-4"><span className="grid size-10 shrink-0 place-items-center rounded-lg bg-sidebar-accent text-primary"><p.icon className="size-5" /></span><div><p className="text-sm font-semibold text-sidebar-accent-foreground">{p.title}</p><p className="text-xs text-sidebar-foreground/70">{p.text}</p></div></li>)}</ul>
      <p className="mt-auto pt-10 text-xs text-sidebar-foreground/60">Takes about 60 seconds · You can change this anytime in Settings</p>
    </section>
    <section className="rounded-2xl border bg-card p-6 shadow-soft sm:p-10">
      <div className="mb-8 lg:hidden"><span className="inline-grid size-10 place-items-center rounded-xl bg-primary text-primary-foreground"><Workflow className="size-5" /></span></div>
      <span className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1 text-xs font-medium text-primary"><Sparkles className="size-3.5" />Welcome aboard</span>
      <h2 className="mt-4 font-display text-2xl font-semibold sm:text-3xl">Let's set up your workspace</h2>
      <p className="mb-8 mt-2 text-sm text-muted-foreground">We'll use this to personalize campaigns, AI drafts and lead discovery.</p>
      <WorkspaceForm wizard />
    </section>
  </div>;
}
