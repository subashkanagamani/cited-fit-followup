import { describe, expect, it } from 'vitest';
import { mergeInbox } from '@/lib/unified-inbox';
describe('unified inbox', () => {
  const rows = mergeInbox({
    linkedin: [{ id: 'l1', name: 'Ana', contact_id: 'c1', classification: 'interested', sentiment: null, updated_at: '2026-11-02T00:00:00Z' }],
    email: [{ id: 'e1', contact_id: 'c2', replied_at: '2026-11-03T00:00:00Z', name: 'Bo' }, { id: 'e2', contact_id: 'c3', replied_at: null, name: 'Not replied' }],
    whatsapp: [{ address: '+1', contact_id: null, body: 'old', direction: 'inbound', created_at: '2026-11-01T00:00:00Z', name: null }, { address: '+1', contact_id: null, body: 'new', direction: 'inbound', created_at: '2026-11-04T00:00:00Z', name: null }],
  });
  it('orders newest first across channels', () => expect(rows.map(r => r.channel)).toEqual(['whatsapp', 'email', 'linkedin']));
  it('keeps one WhatsApp thread per number with the latest message', () => expect(rows.filter(r => r.channel === 'whatsapp').map(r => r.preview)).toEqual(['new']));
  it('skips email enrollments without a reply', () => expect(rows.some(r => r.name === 'Not replied')).toBe(false));
  it('flags interested leads as hot', () => expect(rows.find(r => r.channel === 'linkedin')?.hot).toBe(true));
  it('uses actual LinkedIn text and message time instead of the classification', () => {
    const merged = mergeInbox({ linkedin: [{ id: 'l2', name: 'Ana', contact_id: 'c1', classification: 'interested', sentiment: 'positive', updated_at: '2026-12-02T10:00:00Z', preview_text: 'Can we meet tomorrow?', preview_at: '2026-12-02T09:00:00Z', preview_mine: false }], email: [], whatsapp: [] });
    expect(merged[0]?.preview).toBe('Can we meet tomorrow?');
    expect(merged[0]?.at).toBe('2026-12-02T09:00:00Z');
  });
});
