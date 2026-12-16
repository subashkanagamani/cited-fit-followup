/*
 * The one layout every Settings page uses, so they all read the same way:
 *   SettingsPage    — title, one short line, optional actions; same width on every page.
 *   SettingsSection — a bordered block with a header row (title, short hint, actions) and a body.
 *   SettingsRow     — label + hint on the left, the control on the right (stacked on small screens).
 * Keep copy short: a title says what it is, a hint says what changes. No marketing lines, icon tiles or numbered steps.
 */
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function SettingsPage({ title, description, actions, tabs, children, wide }: { title: string; description?: ReactNode; actions?: ReactNode; tabs?: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <div className={cn('settings-page', wide && 'is-wide')}>
      <header className="settings-page-head">
        <div className="min-w-0 flex-1">
          <h1>{title}</h1>
          {description && <p>{description}</p>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </header>
      {tabs}
      <div className="space-y-6">{children}</div>
    </div>
  );
}

export function SettingsSection({ title, description, actions, children, footer, flush }: { title?: ReactNode; description?: ReactNode; actions?: ReactNode; children?: ReactNode; footer?: ReactNode; flush?: boolean }) {
  return (
    <section className="settings-section">
      {(title || actions) && <div className="settings-section-head">
        <div className="min-w-0 flex-1">{title && <h2>{title}</h2>}{description && <p>{description}</p>}</div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>}
      {children != null && <div className={cn(!flush && 'settings-section-body')}>{children}</div>}
      {footer && <div className="settings-section-foot">{footer}</div>}
    </section>
  );
}

export function SettingsRow({ label, hint, children, htmlFor }: { label: ReactNode; hint?: ReactNode; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="settings-row">
      <div className="min-w-0">{htmlFor ? <label htmlFor={htmlFor} className="settings-row-label">{label}</label> : <p className="settings-row-label">{label}</p>}{hint && <p className="settings-row-hint">{hint}</p>}</div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** Small status dot + text, the only status style Settings uses. */
export function StatusText({ ok, children, tone }: { ok?: boolean; tone?: 'ok' | 'warn' | 'off'; children: ReactNode }) {
  const t = tone ?? (ok ? 'ok' : 'off');
  return <span className={cn('inline-flex items-center gap-1.5 text-sm', t === 'ok' ? 'text-success' : t === 'warn' ? 'text-destructive' : 'text-muted-foreground')}><span className={cn('size-1.5 rounded-full', t === 'ok' ? 'bg-success' : t === 'warn' ? 'bg-destructive' : 'bg-muted-foreground/60')} />{children}</span>;
}
