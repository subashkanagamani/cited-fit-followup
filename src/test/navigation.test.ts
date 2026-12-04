import { describe, expect, it } from 'vitest';
import { SECTIONS, sectionFor } from '@/lib/navigation';
import { alertCause, activityText, groupAlerts, periodChange } from '@/lib/ux-rules';
import { countOutreach, outreachRates } from '@/lib/outreach-metrics';

describe('menu', () => {
  it('is seven screens plus Settings, in order', () => {
    expect(SECTIONS.map(s => s.label)).toEqual(['Home', 'Inbox', 'Campaigns', 'Prospects', 'Pipeline', 'Tasks', 'Reports', 'Settings']);
  });
  it('lists no page twice', () => {
    const all = SECTIONS.flatMap(s => s.tabs.length ? s.tabs.map(t => t.to) : [s.to]);
    expect(new Set(all).size).toBe(all.length);
  });
  it.each([['/companies', 'Prospects'], ['/sequences', 'Campaigns'], ['/campaign-details/abc', 'Campaigns'], ['/lead-pipeline', 'Pipeline'], ['/report-builder', 'Reports'], ['/email-accounts', 'Settings'], ['/cost-controls', 'Settings'], ['/contacts/123', 'Prospects'], ['/prospects/123', 'Prospects'], ['/deals', 'Pipeline'], ['/automations', 'Settings'], ['/whatsapp', 'Campaigns']])('puts %s under %s', (path, label) => {
    expect(sectionFor(path)?.label).toBe(label);
  });
});

describe('% change', () => {
  it('is hidden when the previous period was under 10', () => {
    expect(periodChange(38, 9)).toBeNull();
    expect(periodChange(5, 0)).toBeNull();
  });
  it('is shown from 10 upward', () => {
    expect(periodChange(15, 10)).toBe(50);
    expect(periodChange(10, 20)).toBe(-50);
  });
});

describe('alerts', () => {
  const alert = (id: string, message: string, at: string, read = false) => ({ id, kind: 'blocked_campaign', title: 'Outreach needs attention', message, created_at: at, read });
  it('shows one alert per cause per day', () => {
    const groups = groupAlerts([alert('1', 'Sending paused', '2026-12-04T10:00:00Z'), alert('2', 'Sending paused', '2026-12-04T11:00:00Z', true), alert('3', 'Sending paused', '2026-12-03T11:00:00Z'), alert('4', 'LinkedIn error 502: error code: 502', '2026-12-04T09:00:00Z')]);
    expect(groups).toHaveLength(3);
    expect(groups[0]).toMatchObject({ count: 2, unread: 1, ids: ['1', '2'] });
  });
  it('never merges hot-lead alerts', () => {
    const hot = (id: string) => ({ id, kind: 'hot_lead', title: 'Interested lead', message: 'Same text', created_at: '2026-12-04T10:00:00Z', read: false });
    expect(groupAlerts([hot('a'), hot('b')])).toHaveLength(2);
  });
  it('explains the cause in plain words', () => {
    expect(alertCause('Sending paused')).toContain('limit');
  });
});

describe('activity text', () => {
  it('hides system records', () => {
    expect(activityText('audit', 'linkedin_campaigns updated')).toBeNull();
  });
  it('names the person and drops raw IDs', () => {
    expect(activityText('linkedin_reply', 'LinkedIn reply: 6296423307', 'Sourbh Kumar')).toBe('Sourbh Kumar replied on LinkedIn');
  });
});

describe('outreach numbers', () => {
  const events = [
    { kind: 'invite', contact_id: 'a', created_at: '2026-12-01T00:00:00Z' },
    { kind: 'invite', contact_id: 'b', created_at: '2026-10-01T00:00:00Z' },
    { kind: 'message', contact_id: 'a', created_at: '2026-12-02T00:00:00Z' },
  ];
  const enrollments = [
    { connected_at: '2026-12-02T00:00:00Z', replied_at: '2026-12-03T00:00:00Z', outcome: 'booked' },
    { connected_at: null, replied_at: null, outcome: 'unqualified' },
  ];
  it('counts each person contacted once', () => {
    expect(countOutreach(events, enrollments)).toEqual({ contacted: 2, requests: 2, accepted: 1, replied: 1, meetings: 1, interested: 1 });
  });
  it('limits every number to the chosen period', () => {
    expect(countOutreach(events, enrollments, '2026-11-15T00:00:00Z')).toMatchObject({ contacted: 1, requests: 1, accepted: 1 });
  });
  it('acceptance and reply rates both divide by prospects contacted', () => {
    expect(outreachRates({ contacted: 6, requests: 109, accepted: 3, replied: 0, meetings: 0 })).toEqual({ acceptance: 50, reply: 0 });
    expect(outreachRates({ contacted: 4, requests: 10, accepted: 2, replied: 1, meetings: 0 })).toEqual({ acceptance: 50, reply: 25 });
  });
});

import { stageOf } from '@/lib/prospect-stage';
import { needsReply } from '@/lib/unified-inbox';
import { shortWhen } from '@/lib/dates';
import { pendingInvites } from '@/lib/outreach-metrics';

describe('stages move on their own', () => {
  it('sent → Contacted, accepted → Connected, reply → Replied', () => {
    expect(stageOf({ contacted: false })).toBe('not_contacted');
    expect(stageOf({ contacted: true })).toBe('contacted');
    expect(stageOf({ contacted: true, connected_at: '2026-12-01' })).toBe('connected');
    expect(stageOf({ contacted: true, connected_at: '2026-12-01', replied_at: '2026-12-02' })).toBe('replied');
  });
  it('Inbox outcomes move the stage further', () => {
    expect(stageOf({ contacted: true, replied_at: '2026-12-02', classification: 'interested' })).toBe('interested');
    expect(stageOf({ contacted: true, replied_at: '2026-12-02', outcome: 'booked' })).toBe('meeting');
    expect(stageOf({ contacted: true, replied_at: '2026-12-02', classification: 'not_interested' })).toBe('lost');
  });
});

describe('needs reply', () => {
  it('is only when the prospect wrote last and nobody handled it', () => {
    expect(needsReply({ mine: false, classification: 'unclassified' })).toBe(true);
    expect(needsReply({ mine: true, classification: 'unclassified' })).toBe(false);
    expect(needsReply({ mine: false, classification: 'not_interested' })).toBe(false);
    expect(needsReply({ mine: false, classification: 'interested' })).toBe(true);
  });
});

describe('dates and pending invitations', () => {
  const now = new Date('2026-12-04T21:40:00');
  it('shows time today, then day and month, never seconds', () => {
    expect(shortWhen('2026-12-04T21:31:19', now)).toBe('21:31');
    expect(shortWhen('2026-12-03T09:00:00', now)).toBe('Yesterday');
    expect(shortWhen('2026-11-05T09:00:00', now)).toBe('5 Nov');
  });
  it('pending invitations are requests sent minus accepted', () => {
    expect(pendingInvites({ contacted: 245, requests: 246, accepted: 87, replied: 24, meetings: 0 })).toBe(159);
  });
});
