import type { ReactNode } from "react";

export function PageHeader({ title, description, children }: { title: string; description?: string | undefined; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-6">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold">{title}</h1>
        {description && <span className="sr-only">{description}</span>}
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}
