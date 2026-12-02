import { campaignChatContact, messagePreview, type CampaignInboxContact, type CampaignInboxChat } from './linkedin-inbox';
import { inboxIdentity } from './inbox-identity';
import { authorizedAccount } from './outreach.server';

export async function campaignInboxContacts(db: Awaited<ReturnType<typeof authorizedAccount>>['db'], accountId: string, workspaceId: string) {
  const contacts = new Map<string, CampaignInboxContact>();
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await db.from('outreach_action_events')
      .select('task:linkedin_tasks!inner(action,contacts(id,first_name,last_name,linkedin_provider_id,linkedin_public_id,linkedin_url,profile_picture))')
      .eq('account_id', accountId).eq('workspace_id', workspaceId).eq('kind', 'invite').eq('status', 'sent')
      .in('task.action', ['send_invitation', 'send_invitation_plain']).order('id').range(offset, offset + 999);
    if (error) throw error;
    for (const row of data ?? []) if (row.task?.contacts) contacts.set(row.task.contacts.id, row.task.contacts);
    if (!data || data.length < 1000) break;
  }
  return [...contacts.values()];
}

export async function loadCampaignInbox(accountId: string, userId: string, cursor?: string) {
  const { db, account, up } = await authorizedAccount(accountId, userId);
  const contacts = await campaignInboxContacts(db, account.id, account.workspace_id);
  const { data: metadata, error } = await db.from('outreach_conversations').select('*').eq('account_id', account.id).eq('workspace_id', account.workspace_id).order('id').limit(1000);
  if (error) throw error;
  const items: CampaignInboxChat[] = [];
  let nextCursor = cursor ?? '';
  // Traverse account-only conversations without showing an empty first page when campaign chats are older.
  for (let page = 0; contacts.length && page < 5; page++) {
    const result = await up.call(`/chats?account_id=${encodeURIComponent(account.unipile_account_id)}&limit=30${nextCursor ? `&cursor=${encodeURIComponent(nextCursor)}` : ''}`);
    const chats = (result['items'] ?? []) as Record<string, unknown>[];
    let index = 0;
    const resolved = new Map<string, CampaignInboxChat>();
    await Promise.all(Array.from({ length: Math.min(5, chats.length) }, async () => {
      while (index < chats.length) {
        const chat = chats[index++];
        if (!chat?.['id'] || chat['account_id'] && chat['account_id'] !== account.unipile_account_id) continue;
        const id = String(chat['id']);
        // LinkedIn supplies the other participant ID on direct chats: discard personal chats before fetching content.
        if (typeof chat['attendee_provider_id'] === 'string' && !campaignChatContact([{ provider_id: chat['attendee_provider_id'] }], contacts)) continue;
        let attendees = chat['attendees'];
        if (!Array.isArray(attendees) || !attendees.length) {
          const response = await up.call(`/chats/${encodeURIComponent(id)}/attendees`);
          attendees = response['items'];
        }
        const contact = campaignChatContact(attendees, contacts);
        if (!contact) continue;
        const meta = metadata?.find(m => m.chat_id === id);
        const identity = inboxIdentity(chat, attendees);
        let preview = messagePreview(chat['last_message']);
        if (!preview.text || !preview.at) {
          const response = await up.call(`/chats/${encodeURIComponent(id)}/messages?limit=1`);
          const messages = (response['items'] ?? []) as Record<string, unknown>[];
          preview = messagePreview(messages.sort((a, b) => String(b['timestamp'] ?? '').localeCompare(String(a['timestamp'] ?? '')))[0]);
        }
        const name = identity.name || [contact.first_name, contact.last_name].filter(Boolean).join(' ') || 'Campaign lead';
        const picture = identity.picture || contact.profile_picture || meta?.picture || null;
        const { error: cacheError } = await db.from('outreach_conversations').upsert({ account_id: account.id, workspace_id: account.workspace_id, owner_id: account.user_id, chat_id: id, contact_id: contact.id, name, picture, preview_text: preview.text, preview_at: preview.at, preview_mine: preview.mine }, { onConflict: 'account_id,chat_id' });
        if (cacheError) throw cacheError;
        resolved.set(id, { id, name, picture, unread_count: Number(chat['unread_count'] ?? 0), labels: meta?.labels ?? [], classification: meta?.classification ?? 'unclassified', sentiment: meta?.sentiment ?? 'unknown', sentiment_reason: meta?.sentiment_reason ?? null, assignee_id: meta?.assignee_id ?? null, remind_at: meta?.remind_at ?? null, contact_id: contact.id, preview_text: preview.text, preview_at: preview.at ?? '', preview_mine: preview.mine });
      }
    }));
    for (const chat of chats) { const item = resolved.get(String(chat['id'])); if (item) items.push(item); }
    nextCursor = typeof result['cursor'] === 'string' ? result['cursor'] : '';
    if (items.length || !nextCursor) break;
  }
  return { items, cursor: contacts.length && nextCursor ? nextCursor : null };
}