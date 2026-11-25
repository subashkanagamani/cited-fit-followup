import { PUBLIC_APP_URL } from './public-url';
import { createHash, randomBytes } from 'node:crypto';

export const hashUnsubscribeToken = (token: string) => createHash('sha256').update(token).digest('hex');

export async function prepareMarketingEmail(recipientId: string, html: string) {
  const token = randomBytes(32).toString('hex');
  const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
  const { error } = await db.from('campaign_recipients').update({ unsubscribe_token_hash: hashUnsubscribeToken(token) }).eq('id', recipientId);
  if (error) throw error;
  const url = `${PUBLIC_APP_URL}/api/public/email/unsubscribe?token=${token}`;
  const content = html.replace(/mailto:unsubscribe@example\.com|\{\{\s*unsubscribe_url\s*\}\}/g, url);
  const footer = `<p style="text-align:center"><a href="${url}">Unsubscribe</a></p>`;
  return { html: /<\/body>/i.test(content) ? content.replace(/<\/body>/i, `${footer}</body>`) : content + footer,
    headers: { 'List-Unsubscribe': `<${url}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } };
}

export async function unsubscribeMarketing(token: string) {
  const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
  const { data, error } = await db.rpc('unsubscribe_marketing_recipient', { _hash: hashUnsubscribeToken(token) });
  if (error) throw error;
  return data === true;
}