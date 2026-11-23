import { createFileRoute } from '@tanstack/react-router';
import { queryOptions, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useState } from 'react';
import { BookOpen, ChevronLeft, FileText, FolderKanban, Globe, Plus, Save, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { PageHeader } from '@/components/crm/PageHeader';
import { ListPagination } from '@/components/crm/ListPagination';
import { usePagination } from '@/hooks/usePagination';
import { pageHead } from '@/lib/page-head';
import { assignProjectResource, deleteProjectKnowledge, listProjectData, saveProject, saveProjectKnowledge } from '@/lib/projects.functions';
import { emptyProject, projectSchema, type ProjectInput } from '@/lib/agency-rules';
import { emptyOffering, offeringProfileSchema, type OfferingProfile } from '@/lib/personalized-outreach';
import { learnOffering } from '@/lib/personalized-outreach.functions';

const options = queryOptions({ queryKey: ['client-projects'], queryFn: () => listProjectData() });
export const Route = createFileRoute('/_authenticated/projects')({
  head: () => pageHead('Client projects', 'Manage workspace brand profiles, approved knowledge and campaign assignments in RevoLogic.'),
  loader: ({ context }) => context.queryClient.ensureQueryData(options), component: Projects,
});
const profileFields: { key: keyof OfferingProfile; label: string }[] = [
  { key: 'company', label: 'Company' }, { key: 'offering', label: 'Products and services' },
  { key: 'valueProps', label: 'Value propositions' }, { key: 'differentiators', label: 'Differentiators' },
  { key: 'proofPoints', label: 'Proof points' }, { key: 'targetMarket', label: 'Target market' },
  { key: 'location', label: 'Location' }, { key: 'companySize', label: 'Company size' },
  { key: 'industry', label: 'Industry' }, { key: 'pricing', label: 'Pricing and engagement model' },
];

function Projects() {
  const { data } = useSuspenseQuery(options);
  const qc = useQueryClient();
  const save = useServerFn(saveProject), saveKnowledge = useServerFn(saveProjectKnowledge), removeKnowledge = useServerFn(deleteProjectKnowledge), assign = useServerFn(assignProjectResource), learn = useServerFn(learnOffering);
  const [search, setSearch] = useState(''), [filter, setFilter] = useState('all');
  const [editing, setEditing] = useState<ProjectInput | null>(null), [busy, setBusy] = useState(false), [learning, setLearning] = useState(false);
  const [knowledge, setKnowledge] = useState<{ id?: string; kind: 'fact' | 'document'; title: string; body: string } | null>(null);
  const rows = data.projects.filter(p => (filter === 'all' || p.status === filter) && `${p.name} ${p.website}`.toLowerCase().includes(search.toLowerCase()));
  const pages = usePagination(rows, `${search}:${filter}`);
  const knowledgeRows = data.knowledge.filter(k => k.project_id === editing?.id);
  const knowledgePages = usePagination(knowledgeRows, editing?.id ?? '');
  const manager = data.role === 'owner' || data.role === 'admin';
  const change = (patch: Partial<ProjectInput>) => setEditing(current => current ? { ...current, ...patch } : current);
  const refresh = () => qc.invalidateQueries({ queryKey: options.queryKey });
  const persist = async () => {
    if (!editing) return;
    const parsed = projectSchema.safeParse(editing);
    if (!parsed.success) { toast.error(parsed.error.issues[0]?.message ?? 'Check project fields'); return; }
    setBusy(true);
    try { const result = await save({ data: parsed.data }); change({ id: result.id }); await refresh(); toast.success('Project saved'); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  if (editing) return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><Button variant="ghost" onClick={() => setEditing(null)}><ChevronLeft className="size-4" />Projects</Button><Button disabled={busy || learning} onClick={persist}><Save className="size-4" />{busy ? 'Saving…' : 'Save project'}</Button></div>
    <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_180px]"><div className="space-y-2"><Label htmlFor="project-name">Project name</Label><Input id="project-name" value={editing.name} maxLength={200} onChange={e => change({ name: e.target.value })} /></div><div className="space-y-2"><Label>Status</Label><Select value={editing.status} onValueChange={v => { if (v === 'draft' || v === 'ready' || v === 'failed' || v === 'archived') change({ status: v }); }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{['draft', 'ready', 'failed', 'archived'].map(v => <SelectItem key={v} value={v}>{v[0]?.toUpperCase()}{v.slice(1)}</SelectItem>)}</SelectContent></Select></div></div>
    <Tabs defaultValue="profile"><TabsList className="max-w-full overflow-x-auto"><TabsTrigger value="profile">Brand profile</TabsTrigger><TabsTrigger value="knowledge">Knowledge</TabsTrigger><TabsTrigger value="campaigns">Campaigns & senders</TabsTrigger></TabsList>
      <TabsContent value="profile" className="mt-6 space-y-6">
        <div className="space-y-2"><Label htmlFor="project-website">Website</Label><div className="flex flex-wrap gap-2"><Input id="project-website" className="min-w-48 flex-1" value={editing.website} placeholder="https://" onChange={e => change({ website: e.target.value, profile: { ...editing.profile, website: e.target.value } })} /><Button variant="outline" disabled={learning || !editing.website} onClick={async () => { setLearning(true); try { const profile = await learn({ data: { website: editing.website } }); change({ profile }); toast.success('Website details filled for review'); } catch (e) { toast.error((e as Error).message); } finally { setLearning(false); } }}><Globe className="size-4" />{learning ? 'Reading…' : 'Read website'}</Button></div></div>
        <div className="grid gap-5 lg:grid-cols-2">{profileFields.map(f => <div key={f.key} className="space-y-2"><Label htmlFor={`project-${f.key}`}>{f.label}</Label><Textarea id={`project-${f.key}`} rows={3} value={editing.profile[f.key]} onChange={e => change({ profile: { ...editing.profile, [f.key]: e.target.value } })} /></div>)}</div>
        <div className="grid gap-5 lg:grid-cols-2"><div className="space-y-2"><Label htmlFor="project-competitors">Competitor domains</Label><Textarea id="project-competitors" value={editing.competitors.join('\n')} onChange={e => change({ competitors: e.target.value.split('\n') })} onBlur={() => change({ competitors: editing.competitors.map(v => v.trim()).filter(Boolean) })} /></div><div className="space-y-2"><Label htmlFor="project-booking">Booking URL</Label><Input id="project-booking" value={editing.booking_url} onChange={e => change({ booking_url: e.target.value })} /><Label htmlFor="project-cc">Reply CC addresses</Label><Textarea id="project-cc" value={editing.reply_cc.join('\n')} onChange={e => change({ reply_cc: e.target.value.split('\n') })} onBlur={() => change({ reply_cc: editing.reply_cc.map(v => v.trim()).filter(Boolean) })} /></div></div>
        <div className="border-t pt-5"><div className="mb-4 flex items-center justify-between"><h2 className="font-semibold">Sender personas</h2><Button variant="outline" size="sm" onClick={() => change({ personas: [...editing.personas, { name: '', title: '', signature: '' }] })}><Plus className="size-4" />Add persona</Button></div>{editing.personas.map((p, i) => <div key={i} className="mb-4 grid items-start gap-3 border-b pb-4 sm:grid-cols-2"><Input aria-label={`Persona ${i + 1} name`} placeholder="Name" value={p.name} onChange={e => change({ personas: editing.personas.map((v, n) => n === i ? { ...v, name: e.target.value } : v) })} /><Input aria-label={`Persona ${i + 1} title`} placeholder="Title" value={p.title} onChange={e => change({ personas: editing.personas.map((v, n) => n === i ? { ...v, title: e.target.value } : v) })} /><Textarea aria-label={`Persona ${i + 1} signature`} placeholder="Signature" value={p.signature} onChange={e => change({ personas: editing.personas.map((v, n) => n === i ? { ...v, signature: e.target.value } : v) })} /><Button variant="ghost" size="icon" title="Remove persona" aria-label="Remove persona" onClick={() => change({ personas: editing.personas.filter((_, n) => n !== i) })}><Trash2 className="size-4" /></Button></div>)}</div>
      </TabsContent>
      <TabsContent value="knowledge" className="mt-6 space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Approved knowledge</h2><div className="flex gap-2"><Button variant="outline" disabled={!editing.id} onClick={() => setKnowledge({ kind: 'document', title: '', body: '' })}><FileText className="size-4" />New document</Button><Button disabled={!editing.id} onClick={() => setKnowledge({ kind: 'fact', title: '', body: '' })}><Plus className="size-4" />Add fact</Button></div></div><div className="divide-y border-y">{knowledgePages.pageRows.map(k => <div key={k.id} className="flex items-start gap-3 py-4"><BookOpen className="mt-1 size-4 shrink-0 text-primary" /><div className="min-w-0 flex-1"><Button variant="link" className="h-auto max-w-full justify-start p-0 text-left whitespace-normal" onClick={() => { if (k.kind === 'fact' || k.kind === 'document') setKnowledge({ id: k.id, kind: k.kind, title: k.title, body: k.body }); }}>{k.title}</Button><p className="mt-1 line-clamp-2 break-words text-sm text-muted-foreground">{k.body}</p></div><Badge variant="secondary">{k.kind}</Badge><Button variant="ghost" size="icon" title="Delete knowledge" aria-label={`Delete ${k.title}`} onClick={async () => { if (!confirm(`Delete ${k.title}?`)) return; try { await removeKnowledge({ data: { id: k.id } }); await refresh(); } catch (e) { toast.error((e as Error).message); } }}><Trash2 className="size-4" /></Button></div>)}{!knowledgeRows.length && <div className="py-12 text-center text-muted-foreground">No approved knowledge</div>}</div><ListPagination {...knowledgePages} /></TabsContent>
      <TabsContent value="campaigns" className="mt-6 space-y-7">{([
        { title: 'Sales sequences', kind: 'email_sequences' as const, rows: data.email },
        { title: 'LinkedIn campaigns', kind: 'linkedin_campaigns' as const, rows: data.linkedin },
        { title: 'Marketing email', kind: 'email_campaigns' as const, rows: data.marketing },
        { title: 'Mailboxes', kind: 'mailboxes' as const, rows: data.mailboxes },
      ]).map(group => <section key={group.kind}><h2 className="mb-3 font-semibold">{group.title}</h2><div className="divide-y border-y">{group.rows.map(row => <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><span className="min-w-0 break-words text-sm">{row.name}</span><Select disabled={!editing.id || !manager} value={row.project_id ?? 'none'} onValueChange={async value => { try { await assign({ data: { id: row.id, kind: group.kind, projectId: value === 'none' ? null : value } }); await refresh(); toast.success('Project assignment saved'); } catch (e) { toast.error((e as Error).message); } }}><SelectTrigger className="w-52" aria-label={`Project for ${row.name}`}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Unassigned</SelectItem>{data.projects.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent></Select></div>)}{!group.rows.length && <p className="py-4 text-sm text-muted-foreground">No records</p>}</div></section>)}</TabsContent>
    </Tabs>
    <Dialog open={!!knowledge} onOpenChange={open => { if (!open) setKnowledge(null); }}><DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>{knowledge?.id ? 'Edit' : 'New'} {knowledge?.kind}</DialogTitle></DialogHeader>{knowledge && <div className="space-y-4"><div className="space-y-2"><Label htmlFor="knowledge-title">Title</Label><Input id="knowledge-title" value={knowledge.title} maxLength={200} onChange={e => setKnowledge({ ...knowledge, title: e.target.value })} /></div><div className="space-y-2"><Label htmlFor="knowledge-body">Content</Label><Textarea id="knowledge-body" rows={12} value={knowledge.body} maxLength={100000} onChange={e => setKnowledge({ ...knowledge, body: e.target.value })} /></div><Button disabled={busy || !editing.id || !knowledge.title.trim() || !knowledge.body.trim()} onClick={async () => { if (!editing.id) return; setBusy(true); try { await saveKnowledge({ data: { ...knowledge, projectId: editing.id } }); await refresh(); setKnowledge(null); toast.success('Knowledge saved'); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } }}><Save className="size-4" />Save knowledge</Button></div>}</DialogContent></Dialog>
  </div>;
  return <div className="space-y-6"><PageHeader title="Client projects" description="Brands & approved knowledge" children={<Button onClick={() => setEditing({ ...emptyProject, profile: { ...emptyOffering } })}><Plus className="size-4" />New project</Button>} /><div className="flex flex-wrap gap-3"><div className="relative min-w-48 flex-1"><Search className="absolute left-3 top-3 size-4 text-muted-foreground" /><Input className="pl-9" aria-label="Search projects" placeholder="Search projects" value={search} onChange={e => setSearch(e.target.value)} /></div><Select value={filter} onValueChange={setFilter}><SelectTrigger className="w-44"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem>{['draft', 'ready', 'failed', 'archived'].map(v => <SelectItem key={v} value={v}>{v}</SelectItem>)}</SelectContent></Select></div><div className="divide-y border-y">{pages.pageRows.map(p => <Button key={p.id} variant="ghost" className="h-auto w-full justify-start gap-4 rounded-none py-5 text-left" onClick={() => { const parsed = offeringProfileSchema.safeParse(p.profile); setEditing({ id: p.id, name: p.name, website: p.website, status: p.status === 'ready' || p.status === 'failed' || p.status === 'archived' ? p.status : 'draft', profile: parsed.success ? parsed.data : emptyOffering, competitors: p.competitors, booking_url: p.booking_url, reply_cc: p.reply_cc, personas: projectSchema.shape.personas.safeParse(p.personas).data ?? [] }); }}><FolderKanban className="size-6 shrink-0 text-primary" /><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{p.name}</span><span className="mt-1 block truncate text-sm text-muted-foreground">{p.website || 'No website'}</span></span><Badge variant={p.status === 'ready' ? 'default' : 'secondary'}>{p.status}</Badge></Button>)}{!rows.length && <div className="py-16 text-center"><FolderKanban className="mx-auto mb-4 size-9 text-muted-foreground" /><h2 className="font-semibold">No client projects</h2></div>}</div><ListPagination {...pages} /></div>;
}