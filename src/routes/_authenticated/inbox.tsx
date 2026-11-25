import { createFileRoute } from '@tanstack/react-router';
import { LinkedinInbox } from '@/components/crm/LinkedinInbox';
import { WhatsappInbox } from '@/components/crm/WhatsappInbox';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { PageHeader } from '@/components/crm/PageHeader';
import { UnifiedInbox } from '@/components/crm/UnifiedInbox';
import { useState } from 'react';
export const Route = createFileRoute('/_authenticated/inbox')({ head: () => ({ meta: [{ title: 'Inbox — RevoLogic' }, { name: 'description', content: 'Read email, LinkedIn and WhatsApp replies in one place and manage replies, assignments and reminders.' }, { property: 'og:title', content: 'Inbox — RevoLogic' }, { property: 'og:description', content: 'Your connected LinkedIn and WhatsApp conversations and reviewed reply drafts.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' }] }), component: Inbox });
function Inbox() { const [tab, setTab] = useState("all"); return <div className="space-y-5"><PageHeader title="Inbox" /><Tabs value={tab} onValueChange={setTab}><TabsList><TabsTrigger value="all">All replies</TabsTrigger><TabsTrigger value="linkedin">LinkedIn</TabsTrigger><TabsTrigger value="whatsapp">WhatsApp</TabsTrigger></TabsList><TabsContent value="all"><UnifiedInbox onOpen={setTab} /></TabsContent><TabsContent value="linkedin"><LinkedinInbox /></TabsContent><TabsContent value="whatsapp"><WhatsappInbox /></TabsContent></Tabs></div>; }