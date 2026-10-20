import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

const tokenSchema = z.string().regex(/^[a-f0-9]{64}$/);
export const Route = createFileRoute('/api/public/email/unsubscribe')({ server: { handlers: {
  GET: async ({ request }) => {
    const parsed = tokenSchema.safeParse(new URL(request.url).searchParams.get('token'));
    if (!parsed.success) return new Response('Invalid unsubscribe link', { status: 400 });
    return new Response(`<!doctype html><html><head><title>Unsubscribe — RevoLogic</title><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><main><h1>Unsubscribe from marketing emails</h1><form method="post"><input type="hidden" name="token" value="${parsed.data}"><button type="submit">Unsubscribe</button></form></main></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
  },
  POST: async ({ request }) => {
    const form = await request.formData();
    const parsed = tokenSchema.safeParse(new URL(request.url).searchParams.get('token') ?? form.get('token'));
    if (!parsed.success) return new Response('Invalid unsubscribe link', { status: 400 });
    const { unsubscribeMarketing } = await import('@/lib/marketing-unsubscribe.server');
    if (!await unsubscribeMarketing(parsed.data)) return new Response('Invalid unsubscribe link', { status: 400 });
    return new Response('You are unsubscribed from marketing emails from this sender.', { headers: { 'Cache-Control': 'no-store' } });
  },
} } });