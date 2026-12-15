import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Link } from '@tanstack/react-router';
import { toast } from 'sonner';
import { FileSpreadsheet, RefreshCw, Search, Trash2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { deletePeopleSource, listPeopleSources, previewSheet, saveSheetSource, startPeopleUpload, syncPeopleSource, uploadPeopleBatch } from '@/lib/people-db.functions';
import { FIELD_LABEL, PEOPLE_FIELDS, guessMapping, type Mapping, type PeopleField } from '@/lib/people-db';

const errMsg = (e: unknown) => (e as Error).message;
const when = (d?: string | null) => (d ? new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

function MappingEditor({ headers, sample, mapping, onChange }: { headers: string[]; sample: string[][]; mapping: Mapping; onChange: (m: Mapping) => void }) {
  const ex = (h?: string) => { if (!h) return ''; const i = headers.indexOf(h); return sample.map(r => r[i]).filter(Boolean).slice(0, 2).join(' · '); };
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-muted-foreground"><tr><th className="p-2 font-medium">Field</th><th className="p-2 font-medium">Column in your file</th><th className="p-2 font-medium">Example</th></tr></thead>
        <tbody>{PEOPLE_FIELDS.map((f: PeopleField) => (
          <tr key={f} className="border-t">
            <td className="p-2 font-medium">{FIELD_LABEL[f]}</td>
            <td className="p-2"><select aria-label={`Column for ${FIELD_LABEL[f]}`} className="h-8 w-full rounded-md border border-input bg-background px-2 text-sm" value={mapping[f] ?? ''} onChange={e => { const m = { ...mapping }; if (e.target.value) m[f] = e.target.value; else delete m[f]; onChange(m); }}>
              <option value="">Not used</option>{headers.map(h => <option key={h} value={h}>{h}</option>)}
            </select></td>
            <td className="max-w-[16rem] truncate p-2 text-xs text-muted-foreground">{ex(mapping[f])}</td>
          </tr>))}
        </tbody>
      </table>
    </div>
  );
}

const enough = (m: Mapping) => !!(m.linkedin_url || m.email || ((m.full_name || m.first_name) && (m.company_name || m.company_domain)));

export function PeopleData() {
  const qc = useQueryClient();
  const list = useServerFn(listPeopleSources), preview = useServerFn(previewSheet), save = useServerFn(saveSheetSource), sync = useServerFn(syncPeopleSource), remove = useServerFn(deletePeopleSource);
  const start = useServerFn(startPeopleUpload), batch = useServerFn(uploadPeopleBatch);
  const { data, error } = useQuery({ queryKey: ['people-sources'], queryFn: () => list(), refetchInterval: q => (q.state.data?.sources.some(s => ['queued', 'syncing'].includes(s.status)) ? 5000 : false) });
  const [sheet, setSheet] = useState<{ url: string; name: string; info?: Awaited<ReturnType<typeof preview>> | undefined; mapping?: Mapping; auto: boolean } | null>(null);
  const [file, setFile] = useState<{ name: string; headers: string[]; rows: string[][]; mapping: Mapping } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [del, setDel] = useState<{ id: string; name: string } | null>(null);
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['people-sources'] }); void qc.invalidateQueries({ queryKey: ['people-search'] }); };
  useEffect(() => { if (data?.sources.some(s => s.status === 'done')) void qc.invalidateQueries({ queryKey: ['people-search'] }); }, [data, qc]);

  const readFile = async (f: File) => {
    setBusy('read');
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', dense: true });
      const ws = wb.Sheets[wb.SheetNames[0]!]!;
      const all = (XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' }) as unknown[][]).map(r => r.map(v => String(v ?? '')));
      const headers = (all[0] ?? []).map(h => h.trim());
      if (!headers.length) throw new Error('The first row should hold column names.');
      setFile({ name: f.name.replace(/\.(csv|xlsx|xls)$/i, ''), headers, rows: all.slice(1).filter(r => r.some(v => v.trim())), mapping: guessMapping(headers) });
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(null); }
  };

  const runUpload = async () => {
    if (!file) return;
    setBusy('upload');
    try {
      const { id, runId } = await start({ data: { name: file.name, headers: file.headers, mapping: file.mapping, total: file.rows.length } });
      let saved = 0;
      for (let i = 0; i < file.rows.length || i === 0; i += 1000) {
        const rows = file.rows.slice(i, i + 1000).map(r => r.slice(0, 300).map(v => v.slice(0, 2000)));
        const res = await batch({ data: { id, runId, rows, done: i + 1000 >= file.rows.length } });
        saved += res.saved;
        setProgress(`${Math.min(i + 1000, file.rows.length).toLocaleString('en-IN')} of ${file.rows.length.toLocaleString('en-IN')} rows read · ${saved.toLocaleString('en-IN')} people saved`);
        if (!file.rows.length) break;
      }
      toast.success(`${saved.toLocaleString('en-IN')} people added or updated`);
      setFile(null); refresh();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(null); setProgress(null); }
  };

  if (error) return <p className="pt-4 text-destructive">{errMsg(error)}</p>;
  if (!data) return <p className="pt-4">Loading…</p>;
  return (
    <div className="space-y-5 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="text-2xl font-semibold tabular-nums">{data.total.toLocaleString('en-IN')} people</p><p className="text-sm text-muted-foreground">Your internal database. Only platform admins can search it, from Prospects → Find people.</p></div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild><Link to="/find-people"><Search className="size-4" />Find people</Link></Button>
          <Button variant="outline" onClick={() => setSheet({ url: '', name: '', auto: true })}><FileSpreadsheet className="size-4" />Connect Google Sheet</Button>
          <Button asChild disabled={busy === 'read'}><label className="cursor-pointer"><Upload className="size-4" />{busy === 'read' ? 'Reading…' : 'Upload CSV / Excel'}<input type="file" accept=".csv,.xlsx,.xls" className="sr-only" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void readFile(f); }} /></label></Button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border bg-card"><table className="w-full text-left text-sm">
        <thead className="text-xs text-muted-foreground"><tr>{['Source', 'Status', 'People', 'Last synced', 'Daily sync', ''].map(h => <th key={h} className="p-3 font-medium">{h}</th>)}</tr></thead>
        <tbody>{data.sources.length === 0 ? <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">No sources yet. Connect a Google Sheet or upload an Apollo/CSV export.</td></tr> : data.sources.map(s => (
          <tr key={s.id} className="border-t">
            <td className="p-3"><p className="font-medium">{s.name}</p><p className="text-xs text-muted-foreground">{s.kind === 'google_sheet' ? 'Google Sheet' : 'Upload'}</p></td>
            <td className="p-3">
              <Badge variant={s.status === 'error' ? 'destructive' : s.status === 'done' ? 'default' : 'secondary'}>{s.status === 'syncing' ? `Importing · ${s.cursor_row.toLocaleString('en-IN')} rows` : s.status === 'queued' ? 'Waiting to start' : s.status === 'done' ? 'Up to date' : s.status === 'error' ? 'Failed' : 'Idle'}</Badge>
              {s.last_error && <p className="mt-1 max-w-xs text-xs text-destructive">{s.last_error}</p>}
            </td>
            <td className="p-3 tabular-nums">{s.imported_rows.toLocaleString('en-IN')}{s.total_rows ? <span className="text-xs text-muted-foreground"> of {s.total_rows.toLocaleString('en-IN')} rows</span> : null}</td>
            <td className="p-3 text-muted-foreground">{when(s.last_synced_at)}</td>
            <td className="p-3">{s.kind === 'google_sheet' ? (s.auto_sync ? 'Every day' : 'Off') : '—'}</td>
            <td className="p-3"><div className="flex justify-end gap-1">
              {s.kind === 'google_sheet' && <Button size="sm" variant="outline" disabled={!!busy || ['queued', 'syncing'].includes(s.status)} onClick={async () => { setBusy(s.id); try { await sync({ data: { id: s.id } }); toast.success('Sync started'); refresh(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(null); } }}><RefreshCw className={`size-4 ${busy === s.id ? 'animate-spin' : ''}`} />Sync now</Button>}
              <Button size="sm" variant="ghost" className="text-destructive" aria-label={`Delete ${s.name}`} onClick={() => setDel({ id: s.id, name: s.name })}><Trash2 className="size-4" /></Button>
            </div></td>
          </tr>))}
        </tbody>
      </table></div>
      <p className="text-xs text-muted-foreground">People are matched by LinkedIn URL, then email, then name + company, so re-importing updates them instead of making duplicates. Large sheets import in 5,000-row steps in the background; Google Sheets allows up to 10 million cells per file, so spread very large lists over several sheets or tabs.</p>

      <Sheet open={!!sheet} onOpenChange={o => !o && setSheet(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
          <SheetHeader><SheetTitle>Connect a Google Sheet</SheetTitle></SheetHeader>
          {sheet && <div className="mt-4 space-y-4">
            <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground"><li>In Google Sheets click <b>Share</b> → General access → <b>Anyone with the link</b> (Viewer).</li><li>Open the tab you want and copy the link from the address bar.</li><li>Paste it here. Row 1 must hold the column names.</li></ol>
            <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
              <div><Label htmlFor="sheet-url">Sheet link</Label><Input id="sheet-url" value={sheet.url} onChange={e => setSheet({ ...sheet, url: e.target.value.trim(), info: undefined })} placeholder="https://docs.google.com/spreadsheets/d/…/edit#gid=0" /></div>
              <Button className="self-end" disabled={!sheet.url || busy === 'preview'} onClick={async () => { setBusy('preview'); try { const info = await preview({ data: { url: sheet.url } }); setSheet({ ...sheet, info, mapping: info.mapping, name: sheet.name || 'Google Sheet' }); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(null); } }}>{busy === 'preview' ? 'Reading…' : 'Read columns'}</Button>
            </div>
            {sheet.info && sheet.mapping && <>
              <div><Label htmlFor="sheet-name">Name</Label><Input id="sheet-name" value={sheet.name} onChange={e => setSheet({ ...sheet, name: e.target.value })} /></div>
              <p className="text-sm text-muted-foreground">We matched the columns below. Change any that are wrong; columns you don't map are kept as extra details.</p>
              <MappingEditor headers={sheet.info.headers} sample={sheet.info.sample} mapping={sheet.mapping} onChange={m => setSheet({ ...sheet, mapping: m })} />
              <label className="flex items-center gap-2 text-sm"><Switch checked={sheet.auto} onCheckedChange={v => setSheet({ ...sheet, auto: v })} />Re-sync every day, so edits in the sheet show up here</label>
              {!enough(sheet.mapping) && <p className="text-sm text-destructive">Map a LinkedIn URL or email column, or a name plus company, so people can be told apart.</p>}
              <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setSheet(null)}>Cancel</Button><Button disabled={!enough(sheet.mapping) || busy === 'save'} onClick={async () => { setBusy('save'); try { const { id } = await save({ data: { name: sheet.name, sheetId: sheet.info!.sheetId, gid: sheet.info!.gid, headers: sheet.info!.headers, mapping: sheet.mapping!, autoSync: sheet.auto } }); await sync({ data: { id } }).catch(() => undefined); toast.success('Import started. Large sheets take a few minutes.'); setSheet(null); refresh(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(null); } }}>{busy === 'save' ? 'Starting…' : 'Save and import'}</Button></div>
            </>}
          </div>}
        </SheetContent>
      </Sheet>

      <Sheet open={!!file} onOpenChange={o => !o && busy !== 'upload' && setFile(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
          <SheetHeader><SheetTitle>Upload {file?.rows.length.toLocaleString('en-IN')} rows</SheetTitle></SheetHeader>
          {file && <div className="mt-4 space-y-4">
            <div><Label htmlFor="file-name">Name</Label><Input id="file-name" value={file.name} onChange={e => setFile({ ...file, name: e.target.value })} /></div>
            <MappingEditor headers={file.headers} sample={file.rows.slice(0, 5)} mapping={file.mapping} onChange={m => setFile({ ...file, mapping: m })} />
            {!enough(file.mapping) && <p className="text-sm text-destructive">Map a LinkedIn URL or email column, or a name plus company.</p>}
            {progress && <p className="text-sm">{progress}</p>}
            <div className="flex justify-end gap-2"><Button variant="outline" disabled={busy === 'upload'} onClick={() => setFile(null)}>Cancel</Button><Button disabled={!enough(file.mapping) || busy === 'upload' || !file.name.trim()} onClick={() => void runUpload()}>{busy === 'upload' ? 'Importing… keep this tab open' : 'Import'}</Button></div>
          </div>}
        </SheetContent>
      </Sheet>

      <AlertDialog open={!!del} onOpenChange={o => !o && setDel(null)}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Delete {del?.name}?</AlertDialogTitle><AlertDialogDescription>The people imported from this source are removed from the database. Prospects you already saved into workspaces stay.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={async () => { const d = del; setDel(null); if (!d) return; try { await remove({ data: { id: d.id } }); toast.success('Source deleted'); refresh(); } catch (e) { toast.error(errMsg(e)); } }}>Delete</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
