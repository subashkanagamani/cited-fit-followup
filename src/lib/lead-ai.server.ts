import { createOpenAI } from '@ai-sdk/openai';
import { streamText, Output } from 'ai';
import type { z } from 'zod';
import { createLovableAiGatewayRunIdFetch } from './ai/run-id.server.ts';

/** One structured AI call through the Lovable AI Gateway; streams server-side, returns the final object. */
export async function structuredAi<T>(system: string, prompt: string, schema: z.ZodType<T>): Promise<T> {
  const key = process.env['LOVABLE_API_KEY'];
  if (!key) throw new Error('AI configuration is missing');
  const run = createLovableAiGatewayRunIdFetch();
  const provider = createOpenAI({
    apiKey: key, baseURL: 'https://ai.gateway.lovable.dev/v1',
    headers: { 'Lovable-API-Key': key, 'X-Lovable-AIG-SDK': 'vercel-ai-sdk' },
    fetch: async (input, init) => {
      const res = await run.fetch(input, init);
      if (!res.ok) {
        const body = await res.text(); console.error(`AI failed [${res.status}]: ${body}`);
        let msg = 'AI request failed'; try { msg = JSON.parse(body).message ?? msg; } catch { /* plain */ }
        throw new Error(res.status === 402 ? `AI credits ran out: ${msg}` : res.status === 429 ? 'AI is busy, try again in a minute' : `[${res.status}] ${msg}`);
      }
      return res;
    },
  });
  const result = streamText({
    model: provider.responses('openai/gpt-6-astra'), maxRetries: 0, system,
    messages: [{ role: 'user', content: prompt }],
    output: Output.object({ schema }),
    providerOptions: { openai: { forceReasoning: true, reasoningEffort: 'low', reasoningSummary: 'auto', store: false, include: ['reasoning.encrypted_content'] } },
  });
  const out = await result.output;
  if (!out) throw new Error('AI returned no result');
  return out as T;
}
