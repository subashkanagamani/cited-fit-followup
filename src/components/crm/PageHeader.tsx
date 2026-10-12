import type { ReactNode } from "react";

export function PageHeader({ title, description, children }: { title: string; description?: string | undefined; children?: ReactNode }) {
  return (
    <div className="grid grid-cols-1 items-center gap-4 border-b pb-5 xl:grid-cols-[minmax(0,1fr)_auto]">
      <div className="min-w-0">
        <h1 className="break-words text-2xl font-semibold leading-tight">{title}</h1>
        {description && <span className="sr-only">{description}</span>}
      </div>
      <div className="flex min-w-0 flex-wrap gap-2 sm:justify-end">{children}</div>
    </div>
  );
}
