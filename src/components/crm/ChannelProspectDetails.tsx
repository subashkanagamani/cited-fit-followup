import { Link } from '@tanstack/react-router';
import { useRows } from '@/lib/crm-data';
import type { InboxItem } from '@/lib/unified-inbox';
import type { Stage } from '@/lib/prospect-stage';
import { ConversationAvatar } from './InboxContactDetails';
import { StageBadge } from './StageBadge';

export function ChannelProspectDetails({ item, stage }: { item: InboxItem; stage: Stage }) {
  const { data: contacts = [] } = useRows('contacts'), { data: companies = [] } = useRows('companies');
  const person = contacts.find(c => c.id === item.contactId);
  return <aside aria-label="Prospect details" className="hidden min-w-0 overflow-y-auto border-l bg-card p-6 xl:block"><ConversationAvatar name={item.name} picture={person?.profile_picture ?? null} large /><h3 className="mt-3 break-words text-lg font-semibold">{item.name}</h3><p className="mt-1 text-sm text-muted-foreground">{person?.job_title ?? ''}</p><dl className="mt-5 space-y-4 border-t pt-4"><div><dt className="text-xs text-muted-foreground">Stage</dt><dd className="mt-1"><StageBadge stage={stage}/></dd></div>{[['Company', companies.find(c => c.id === person?.company_id)?.name],['Email',person?.email],['Phone',person?.mobile || person?.phone]].map(([k,v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="mt-1 break-words text-sm">{v||'—'}</dd></div>)}</dl>{item.contactId&&<Link to="/prospects/$id" params={{id:item.contactId}} className="mt-5 block text-sm font-semibold text-primary hover:underline">Open prospect</Link>}</aside>;
}
