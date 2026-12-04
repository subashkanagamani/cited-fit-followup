import { STAGE_LABEL, type Stage } from '@/lib/prospect-stage';
import { cn } from '@/lib/utils';

const TONE: Record<Stage, string> = {
  not_contacted: 'bg-transparent px-0 font-normal text-muted-foreground',
  contacted: 'bg-muted text-foreground',
  connected: 'bg-[color-mix(in_oklab,var(--chart-1)_16%,white)] text-secondary-foreground',
  replied: 'bg-accent text-primary',
  interested: 'bg-success-soft text-success',
  meeting: 'bg-primary text-primary-foreground',
  won: 'bg-success text-primary-foreground',
  lost: 'bg-muted text-muted-foreground',
};

export function StageBadge({ stage, small }: { stage: Stage; small?: boolean }) {
  return <span className={cn('inline-flex shrink-0 items-center rounded-md font-semibold', small ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-[13px]', TONE[stage])}>{STAGE_LABEL[stage]}</span>;
}
