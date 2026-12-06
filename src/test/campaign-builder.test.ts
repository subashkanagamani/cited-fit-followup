import { describe, expect, it } from 'vitest';
import { builderChecks, isWritten, stepDays } from '@/lib/campaign-steps';
import { personalizeMessage } from '@/lib/linkedin-rules';
import { mergeInbox, needsReply } from '@/lib/unified-inbox';

describe('campaign writing checks', () => {
  it('does not treat the initial greeting as a written step', () => {
    expect(isWritten({a:'send_message',d:0,m:'Hi {{first_name}}, '})).toBe(false);
    expect(isWritten({a:'send_message',d:0,m:'Hi {{first_name}}, may we connect?'})).toBe(true);
  });
  it('requires a subject and body for an email', () => {
    expect(isWritten({a:'send_email',d:0,m:'Just a subject'})).toBe(false);
    expect(isWritten({a:'send_email',d:0,m:'A subject\nA body'})).toBe(true);
  });
  it('flags a note that exceeds 300 characters after personalisation', () => {
    const checks = builderChecks([{a:'send_invitation',d:0,m:`${'x'.repeat(295)}{{first_name}}`}],[{first_name:'Alexander'}]);
    expect(checks.some(c => !c.ok && c.text.includes('300-character'))).toBe(true);
  });
  it('has the same company fallback in previews and the sender', () => {
    expect(personalizeMessage('Hi {{first_name}}, how is {{company}}?',{first_name:'Mira',companies:{name:'Acme'}})).toBe('Hi Mira, how is Acme?');
    expect(personalizeMessage('{{company}}',null)).toBe('your company');
  });
  it('uses accumulated delays for Day 1, Day 3 and Day 6', () => {
    expect(stepDays([{a:'view_profile',d:0,m:''},{a:'send_message',d:2,m:'a'},{a:'send_email',d:3,m:'b'}])).toEqual([1,3,6]);
  });
  it('does not allow free text to count as a WhatsApp approved-template definition', () => {
    expect(isWritten({a:'send_whatsapp',d:0,m:'An arbitrary sales reply'})).toBe(false);
    expect(isWritten({a:'send_whatsapp',d:0,m:'approved_template|en\nMira'})).toBe(true);
  });
});
describe('WhatsApp outcomes and needs-reply', () => {
  const base = { address:'1234567890',contact_id:'p',body:'Can we talk?',direction:'inbound',created_at:'2026-12-05T09:00:00Z',name:'Mira' };
  it('a reviewed meeting is handled and hot', () => {
    const item=mergeInbox({linkedin:[],email:[],whatsapp:[{...base,classification:'booked'}]})[0];
    if (!item) throw new Error('Expected a conversation');
    expect(needsReply(item)).toBe(false);expect(item.hot).toBe(true);
  });
  it('a newer unreviewed inbound reply needs an answer again', () => {
    const item=mergeInbox({linkedin:[],email:[],whatsapp:[{...base,classification:'booked'},{...base,created_at:'2026-12-05T10:00:00Z',classification:null}]})[0];
    if (!item) throw new Error('Expected a conversation');
    expect(needsReply(item)).toBe(true);
  });
});
