import type { ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { isUnder, sectionFor } from "@/lib/navigation";

/**
 * Every page starts the same way: title and one primary action on a line, then tabs, then content.
 * Tabs come from the menu definition unless a page passes its own.
 */
export function PageHeader({ title, subtitle, description, children, tabs, counts }: { title: string; subtitle?: ReactNode; description?: string | undefined; children?: ReactNode; tabs?: ReactNode; counts?: Record<string, ReactNode> }) {
  const path = useRouterState({ select: s => s.location.pathname });
  const section = sectionFor(path);
  const navTabs = section && section.tabs.length > 1 && section.tabs.some(t => isUnder(path, t.to)) ? section.tabs : [];
  return (
    <div className="page-heading space-y-4">
      <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0">
          <h1 className="break-words font-semibold leading-tight">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
          {description && <span className="sr-only">{description}</span>}
        </div>
        {children && <div className="flex min-w-0 flex-wrap items-center gap-2 sm:justify-end">{children}</div>}
      </div>
      {tabs ?? (navTabs.length > 0 && <nav aria-label={`${section?.label} pages`} className="page-tabs">
        {navTabs.map(t => <Link key={t.to} to={t.to} preload="intent" aria-current={isUnder(path, t.to) ? 'page' : undefined}>{t.label}{counts?.[t.to] != null && <span className="page-tab-count">{counts[t.to]}</span>}</Link>)}
      </nav>)}
    </div>
  );
}

/** Rounded filter chip with an optional count, used for the one row of filters a screen has. */
export function FilterChip({ active, onClick, children, count }: { active: boolean; onClick: () => void; children: ReactNode; count?: number | undefined }) {
  return <button type="button" aria-pressed={active} onClick={onClick} className="filter-chip">{children}{count !== undefined && <span className="filter-chip-count">{count}</span>}</button>;
}
