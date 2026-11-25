import { describe, expect, it } from 'vitest';
import { IMPORT_MAX_ROWS, IMPORT_BATCH_ROWS, importIdentity, importProblem, importContactSchema, startImportSchema, stageImportSchema } from '@/lib/staged-import';
import { pipelineSaveSchema, defaultPipelineStages } from '@/lib/lead-pipeline';
import { integrationPreparationSchema, mappedHubspotContact, setupCatalog, webhookEnvelope } from '@/lib/agency-integration-setup';
import { recommendations } from '@/lib/agency-recommendations';
describe('agency continuation rules', () => {
  it('allows exactly 30,000 uploaded rows and rejects 30,001', () => {
    expect(IMPORT_MAX_ROWS).toBe(30000);
    expect(startImportSchema.safeParse({ source:'leads.csv',total:30000 }).success).toBe(true);
    expect(startImportSchema.safeParse({ source:'leads.csv',total:30001 }).success).toBe(false);
  });
  it('bounds staging to 250 rows', () => {
    expect(IMPORT_BATCH_ROWS).toBe(250);
    const batch = { id:crypto.randomUUID(),offset:0,rows:Array.from({ length:250 }, () => ({ first_name:'Maya' })) };
    expect(stageImportSchema.safeParse(batch).success).toBe(true);
    expect(stageImportSchema.safeParse({ ...batch,rows:[...batch.rows,{ first_name:'Extra' }] }).success).toBe(false);
  });
  it('matches normalized email and LinkedIn identities despite transport, www, query and case', () => {
    expect(importIdentity(' MAYA@EXAMPLE.COM ','https://www.LinkedIn.com/in/Maya/?trk=123')).toEqual(importIdentity('maya@example.com','http://linkedin.com/in/maya'));
  });
  it('does not treat syntax checking as provider verification', () => {
    expect(importProblem(importContactSchema.parse({ first_name:'Maya',email:'not-an-email' }))).toContain('not externally verified');
    expect(importProblem(importContactSchema.parse({ first_name:'Maya',email:'maya@example.invalid' }))).toBe(null);
    expect(importProblem(importContactSchema.parse({ first_name:'Maya',time_zone:'Mars/Olympus' }))).toBe('Invalid time zone');
  });
  it('requires a revision and supports all six shared pipeline stages', () => {
    expect(defaultPipelineStages.map(s => s.key)).toEqual(['new','hot','demo','won','lost','unqualified']);
    expect(pipelineSaveSchema.safeParse({ contactId:crypto.randomUUID(),stage:'hot',assigneeId:null,nextStep:'Book demo',followUp:null,note:'Interested' }).success).toBe(false);
  });
  const config = { provider:'hubspot',revision:0,settings:{ destination:'123',events:['hot_lead'],mappings:{ email:'email' },hourlyQuota:100,timezone:'Asia/Kolkata' } };
  it('rejects private credentials and activation in preparation settings', () => {
    expect(integrationPreparationSchema.safeParse(config).success).toBe(true);
    expect(integrationPreparationSchema.safeParse({ ...config,settings:{ ...config.settings,active:true } }).success).toBe(false);
    expect(integrationPreparationSchema.safeParse({ ...config,settings:{ ...config.settings,token:'private' } }).success).toBe(false);
  });
  it('keeps internal API preparation read-only', () => {
    expect(setupCatalog.find(p => p.key === 'internal_api')?.scopes).toEqual(['contacts:read','pipeline:read','reports:read']);
  });
  it('restricts webhook setup to public HTTPS destinations and valid events', () => {
    for (const destination of ['http://hooks.example.com','https://127.0.0.1','https://user:password@hooks.example.com','https://a.internal']) expect(integrationPreparationSchema.safeParse({ ...config,provider:'webhook',settings:{ ...config.settings,mappings:{},destination } }).success).toBe(false);
    expect(integrationPreparationSchema.safeParse({ ...config,provider:'webhook',settings:{ ...config.settings,mappings:{},destination:'https://hooks.example.com/outbound' } }).success).toBe(true);
  });
  it('maps only approved CRM fields and preserves the workspace event envelope', () => {
    expect(mappedHubspotContact({ email:'maya@example.invalid',secret:'hidden' },{ email:'email' })).toEqual({ properties:{ email:'maya@example.invalid' } });
    expect(webhookEnvelope('workspace-a','hot_lead',{ contact_id:'c1' },'event-1','2026-11-25T00:00:00Z')).toMatchObject({ version:1,workspace_id:'workspace-a',id:'event-1',event:'hot_lead' });
  });
  it('offers review links without proposing activation when uploads and campaigns need attention', () => {
    const items = recommendations({ eligible:0,hot:2,pendingReviews:1,reconnect:0,blocked:0,missingRates:0,readyImports:1 });
    expect(items.map(r => r.key)).toEqual(['pool','imports','hot','review']);
    expect(items.find(r => r.key === 'review')?.destination).toBe('/campaign-review');
  });
});