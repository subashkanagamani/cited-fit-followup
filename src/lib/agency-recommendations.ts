export type Recommendation = { key: string; severity: 'attention'|'review'; title: string; evidence: string; destination: '/imports'|'/lead-pipeline'|'/campaign-review'|'/email-accounts'|'/cost-controls'|'/notifications' };
export function recommendations(data: { eligible: number; hot: number; pendingReviews: number; reconnect: number; blocked: number; missingRates: number; readyImports: number }): Recommendation[] {
  const result: Recommendation[] = [];
  if (!data.eligible) result.push({ key:'pool',severity:'attention',title:'Uploaded pool needs attention',evidence:'No active uploaded leads without do-not-contact flags are available.',destination:'/imports' });
  if (data.readyImports) result.push({ key:'imports',severity:'review',title:'Review uploaded leads',evidence:`${data.readyImports} uploads await approval.`,destination:'/imports' });
  if (data.hot) result.push({ key:'hot',severity:'review',title:'Prioritize interested leads',evidence:`${data.hot} leads are in Hot or Demo.`,destination:'/lead-pipeline' });
  if (data.pendingReviews) result.push({ key:'review',severity:'attention',title:'Resolve campaign reviews',evidence:`${data.pendingReviews} campaigns await review or requested changes.`,destination:'/campaign-review' });
  if (data.reconnect) result.push({ key:'mailboxes',severity:'attention',title:'Review mailbox connections',evidence:`${data.reconnect} mailboxes need reconnection.`,destination:'/email-accounts' });
  if (data.blocked) result.push({ key:'blocked',severity:'attention',title:'Review blocked outreach',evidence:`${data.blocked} visible blocked-outreach alerts in the last seven days.`,destination:'/notifications' });
  if (data.missingRates) result.push({ key:'rates',severity:'review',title:'Confirm provider cost estimates',evidence:`${data.missingRates} operation categories have no configured estimate. Budgets cannot be projected reliably.`,destination:'/cost-controls' });
  return result;
}