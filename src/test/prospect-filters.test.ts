import { describe, it, expect } from 'vitest';
import { emptyProspectFilters, filterProspect } from '@/components/crm/ProspectFilters';
const contact = { id: 'a', lifecycle_stage: 'lead', tags: ['buyer'], email: 'test@example.invalid', linkedin_url: '', linkedin_provider_id: null, lead_score: 75, do_not_contact: false, status: 'active', created_at: '2026-10-10T05:00:00Z' };
describe('Prospect filtering', () => {
  it('combines list membership, score and dates', () => {
    expect(filterProspect(contact, { ...emptyProspectFilters, list: 'l', fit: '70', from: '2026-10-09', to: '2026-10-10' }, [{ id: 'l', contact_ids: ['a'] }])).toBe(true);
    expect(filterProspect(contact, { ...emptyProspectFilters, fit: '85' }, [])).toBe(false);
  });
  it('does not imply verified email or buyer intent from field availability', () => {
    expect(filterProspect(contact, { ...emptyProspectFilters, email: 'yes', linkedin: 'no', intent: 'ready' }, [])).toBe(true);
    expect(filterProspect({ ...contact, do_not_contact: true }, { ...emptyProspectFilters, intent: 'ready' }, [])).toBe(false);
  });
});