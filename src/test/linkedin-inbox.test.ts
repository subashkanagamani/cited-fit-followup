import { describe, expect, it } from 'vitest';
import { campaignChatContact, campaignConversationVisible, messagePreview } from '@/lib/linkedin-inbox';
const lead = { id: 'campaign-lead', first_name: 'Ana', last_name: 'Roy', linkedin_provider_id: 'provider-1', linkedin_public_id: 'ana-roy', linkedin_url: 'https://www.linkedin.com/in/ana-roy/', profile_picture: null };
describe('campaign-only LinkedIn inbox', () => {
  it('includes a campaign-invited lead for the same sender', () => expect(campaignChatContact([{ attendee_provider_id: 'provider-1' }], [lead])?.id).toBe('campaign-lead'));
  it('excludes a direct-account contact even with the same display name', () => expect(campaignChatContact([{ attendee_provider_id: 'personal-1', name: 'Ana Roy' }], [lead])).toBeNull());
  it('excludes a lead invited by another account', () => expect(campaignConversationVisible('account-a', lead.id, [{ account_id: 'account-b', contact_id: lead.id }])).toBe(false));
  it('excludes unlinked account conversations', () => expect(campaignConversationVisible('account-a', null, [{ account_id: 'account-a', contact_id: lead.id }])).toBe(false));
  it('matches canonical public profile identity', () => expect(campaignChatContact([{ profile_url: 'https://linkedin.com/in/ANA-ROY/?test=1' }], [lead])?.id).toBe(lead.id));
  it('ignores the sender and excludes group chats', () => { expect(campaignChatContact([{ is_self: 1, attendee_provider_id: 'self' }, { attendee_provider_id: 'provider-1' }], [lead])?.id).toBe(lead.id); expect(campaignChatContact([{ attendee_provider_id: 'provider-1' }, { attendee_provider_id: 'other' }], [lead])).toBeNull(); });
  it('extracts actual text, timestamp and outbound direction', () => expect(messagePreview({ text: 'Yes, let us discuss tomorrow.', timestamp: '2026-12-02T09:00:00Z', is_sender: 1 })).toEqual({ text: 'Yes, let us discuss tomorrow.', at: '2026-12-02T09:00:00Z', mine: true }));
  it('does not treat provider false or string false as an outbound message', () => expect(messagePreview({ is_sender: 'false' }).mine).toBe(false));
});