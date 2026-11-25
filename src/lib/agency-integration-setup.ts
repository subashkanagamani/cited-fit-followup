import { z } from 'zod';
export const setupProvider = z.enum(['hubspot','slack','google_calendar','microsoft_calendar','webhook','internal_api']);
export const setupCatalog = [
  { key: 'hubspot', label: 'HubSpot', destination: 'Pipeline ID', fields: ['email','firstname','lastname','jobtitle'], events: ['hot_lead','stage_changed'], scopes: ['crm.objects.contacts.read','crm.objects.contacts.write','crm.objects.deals.write'] },
  { key: 'slack', label: 'Slack', destination: 'Channel ID', fields: [], events: ['hot_lead','blocked_campaign'], scopes: ['chat:write'] },
  { key: 'google_calendar', label: 'Google Calendar', destination: 'Calendar ID', fields: [], events: ['meeting_confirmed','meeting_cancelled'], scopes: ['calendar.events.readonly'] },
  { key: 'microsoft_calendar', label: 'Microsoft Calendar', destination: 'Calendar ID', fields: [], events: ['meeting_confirmed','meeting_cancelled'], scopes: ['Calendars.Read'] },
  { key: 'webhook', label: 'Outbound webhook', destination: 'HTTPS destination', fields: [], events: ['hot_lead','stage_changed','blocked_campaign'], scopes: [] },
  { key: 'internal_api', label: 'Internal API', destination: 'Credential label', fields: [], events: [], scopes: ['contacts:read','pipeline:read','reports:read'] },
] as const;
export const integrationPreparationSchema = z.object({ provider: setupProvider, revision: z.number().int().min(0), settings: z.object({ destination: z.string().trim().max(500), events: z.array(z.string()).max(10), mappings: z.record(z.enum(['first_name','last_name','email','job_title','stage','next_step'])), hourlyQuota: z.number().int().min(1).max(1000), timezone: z.string().min(1).max(100) }).strict().superRefine((s,ctx) => { try { new Intl.DateTimeFormat('en', { timeZone: s.timezone }); } catch { ctx.addIssue({ code: 'custom', message: 'Choose a valid time zone', path: ['timezone'] }); } }) }).superRefine((v,ctx) => {
  const spec = setupCatalog.find(s => s.key === v.provider); if (!spec) return;
  if (v.settings.events.some(e => !(spec.events as readonly string[]).includes(e))) ctx.addIssue({ code: 'custom', message: 'Unsupported event' });
  if (Object.keys(v.settings.mappings).some(k => !(spec.fields as readonly string[]).includes(k))) ctx.addIssue({ code: 'custom', message: 'Unsupported provider field' });
  if (v.provider === 'webhook' && v.settings.destination) {
    try { const url = new URL(v.settings.destination); if (url.protocol !== 'https:' || url.username || url.password || url.hash || url.port || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(url.hostname) || /(^|\.)(localhost|internal|local|invalid|test)$/.test(url.hostname)) throw new Error(); } catch { ctx.addIssue({ code: 'custom', message: 'Use a public HTTPS destination without credentials' }); }
  }
});
export function mappedHubspotContact(contact: Record<string, string>, mappings: Record<string,string>) { return { properties: Object.fromEntries(Object.entries(mappings).map(([destination,source]) => [destination,contact[source] ?? ''])) }; }
export const webhookEnvelope = (workspaceId: string, event: string, data: Record<string,unknown>, eventId: string, occurredAt: string) => ({ version: 1, id: eventId, workspace_id: workspaceId, event, occurred_at: occurredAt, data });