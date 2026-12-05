import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, Plus, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { personalizeMessage } from '@/lib/linkedin-rules';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';

/** Reply snippets are separate from campaign workflows: insertion never sends a reply. */
export function ReplyTemplates({ onInsert, contact, disabled = false }: { onInsert: (body: string) => void; contact?: Record<string, unknown> | null; disabled?: boolean }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false), [editing, setEditing] = useState<string | null>(null), [form, setForm] = useState(false);
  const [name, setName] = useState(''), [body, setBody] = useState(''), [busy, setBusy] = useState(false);
  const templates = useQuery({ queryKey: ['reply-templates'], enabled: open, queryFn: async () => { const r = await supabase.from('reply_templates').select('id,name,body').order('name').limit(500); if (r.error) throw r.error; return r.data; } });
  const save = async () => {
    if (!name.trim() || !body.trim()) return;
    setBusy(true);
    try { const r = editing ? await supabase.from('reply_templates').update({ name: name.trim(), body: body.trim(), updated_at: new Date().toISOString() }).eq('id', editing).select('id').single() : await supabase.from('reply_templates').insert({ name: name.trim(), body: body.trim() }); if (r.error) throw r.error; await qc.invalidateQueries({ queryKey: ['reply-templates'] }); setForm(false); toast.success('Reply template saved'); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const remove = async (id: string) => { if (!confirm('Delete this reply template?')) return; const r = await supabase.from('reply_templates').delete().eq('id', id).select('id'); if (r.error) toast.error(r.error.message); else if (!r.data?.length) toast.error('Only its creator or a manager can delete this template'); else { await qc.invalidateQueries({ queryKey: ['reply-templates'] }); toast.success('Reply template deleted'); } };
  return <><Button variant="outline" size="sm" disabled={disabled} onClick={() => setOpen(true)}><FileText />Templates</Button><Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[85dvh] max-w-xl overflow-y-auto"><DialogTitle>Reply templates</DialogTitle><DialogDescription>Saved replies</DialogDescription>
    {form ? <div className="space-y-4"><label className="block space-y-1 text-sm">Name<Input aria-label="Reply template name" maxLength={80} value={name} onChange={e => setName(e.target.value)} /></label><label className="block space-y-1 text-sm">Reply<Textarea aria-label="Reply template text" rows={6} maxLength={4000} value={body} onChange={e => setBody(e.target.value)} /></label><div className="flex flex-wrap gap-2">{['first_name','company','job_title'].map(t => <Button key={t} variant="outline" size="sm" onClick={() => setBody(b => `${b}{{${t}}}`)}>{`{{${t}}}`}</Button>)}</div><div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setForm(false)}>Cancel</Button><Button disabled={busy || !name.trim() || !body.trim()} onClick={save}>Save template</Button></div></div> : <><Button variant="outline" className="self-start" onClick={() => { setEditing(null); setName(''); setBody(''); setForm(true); }}><Plus />New template</Button>{templates.error && <p role="alert" className="text-sm text-destructive">Unable to load templates.</p>}<ul className="divide-y">{templates.data?.map(t => <li key={t.id} className="py-4"><div className="flex items-center gap-2"><h3 className="min-w-0 flex-1 font-semibold">{t.name}</h3><Button variant="ghost" size="icon" aria-label={`Edit ${t.name}`} onClick={() => { setEditing(t.id); setName(t.name); setBody(t.body); setForm(true); }}><Pencil /></Button><Button variant="ghost" size="icon" aria-label={`Delete ${t.name}`} onClick={() => remove(t.id)}><Trash2 /></Button></div><p className="my-2 whitespace-pre-wrap break-words text-sm text-muted-foreground">{personalizeMessage(t.body, contact ?? null)}</p><Button variant="secondary" size="sm" onClick={() => { onInsert(personalizeMessage(t.body, contact ?? null)); setOpen(false); }}>Insert reply</Button></li>)}</ul>{!templates.isPending && !templates.data?.length && <p className="py-6 text-center text-sm text-muted-foreground">No reply templates yet.</p>}</>}
  </DialogContent></Dialog></>;
}
