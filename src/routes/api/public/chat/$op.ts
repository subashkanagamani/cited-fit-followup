import { createFileRoute } from '@tanstack/react-router';
import { PUBLIC_APP_URL } from '@/lib/public-url';

/*
 * Public website-chat endpoints used by the embeddable widget (no login; the widget key identifies the workspace):
 *   GET  widget   the widget script          GET  config  greeting, colours, fields
 *   POST message  visitor message / lead / handoff request → bot reply
 *   GET  poll     new messages (team replies)  GET  demo    a preview page with the widget installed
 * Conversations are bound to a random visitor secret (only its hash is stored). Visitor text is untrusted.
 */
const OWN_HOST = new URL(PUBLIC_APP_URL).hostname;
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

type Msg = { id: number; role: string; content: string; meta: Record<string, unknown>; created_at: string };
const out = (m: Msg) => ({ id: m.id, role: m.role, content: m.content, meta: m.meta ?? {}, at: m.created_at });

async function loadWidget(key: string) {
  if (!/^[a-f0-9]{16,64}$/.test(key)) return null;
  const { db } = await import('@/lib/chat-bot.server');
  const d = await db();
  const { data } = await d.from('chat_widgets').select('*').eq('public_key', key).maybeSingle();
  return data as import('@/lib/chat-bot.server').Widget | null;
}

function visitorIp(request: Request) {
  return (request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for')?.split(',')[0] || '').trim();
}

/** Preview (settings page / demo page) may use a switched-off bot; real sites need it switched on. */
function usable(w: { enabled: boolean }, request: Request, preview: boolean) {
  if (w.enabled) return true;
  if (!preview) return false;
  const origin = request.headers.get('origin') ?? request.headers.get('referer') ?? '';
  try { return new URL(origin).hostname === OWN_HOST; } catch { return false; }
}

export const Route = createFileRoute('/api/public/chat/$op')({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: cors }),

      GET: async ({ request, params }) => {
        const url = new URL(request.url);
        const key = str(url.searchParams.get('key'), 64);
        if (params.op === 'widget') {
          const { widgetScript } = await import('@/lib/chat-widget-script');
          return new Response(widgetScript(PUBLIC_APP_URL), { headers: { ...cors, 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=300' } });
        }
        if (params.op === 'demo') {
          const w = await loadWidget(key);
          const safeKey = w ? w.public_key : '';
          const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Chat preview</title>
<style>body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f6f7fb;color:#1f2430}main{max-width:760px;margin:0 auto;padding:56px 24px}h1{font-size:28px;margin:0 0 8px}p{color:#5b6070;line-height:1.6}.card{background:#fff;border:1px solid #e6e8ef;border-radius:14px;padding:20px;margin-top:24px}</style></head>
<body><main><h1>${w ? (w.company_name || 'Your website').replace(/[<>&"]/g, '') : 'Chat not found'}</h1><p>This is a preview page. The chat button in the corner works exactly like it will on your website${w && !w.enabled ? ' (your chatbot is switched off, so only this preview can use it)' : ''}.</p>
<div class="card"><p>Try asking about your products, pricing or how to get started. Ask for a person to test the handoff to your team.</p></div></main>
${w ? `<script src="${PUBLIC_APP_URL}/api/public/chat/widget" data-key="${safeKey}" data-preview="1" data-open="1" async></script>` : ''}</body></html>`;
          return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
        }
        const w = await loadWidget(key);
        const preview = url.searchParams.get('preview') === '1';
        if (!w || !usable(w, request, preview)) return json({ error: 'unavailable' }, 404);
        const { originAllowed, handoffOpen, LEAD_LABEL, db, sha256 } = await import('@/lib/chat-bot.server');
        if (!preview && !originAllowed(w, request.headers.get('origin'), OWN_HOST)) return json({ error: 'This website is not allowed to use this chat.' }, 403);

        if (params.op === 'config') {
          return json({
            botName: w.bot_name, company: w.company_name, greeting: w.greeting, suggestions: (w.suggestions ?? []).slice(0, 4), color: /^#[0-9a-f]{6}$/i.test(w.color) ? w.color : '#7c3aed',
            accent: /^#[0-9a-f]{6}$/i.test(w.accent_color ?? '') ? w.accent_color : null,
            avatar: w.avatar_url ?? null,
            autoOpen: w.auto_open_seconds ?? 5,
            position: w.position, captureMode: w.capture_mode, leadFields: (w.lead_fields ?? []).map(f => ({ key: f, label: LEAD_LABEL[f] ?? f })), branding: w.show_branding,
            online: handoffOpen(w), handoff: w.handoff_enabled,
          });
        }
        if (params.op === 'poll') {
          const cid = str(url.searchParams.get('cid'), 40), token = str(url.searchParams.get('token'), 80), after = Number(url.searchParams.get('after') ?? 0) || 0;
          const d = await db();
          const { data: conv } = await d.from('chat_conversations').select('id,status,token_hash,widget_id').eq('id', cid).maybeSingle();
          if (!conv || conv.widget_id !== w.id || conv.token_hash !== await sha256(token)) return json({ error: 'not found' }, 404);
          const { data: msgs } = await d.from('chat_messages').select('id,role,content,meta,created_at').eq('conversation_id', cid).gt('id', after).order('id').limit(50);
          return json({ status: conv.status, messages: ((msgs ?? []) as Msg[]).map(out) });
        }
        return json({ error: 'not found' }, 404);
      },

      POST: async ({ request, params }) => {
        if (params.op !== 'message') return json({ error: 'not found' }, 404);
        let body: Record<string, unknown>;
        try { body = await request.json() as Record<string, unknown>; } catch { return json({ error: 'bad request' }, 400); }
        const preview = body['preview'] === true;
        const w = await loadWidget(str(body['key'], 64));
        if (!w || !usable(w, request, preview)) return json({ error: 'unavailable' }, 404);
        const bot = await import('@/lib/chat-bot.server');
        if (!preview && !bot.originAllowed(w, request.headers.get('origin'), OWN_HOST)) return json({ error: 'This website is not allowed to use this chat.' }, 403);
        const d = await bot.db();
        const event = (['message', 'lead', 'handoff'] as const).find(e => e === body['event']) ?? 'message';
        const text = str(body['text'], 1000).trim();
        if (event === 'message' && !text) return json({ error: 'empty message' }, 400);

        // Rate limits: 40 visitor messages per 10 minutes per address, 150 per conversation.
        const ip = await bot.sha256(`${visitorIp(request)}|${w.workspace_id}`);
        const { data: recentConvs } = await d.from('chat_conversations').select('id').eq('ip_hash', ip).gte('created_at', new Date(Date.now() - 86400000).toISOString()).limit(50);
        const ids = ((recentConvs ?? []) as { id: string }[]).map(c => c.id);
        if (ids.length >= 30) return json({ error: 'Too many conversations. Please try again later.' }, 429);
        if (ids.length) {
          const { count } = await d.from('chat_messages').select('id', { count: 'exact', head: true }).in('conversation_id', ids).eq('role', 'visitor').gte('created_at', new Date(Date.now() - 600000).toISOString());
          if ((count ?? 0) >= 40) return json({ error: 'You are sending messages too quickly. Please wait a moment.' }, 429);
        }

        // Conversation: resume with its secret, or start a new one.
        let conv: { id: string; workspace_id: string; status: string; contact_id: string | null; lead: Record<string, unknown>; qualified: boolean | null; page_url: string | null; utm: Record<string, unknown>; meeting_offered_at: string | null; team_unread: number } | null = null;
        let token = str(body['token'], 80);
        const cid = str(body['cid'], 40);
        if (cid && token) {
          const { data } = await d.from('chat_conversations').select('*').eq('id', cid).maybeSingle();
          if (data && data.widget_id === w.id && data.token_hash === await bot.sha256(token)) conv = data;
        }
        let isNew = false;
        if (!conv) {
          token = crypto.randomUUID() + crypto.randomUUID().slice(0, 8);
          const utmIn = (body['utm'] && typeof body['utm'] === 'object' ? body['utm'] : {}) as Record<string, unknown>;
          const utm = Object.fromEntries(Object.entries(utmIn).filter(([k]) => /^utm_(source|medium|campaign|term|content)$/.test(k)).map(([k, v]) => [k, str(v, 200)]));
          const page = str(body['page'], 1000);
          const { data, error } = await d.from('chat_conversations').insert({
            workspace_id: w.workspace_id, widget_id: w.id, visitor_id: str(body['visitor'], 64) || crypto.randomUUID(), token_hash: await bot.sha256(token),
            page_url: /^https?:\/\//.test(page) ? page : null, referrer: str(body['referrer'], 1000) || null, utm, user_agent: (request.headers.get('user-agent') ?? '').slice(0, 400), ip_hash: ip,
          }).select('*').single();
          if (error) return json({ error: 'Could not start the chat.' }, 500);
          conv = data; isNew = true;
        }
        const c = conv!;
        const added: Msg[] = [];
        const say = async (role: 'visitor' | 'bot' | 'system', content: string, meta: Record<string, unknown> = {}) => {
          const { data } = await d.from('chat_messages').insert({ conversation_id: c.id, workspace_id: c.workspace_id, role, content: content.slice(0, 4000), meta }).select('id,role,content,meta,created_at').single();
          if (data) added.push(data as Msg);
        };
        // The greeting is stored as the first bot message so the team sees the whole conversation.
        if (isNew && w.greeting) await say('bot', w.greeting, { greeting: true });
        const online = bot.handoffOpen(w);
        const missingFields = () => (w.lead_fields ?? []).filter(f => !c.lead[f]).slice(0, 4);
        const bookingAllowed = () => !!w.booking_url && w.booking_rule !== 'off' && (w.booking_rule === 'interested' ? !!c.lead['_interested'] || c.qualified === true : c.qualified === true);
        const notify = (title: string, message: string, key: string) => d.from('workspace_notifications').insert({ workspace_id: c.workspace_id, event_key: key, kind: 'website_chat', title, message }).then(() => null, () => null);
        const requestHuman = async () => {
          if (online) {
            await d.from('chat_conversations').update({ status: 'waiting' }).eq('id', c.id);
            c.status = 'waiting';
            await say('system', 'Connecting you with someone from the team. They’ll reply right here.');
            await notify('Website visitor wants to talk', `${(c.lead['name'] as string) || 'A visitor'} is waiting in website chat.`, `chat-handoff:${c.id}:${Date.now() / 600000 | 0}`);
          } else {
            await say('bot', w.offline_message, missingFields().length && w.capture_mode !== 'never' ? { form: missingFields() } : {});
          }
        };

        if (event === 'lead') {
          const lead = bot.cleanLead((body['lead'] ?? {}) as Record<string, string>);
          if (!lead['email'] && !lead['phone']) return json({ error: 'Please enter a valid email address.' }, 400);
          c.lead = { ...c.lead, ...lead };
          await d.from('chat_conversations').update({ lead: c.lead, last_message_at: new Date().toISOString(), team_unread: c.team_unread + 1 }).eq('id', c.id);
          await say('visitor', Object.entries(lead).map(([k, v]) => `${bot.LEAD_LABEL[k] ?? k}: ${v}`).join('\n'), { lead_form: true });
          await bot.upsertLeadContact(c, w);
          const first = String(lead['name'] ?? c.lead['name'] ?? '').split(' ')[0];
          if (c.status === 'bot') await say('bot', `Thanks${first ? `, ${first}` : ''}! We’ve got your details.${bookingAllowed() ? ' You can also pick a time to talk below.' : ' Is there anything else I can help with?'}`, bookingAllowed() ? { booking: w.booking_url } : {});
          else await say('system', 'Thanks! The team will reply here.');
        } else if (event === 'handoff') {
          if (c.status === 'bot' || c.status === 'closed') await requestHuman();
        } else {
          await say('visitor', text);
          const reopen = c.status === 'closed';
          await d.from('chat_conversations').update({ last_message_at: new Date().toISOString(), team_unread: c.team_unread + 1, ...(reopen ? { status: 'bot' } : {}) }).eq('id', c.id);
          if (reopen) c.status = 'bot';
          if (c.status === 'bot') {
            const monthStart = new Date(); monthStart.setUTCDate(1); monthStart.setUTCHours(0, 0, 0, 0);
            const { count: used } = await d.from('chat_messages').select('id', { count: 'exact', head: true }).eq('workspace_id', c.workspace_id).eq('role', 'bot').gte('created_at', monthStart.toISOString());
            const { count: convCount } = await d.from('chat_messages').select('id', { count: 'exact', head: true }).eq('conversation_id', c.id).eq('role', 'visitor');
            if ((used ?? 0) >= w.monthly_ai_cap || (convCount ?? 0) > 150) {
              await requestHuman();
            } else {
              const { data: hist } = await d.from('chat_messages').select('role,content').eq('conversation_id', c.id).in('role', ['visitor', 'bot', 'agent']).order('id', { ascending: false }).limit(16);
              const history = ((hist ?? []) as { role: string; content: string }[]).reverse();
              const lastVisitor = history.filter(h => h.role === 'visitor').slice(-2).map(h => h.content).join(' ');
              try {
                const knowledge = await bot.retrieve(c.workspace_id, lastVisitor || text);
                const r = await bot.aiReply(w, history, knowledge, c.lead, { handoffOpen: online, page: c.page_url });
                const lead = bot.cleanLead(r.lead);
                const answers = Object.fromEntries(r.answers.filter(a => (w.qualify ?? []).some(q => q.key === a.key) && a.value.trim()).map(a => [`q_${a.key}`, a.value.trim().slice(0, 300)]));
                c.lead = { ...c.lead, ...lead, ...answers, ...(r.interested ? { _interested: true } : {}) };
                const qualified = r.qualified === 'yes' ? true : r.qualified === 'no' ? false : c.qualified;
                c.qualified = qualified;
                const sources = [...new Map(r.sources.map(n => knowledge[n - 1]).filter((k): k is NonNullable<typeof k> => !!k?.url).map(k => [k.url!, { url: k.url!, title: (k.title || k.url!).slice(0, 120) }])).values()].slice(0, 3);
                const meta: Record<string, unknown> = sources.length ? { sources } : {};
                let wantHuman = false;
                if (r.action === 'collect_lead' && w.capture_mode !== 'never' && missingFields().length) meta['form'] = missingFields();
                if ((r.action === 'offer_meeting' || (r.interested && !c.meeting_offered_at)) && bookingAllowed()) { meta['booking'] = w.booking_url; c.meeting_offered_at = new Date().toISOString(); }
                if (r.action === 'handoff') wantHuman = true;
                await d.from('chat_conversations').update({ lead: c.lead, qualified, ...(meta['booking'] ? { meeting_offered_at: c.meeting_offered_at } : {}) }).eq('id', c.id);
                await say('bot', r.reply, meta);
                if (Object.keys(lead).length) await bot.upsertLeadContact(c, w);
                if (wantHuman) await requestHuman();
              } catch (e) {
                console.error('chat reply failed', e);
                await say('bot', 'Sorry, I couldn’t answer that just now.', {});
                await requestHuman();
              }
            }
          }
        }
        return json({ cid: c.id, ...(isNew ? { token } : {}), status: c.status, messages: added.map(out) });
      },
    },
  },
});
