import { beforeEach, describe, expect, it, vi } from 'vitest';
const gateway = vi.hoisted(() => vi.fn());
vi.mock('@/lib/secure-box.server', () => ({ open: vi.fn(async () => ({ kind: 'oauth', key: 'isolated-test-key' })) }));
vi.mock('@/integrations/lovable/appUserConnector', () => ({ callAsAppUser: gateway, appUserReconnectRequired: vi.fn(async () => false) }));
import { readMailboxThread, replyToMailboxThread } from '@/lib/mail-senders.server';
const mailbox = { provider: 'GOOGLE', email: 'sender@example.invalid', name: 'Sender', secret_ciphertext: 'fixture' };
describe('direct provider thread adapters (no external calls)', () => {
  beforeEach(() => gateway.mockReset());
  it('reads Gmail message text and actual sender from the saved thread only', async () => {
    gateway.mockResolvedValue(new Response(JSON.stringify({ messages: [{ id: 'inbound-1', internalDate: String(Date.parse('2026-11-25T03:00:00Z')), payload: { mimeType: 'text/plain', headers: [{ name: 'From', value: 'Buyer <buyer@example.invalid>' }, { name: 'Subject', value: 'Pilot questions' }, { name: 'Message-ID', value: '<inbound@example.invalid>' }], body: { data: btoa('Please send the details').replace(/=/g,'') } } }] }), { status: 200 }));
    const rows = await readMailboxThread(mailbox, '{"tid":"saved-thread"}');
    expect(rows[0]).toMatchObject({ providerId: 'inbound-1', from: 'buyer@example.invalid', inbound: true, body: 'Please send the details', messageId: '<inbound@example.invalid>' });
    expect(gateway.mock.calls[0]?.[0]?.path).toBe('/gmail/v1/users/me/threads/saved-thread?format=full');
  });
  it('replies in the Gmail thread with the original inbound Message-ID', async () => {
    gateway.mockResolvedValue(new Response(JSON.stringify({ threadId: 'saved-thread' }), { status: 200 }));
    await replyToMailboxThread(mailbox, 'inbound-1', {email:'buyer@example.invalid',name:'Buyer'}, 'Re: Pilot questions', 'Approved answer', '{"tid":"saved-thread","mid":"<inbound@example.invalid>"}');
    const input = gateway.mock.calls[0]?.[0];
    const payload = JSON.parse(input?.init?.body ?? '{}');
    expect(payload.threadId).toBe('saved-thread');
    const raw=String(payload.raw).replace(/-/g,'+').replace(/_/g,'/');
    expect(atob(raw.padEnd(Math.ceil(raw.length/4)*4,'='))).toContain('In-Reply-To: <inbound@example.invalid>');
  });
  it('replies to the actual inbound Outlook message rather than the most recent sent message', async () => {
    gateway.mockResolvedValue(new Response(null, { status: 202 }));
    await replyToMailboxThread({...mailbox,provider:'OUTLOOK'},'inbound-outlook-7',{email:'buyer@example.invalid',name:'Buyer'},'Re: Pilot','Approved answer','{"tid":"conversation-7"}');
    const input=gateway.mock.calls[0]?.[0];
    expect(input?.path).toBe('/me/messages/inbound-outlook-7/reply');
    expect(JSON.parse(input?.init?.body ?? '{}')).toEqual({message:{body:{contentType:'HTML',content:'Approved answer'}}});
  });
});