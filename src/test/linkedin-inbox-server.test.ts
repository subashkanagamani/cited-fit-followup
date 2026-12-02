import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ authorize: vi.fn(), call: vi.fn(), from: vi.fn(), upsert: vi.fn(), filters: [] as unknown[][] }));
vi.mock('@/lib/outreach.server', () => ({ authorizedAccount: mocks.authorize }));
import { loadCampaignInbox } from '@/lib/linkedin-inbox.server';
const contact = { id: 'lead-1', first_name: 'Ana', last_name: 'Roy', linkedin_provider_id: 'campaign-provider', linkedin_public_id: 'ana-roy', linkedin_url: null, profile_picture: null };
describe('campaign inbox retrieval', () => {
  beforeEach(() => {
    vi.clearAllMocks(); mocks.filters.length = 0;
    mocks.from.mockImplementation((table: string) => {
      const rows = table === 'outreach_action_events' ? [{ task: { action: 'send_invitation', contacts: contact } }] : [];
      const query = { select: vi.fn().mockReturnThis(), eq: vi.fn((...args: unknown[]) => { mocks.filters.push(args); return query; }), in: vi.fn((...args: unknown[]) => { mocks.filters.push(args); return query; }), order: vi.fn().mockReturnThis(), range: vi.fn().mockResolvedValue({ data: rows, error: null }), limit: vi.fn().mockResolvedValue({ data: rows, error: null }), upsert: mocks.upsert };
      return query;
    });
    mocks.upsert.mockResolvedValue({ error: null });
    mocks.authorize.mockResolvedValue({ db: { from: mocks.from }, account: { id: 'sender-1', workspace_id: 'workspace-1', user_id: 'owner-1', unipile_account_id: 'provider-account' }, up: { call: mocks.call } });
    mocks.call.mockImplementation(async (path: string) => {
      if (path.includes('/messages')) return { items: [{ text: 'Yes, tomorrow works.', timestamp: '2026-12-02T09:00:00Z', is_sender: 0 }] };
      if (path.includes('/attendees')) return { items: [{ provider_id: 'campaign-provider', is_self: 0, name: 'Ana Roy' }] };
      if (path.includes('cursor=older')) return { items: [{ id: 'campaign-chat', account_id: 'provider-account', attendee_provider_id: 'campaign-provider' }], cursor: null };
      return { items: [{ id: 'personal-chat', account_id: 'provider-account', attendee_provider_id: 'personal-provider' }], cursor: 'older' };
    });
  });
  it('traverses personal chats and reads/caches the campaign lead latest message', async () => {
    const result = await loadCampaignInbox('sender-1', 'owner-1');
    expect(result.items.map(item => item.id)).toEqual(['campaign-chat']);
    expect(result.items[0]?.preview_text).toBe('Yes, tomorrow works.');
    expect(result.items[0]?.contact_id).toBe('lead-1');
    expect(mocks.call.mock.calls.some(([path]) => String(path).includes('personal-chat/'))).toBe(false);
    expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({ contact_id: 'lead-1', preview_text: 'Yes, tomorrow works.', preview_mine: false, workspace_id: 'workspace-1', account_id: 'sender-1' }), { onConflict: 'account_id,chat_id' });
  });
  it('requires confirmed sent invitation events and not just an enrollment or a completed view', async () => {
    await loadCampaignInbox('sender-1', 'owner-1');
    expect(mocks.filters).toContainEqual(['status', 'sent']);
    expect(mocks.filters).toContainEqual(['kind', 'invite']);
    expect(mocks.filters).toContainEqual(['account_id', 'sender-1']);
    expect(mocks.filters).toContainEqual(['workspace_id', 'workspace-1']);
    expect(mocks.filters).toContainEqual(['task.action', ['send_invitation', 'send_invitation_plain']]);
  });
});