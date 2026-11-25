import { beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ reserve:vi.fn(),send:vi.fn(),whatsapp:vi.fn(),single:vi.fn() }));
vi.mock('@/lib/cost-controls.server', () => ({ reserveCost:mocks.reserve }));
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin:{ from:(table: string) => table === 'linkedin_campaigns' ? { select:() => ({ eq:() => ({ eq:() => ({ single:mocks.single }) }) }) } : { insert:() => ({ select:() => ({ single:async () => ({ data:{ id:'recipient' },error:null }) }) }),update:() => ({ eq:async () => ({ error:null }) }) } } }));
vi.mock('@/lib/providers.server', () => ({ loadIntegration:async (provider: string) => provider === 'resend' ? { config:{ from_email:'sender@example.invalid' },secret:{ api_key:'test' } } : { config:{ phone_number_id:'123',business_account_id:'456' },secret:{ access_token:'test' } },resendSend:mocks.send,waSendTemplate:mocks.whatsapp,waTemplates:async () => [{ name:'hello',language:'en',status:'APPROVED',body:'Hello' }] }));
vi.mock('@/lib/marketing-unsubscribe.server', () => ({ prepareMarketingEmail:async () => ({ html:'Approved',headers:{} }) }));
import { sendOutreachChannel } from '@/lib/outreach-channels.server';
beforeEach(() => { vi.clearAllMocks();mocks.single.mockResolvedValue({ data:{ project_id:'project-a' },error:null });mocks.reserve.mockResolvedValue('reservation');mocks.send.mockResolvedValue('email-receipt');mocks.whatsapp.mockResolvedValue('whatsapp-receipt'); });
it('reserves email cost once at the auxiliary step with the stable task key',async () => {
  await sendOutreachChannel('send_email','Hello\nApproved body',{ id:'contact',email:'lead@example.invalid',email_opt_in:true },'workspace-a','campaign-a','task-1');
  expect(mocks.reserve).toHaveBeenCalledExactlyOnceWith({ workspace:'workspace-a',project:'project-a',campaign:'campaign-a',category:'email',key:'auxiliary-channel:task-1' });
  expect(mocks.reserve.mock.invocationCallOrder[0]).toBeLessThan(mocks.send.mock.invocationCallOrder[0] ?? 0);
});
it('blocks WhatsApp dispatch when the monetary reservation fails',async () => {
  mocks.reserve.mockRejectedValue(new Error('Budget exceeded'));
  await expect(sendOutreachChannel('send_whatsapp','hello|en',{ mobile:'+919999999999',whatsapp_opt_in:true },'workspace-a','campaign-a','task-2')).rejects.toThrow('Budget exceeded');
  expect(mocks.whatsapp).not.toHaveBeenCalled();
});
it('does not reserve or send invalid email content',async () => {
  await expect(sendOutreachChannel('send_email','Only subject',{ email:'lead@example.invalid',email_opt_in:true },'workspace-a','campaign-a','task-3')).rejects.toThrow('Email requires');
  expect(mocks.reserve).not.toHaveBeenCalled();expect(mocks.send).not.toHaveBeenCalled();
});