export type CampaignInboxContact = { id: string; first_name: string | null; last_name: string | null; linkedin_provider_id: string | null; linkedin_public_id: string | null; linkedin_url: string | null; profile_picture: string | null };
export type CampaignInboxChat = { id: string; name: string; picture: string | null; unread_count: number; labels: string[]; classification: string; sentiment: string; sentiment_reason: string | null; assignee_id: string | null; remind_at: string | null; contact_id: string; preview_text: string; preview_at: string; preview_mine: boolean };
const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' ? value as Record<string, unknown> : {};
const publicId = (value: unknown) => {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  const match = trimmed.match(/^(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/([^/?#]+)/i);
  return (match?.[1] ?? trimmed).replace(/\/$/, '').toLowerCase();
};
/** Only confirmed campaign invite recipients from this sender are passed here. Never match by name. */
export function campaignChatContact(attendees: unknown, contacts: CampaignInboxContact[]) {
  const people = (Array.isArray(attendees) ? attendees : []).map(record).filter(p => p['is_self'] !== true && p['is_self'] !== 1);
  if (people.length !== 1) return null;
  const person = people[0];
  if (!person) return null;
  const providers = [person['attendee_provider_id'], person['provider_id']].filter(v => typeof v === 'string' && v);
  const publics = [person['public_identifier'], person['attendee_public_identifier'], person['profile_url']].map(publicId).filter(Boolean);
  return contacts.find(c => c.linkedin_provider_id && providers.includes(c.linkedin_provider_id) || [c.linkedin_public_id, c.linkedin_url].map(publicId).some(id => id && publics.includes(id))) ?? null;
}
export function messagePreview(value: unknown) {
  const message = record(value);
  const attachments = message['attachments'];
  return {
    text: typeof message['text'] === 'string' && message['text'].trim() ? message['text'] : Array.isArray(attachments) && attachments.length ? 'Attachment' : '',
    at: typeof message['timestamp'] === 'string' && Number.isFinite(Date.parse(message['timestamp'])) ? message['timestamp'] : null,
    mine: message['is_sender'] === true || message['is_sender'] === 1,
  };
}
export function campaignConversationVisible(accountId: string, contactId: string | null, invitations: { account_id: string; contact_id: string | null }[]) {
  return !!contactId && invitations.some(i => i.account_id === accountId && i.contact_id === contactId);
}