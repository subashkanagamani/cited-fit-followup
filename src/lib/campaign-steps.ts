import { companyOf, personalizeMessage } from './linkedin-rules';
import type { SequenceAction, SequenceStep } from './sequence-graph';

/** What the campaign builder needs to know about each kind of step. */
export const STEP_INFO: Record<SequenceAction, { title: string; channel: 'LinkedIn' | 'Email' | 'WhatsApp'; kind: 'invite' | 'message' | 'email' | 'whatsapp' | null; limit?: number }> = {
  view_profile: { title: 'View profile', channel: 'LinkedIn', kind: null },
  send_invitation: { title: 'Connection request + note', channel: 'LinkedIn', kind: 'invite', limit: 300 },
  send_invitation_plain: { title: 'Connection request', channel: 'LinkedIn', kind: null },
  send_message: { title: 'Message', channel: 'LinkedIn', kind: 'message' },
  withdraw_invitation: { title: 'Withdraw request', channel: 'LinkedIn', kind: null },
  send_email: { title: 'Email', channel: 'Email', kind: 'email' },
  send_whatsapp: { title: 'WhatsApp template', channel: 'WhatsApp', kind: 'whatsapp' },
};

type Info = (typeof STEP_INFO)[SequenceAction];
const EXTRA_INFO: Record<string, Info> = {
  like_post: { title: 'Like latest post', channel: 'LinkedIn', kind: null },
  inmail: { title: 'InMail', channel: 'LinkedIn', kind: 'message' },
};
/** STEP_INFO for a step, including the extra LinkedIn touches stored on view_profile steps. */
export const stepInfo = (s: Pick<SequenceStep, 'a' | 'do'>): Info => (s.a === 'view_profile' && s.do && EXTRA_INFO[s.do]) || STEP_INFO[s.a];

/** A step that has not been written is empty or still only the greeting it was created with. */
export const isWritten = (s: SequenceStep) => { const text = s.m.trim(); return !!text && (s.a !== 'send_whatsapp' || /^[^|\n]+\|[^|\n]+/.test(text)) && !/^Hi \{\{\s*first_name\s*\}\},?$/.test(text) && (s.a !== 'send_email' || text.split('\n').slice(1).join('\n').trim().length > 0); };

/** Day of the campaign each step runs on (the first step is Day 1), following the steps in order. */
export function stepDays(steps: SequenceStep[]): number[] {
  let day = 1;
  return steps.map((s, i) => { if (i > 0) day += Math.max(0, s.d || 0); return day; });
}

type Lead = Record<string, unknown>;
export type BuilderCheck = { ok: boolean; text: string };

/** "Before you send": what would go wrong for the chosen prospects, in plain words. */
export function builderChecks(steps: SequenceStep[], leads: Lead[]): BuilderCheck[] {
  const out: BuilderCheck[] = [];
  const n = leads.length;
  const texts = steps.filter(s => stepInfo(s).kind).map(s => s.m);
  const unwritten = steps.filter(s => stepInfo(s).kind && !s.conditionOnly && !isWritten(s)).length;
  out.push(unwritten ? { ok: false, text: `${unwritten} ${unwritten === 1 ? 'step is' : 'steps are'} not written yet` } : { ok: true, text: 'Every step is written' });
  if (!n) return out;
  const nameless = leads.filter(l => { const f = String(l['first_name'] ?? '').trim(); return !f || f === 'Unknown'; }).length;
  out.push(nameless ? { ok: false, text: `${nameless} ${nameless === 1 ? 'prospect has' : 'prospects have'} no first name: the greeting will look wrong for them` } : { ok: true, text: `All ${n} prospects have a first name` });
  for (const s of steps) {
    const limit = stepInfo(s).limit;
    if (!limit || !s.m.trim()) continue;
    const over = leads.filter(l => personalizeMessage(s.m, l).length > limit).length;
    out.push(over ? { ok: false, text: `The note is over LinkedIn’s ${limit}-character limit for ${over} ${over === 1 ? 'prospect' : 'prospects'} once their details are filled in` } : { ok: true, text: `Note is under LinkedIn’s ${limit}-character limit` });
  }
  if (texts.some(t => /\{\{\s*company\s*\}\}/.test(t))) {
    const missing = leads.filter(l => companyOf(l) === 'your company').length;
    if (missing) out.push({ ok: false, text: `${missing} ${missing === 1 ? 'prospect has' : 'prospects have'} no company: “your company” will be used` });
  }
  if (steps.some(s => s.a === 'send_email')) {
    const noEmail = leads.filter(l => !l['email'] || !l['email_opt_in']).length;
    if (noEmail) out.push({ ok: false, text: `${noEmail} ${noEmail === 1 ? 'prospect has' : 'prospects have'} no email address or email consent: the email step cannot be sent to them` });
  }
  if (steps.some(s => s.a === 'send_whatsapp')) {
    const noPhone = leads.filter(l => !l['mobile'] || !l['whatsapp_opt_in']).length;
    if (noPhone) out.push({ ok: false, text: `${noPhone} ${noPhone === 1 ? 'prospect has' : 'prospects have'} no mobile number or WhatsApp consent: the WhatsApp step cannot be sent to them` });
  }
  return out;
}
