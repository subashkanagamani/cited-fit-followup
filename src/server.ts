import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const handler = await getServerEntry();
      // The scheduler hangs up after a few seconds; finish scheduled jobs in the background so a
      // hang-up can't cut a send off between delivery and bookkeeping (which strands leads as failed).
      // On the hosted runtime the platform passes only the request; it carries waitUntil itself.
      const reqWait = (request as Request & { waitUntil?: (p: Promise<unknown>) => void }).waitUntil;
      const ctxWait = (ctx as { waitUntil?: (p: Promise<unknown>) => void } | null)?.waitUntil;
      const waitUntil = reqWait ?? (ctxWait ? ctxWait.bind(ctx) : undefined);
      const path = new URL(request.url).pathname;
      const scheduled = [
        "/api/public/hooks/linkedin-runner",
        "/api/public/jobs/linkedin-acceptances",
        "/api/public/jobs/email-sequences",
        "/api/public/jobs/workspace-reports",
        "/api/public/jobs/lead-research",
        "/api/public/jobs/people-sync",
      ];
      if (waitUntil && request.method === "POST" && scheduled.includes(path)) {
        const raw = await request.arrayBuffer();
        // Browser-started research (with a jobId) streams progress, so it keeps the normal response.
        const browserResearch = path === "/api/public/jobs/lead-research" && /"jobId"/.test(new TextDecoder().decode(raw));
        const detached = new Request(request.url, { method: "POST", headers: request.headers, body: raw });
        if (browserResearch) return await normalizeCatastrophicSsrResponse(await handler.fetch(detached, env, ctx));
        waitUntil(Promise.resolve(handler.fetch(detached, env, ctx)).catch((e) => console.error(e)));
        return new Response(JSON.stringify({ accepted: true }), { status: 202, headers: { "content-type": "application/json" } });
      }
      // Meta wants its webhook answered within a few seconds; storing the message, automatic replies and the AI
      // assistant (several seconds) finish in the background. Duplicate deliveries are ignored by message id.
      if (waitUntil && request.method === "POST" && path === "/api/public/whatsapp/webhook") {
        const raw = await request.arrayBuffer();
        const detached = new Request(request.url, { method: "POST", headers: request.headers, body: raw });
        waitUntil(Promise.resolve(handler.fetch(detached, env, ctx)).then(async (r) => { if (!r.ok) console.error("WhatsApp webhook", r.status, (await r.text()).slice(0, 300)); }).catch((e) => console.error(e)));
        return new Response("ok", { status: 200 });
      }
      const response = await handler.fetch(request, env, ctx);
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
