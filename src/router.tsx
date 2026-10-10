import { QueryClient } from "@tanstack/react-query";
import { createRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { useEffect } from "react";

const CHUNK_ERR = /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i;

function RouteError({ error, reset }: ErrorComponentProps) {
  const isChunk = CHUNK_ERR.test(String((error as Error)?.message ?? error));
  useEffect(() => {
    if (!isChunk) return;
    const last = Number(sessionStorage.getItem("chunk-reload-at") || 0);
    if (Date.now() - last > 10_000) {
      sessionStorage.setItem("chunk-reload-at", String(Date.now()));
      window.location.reload();
    }
  }, [isChunk]);
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="text-lg font-semibold text-foreground">{isChunk ? "A new version is available" : "Something went wrong"}</p>
      <p className="text-sm text-muted-foreground">{isChunk ? "Reloading to get the latest version…" : String((error as Error)?.message ?? "")}</p>
      <button className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground" onClick={() => (isChunk ? window.location.reload() : reset())}>
        {isChunk ? "Reload now" : "Try again"}
      </button>
    </div>
  );
}
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: 30_000, gcTime: 10 * 60_000, refetchOnWindowFocus: false } },
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreload: "intent",
    defaultPendingMs: 150,
    defaultPendingMinMs: 0,
    defaultPreloadStaleTime: 30000,
    defaultErrorComponent: RouteError,
  });

  return router;
};
