export type InboxChannel = 'linkedin' | 'email' | 'whatsapp';
export type InboxItem = { key: string; channel: InboxChannel; name: string; contactId: string | null; classification: string | null; at: string; preview: string; hot: boolean };
const HOT = new Set(['interested', 'booked', 'positive', 'meeting']);
export const isHot = (c: string | null | undefined) => !!c && HOT.has(c.toLowerCase());
/** Merge every channel's replies into one newest-first list; WhatsApp keeps only the latest message per number. */
export function mergeInbox(input: {
  linkedin: { id: string; name: string | null; contact_id: string | null; classification: string | null; sentiment: string | null; updated_at: string; preview_text?: string; preview_at?: string | null; preview_mine?: boolean }[];
  email: { id: string; contact_id: string | null; replied_at: string | null; name: string; preview?: string; classification?: string; threadId?: string }[];
  whatsapp: { address: string; contact_id: string | null; body: string | null; direction: string; created_at: string; name: string | null }[];
}): InboxItem[] {
  const items: InboxItem[] = [];
  for (const c of input.linkedin) items.push({ key: `li:${c.id}`, channel: 'linkedin', name: c.name || 'LinkedIn lead', contactId: c.contact_id, classification: c.classification, at: c.preview_at || c.updated_at, preview: c.preview_text ? `${c.preview_mine ? 'You: ' : ''}${c.preview_text}` : 'No messages yet', hot: isHot(c.classification) || isHot(c.sentiment) });
  for (const e of input.email) if (e.replied_at) items.push({ key: `em:${e.threadId ?? e.id}`, channel: 'email', name: e.name, contactId: e.contact_id, classification: e.classification ?? 'replied', at: e.replied_at, preview: e.preview ?? 'Replied to your email sequence', hot: isHot(e.classification) });
  const latest = new Map<string, (typeof input.whatsapp)[number]>();
  for (const w of input.whatsapp) { const prev = latest.get(w.address); if (!prev || prev.created_at < w.created_at) latest.set(w.address, w); }
  for (const w of latest.values()) items.push({ key: `wa:${w.address}`, channel: 'whatsapp', name: w.name || w.address, contactId: w.contact_id, classification: null, at: w.created_at, preview: `${w.direction === 'outbound' ? 'You: ' : ''}${w.body ?? ''}`.slice(0, 160), hot: false });
  return items.sort((a, b) => b.at.localeCompare(a.at));
}
