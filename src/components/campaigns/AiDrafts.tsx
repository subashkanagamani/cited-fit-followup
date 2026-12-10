import { Link } from '@tanstack/react-router';
import { Linkedin, Loader2, Mail } from 'lucide-react';
import { stageLabel, useAiDrafts } from '@/lib/ai-campaigns';
import { shortWhen } from '@/lib/dates';
import { cn } from '@/lib/utils';

/** AI campaigns that are still researching or waiting for review; launched ones join the campaign table below. */
export function AiDrafts() {
  const { data: drafts = [], isPending, error } = useAiDrafts();
  if (error) return <p role="alert" className="text-sm text-destructive">{(error as Error).message}</p>;
  if (isPending) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading AI campaigns…</p>;
  if (!drafts.length) return null;
  return (
    <section aria-labelledby="ai-drafts" className="surface">
      <h2 id="ai-drafts" className="border-b px-5 py-3 text-sm font-semibold">Being drafted <span className="ml-1 font-normal text-muted-foreground">· not sending yet</span></h2>
      <ul className="divide-y">
        {drafts.map(d => {
          const Icon = d.channel === 'linkedin' ? Linkedin : Mail;
          const pct = d.total ? Math.round((100 * d.done) / d.total) : 0;
          return (
            <li key={d.id}>
              <Link to="/ai-outreach" search={{ job: d.id }} className="flex flex-wrap items-center gap-x-5 gap-y-2 px-5 py-4 hover:bg-accent/40">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-primary"><Icon className="size-4" aria-label={d.channel === 'linkedin' ? 'LinkedIn' : 'Email'} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">{d.name}</span>
                  <span className="block truncate text-[13px] text-muted-foreground">{d.channel === 'linkedin' ? 'LinkedIn' : 'Email'} · {d.total} leads · started {shortWhen(d.createdAt)}</span>
                </span>
                <span className="w-56 max-w-full">
                  <span className="block h-1.5 rounded-full bg-muted"><span className="block h-full rounded-full bg-primary" style={{ width: `${Math.max(2, pct)}%` }} /></span>
                  <span className="mt-1.5 block text-[13px] text-muted-foreground">{d.done} of {d.total} researched · {d.approved} approved{d.setAside ? ` · ${d.setAside} set aside` : ''}</span>
                </span>
                <span className={cn('rounded-full px-2.5 py-1 text-[13px] font-semibold', d.stage === 'review' ? 'bg-warning-soft text-foreground' : d.stage === 'researching' ? 'bg-accent text-primary' : 'bg-muted text-foreground')}>{stageLabel[d.stage]}</span>
                <span className="text-sm font-semibold text-primary">{d.stage === 'review' ? 'Review →' : 'Open →'}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
