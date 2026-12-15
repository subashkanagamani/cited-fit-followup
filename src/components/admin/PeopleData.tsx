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
import { FIELD_LABEL, PEOPLE_FIELDS, alignRow, customKey, defaultCustom, guessMapping, unionHeaders, type CustomMap, type Mapping, type PeopleField } from '@/lib/people-db';

const errMsg = (e: unknown) => (e as Error).message;
const when = (d?: string | null) => (d ? new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

/**
 * Brevo-style mapping: one row per column in the file. Each column goes to a standard field,
 * becomes a custom attribute (named by you), or is not imported.
 */
function MappingEditor({ headers, sample, mapping, custom, onChange }: { headers: string[]; sample: string[][]; mapping: Mapping; custom: CustomMap; onChange: (m: Mapping, c: CustomMap) => void }) {
  const fieldOf = (h: string) => (Object.entries(mapping).find(([, v]) => v === h)?.[0] as PeopleField | undefined);
  const ex = (i: number) => sample.map(r => r[i]).filter(Boolean).slice(0, 2).join(' · ');
  const choose = (h: string, value: string) => {
    const m = { ...mapping }, c = { ...custom };
    const was = fieldOf(h); if (was) delete m[was];
    delete c[h];
    if (value === '__custom') c[h] = h.trim() || 'Attribute';
    else if (value !== '__skip') { const f = value as PeopleField; const prev = m[f]; if (prev) c[prev] = prev; m[f] = h; }
    onChange(m, c);
  };
  const counts = { std: Object.keys(mapping).length, custom: Object.keys(custom).length };
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">{counts.std} standard fields · {counts.custom} custom attributes · {headers.length - counts.std - counts.custom} not imported</p>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-muted-foreground"><tr><th className="p-2 font-medium">Column in your file</th><th className="p-2 font-medium">Import as</th></tr></thead>
          <tbody>{headers.map((h, i) => {
            const field = fieldOf(h);
            const value = field ?? (h in custom ? '__custom' : '__skip');
            return (
              <tr key={`${h}-${i}`} className="border-t align-top">
                <td className="p-2"><p className="font-medium">{h || <span className="text-muted-foreground">(no name)</span>}</p><p className="max-w-[16rem] truncate text-xs text-muted-foreground">{ex(i) || '—'}</p></td>
                <td className="p-2 space-y-1.5">
                  <select aria-label={`Import ${h} as`} className="h-8 w-full rounded-md border border-input bg-background px-2 text-sm" value={value} onChange={e => choose(h, e.target.value)}>
                    <optgroup label="Standard fields">{PEOPLE_FIELDS.map(f => <option key={f} value={f}>{FIELD_LABEL[f]}{mapping[f] && mapping[f] !== h ? ` (now: ${mapping[f]})` : ''}</option>)}</optgroup>
                    <optgroup label="Other"><option value="__custom">Custom attribute…</option><option value="__skip">Do not import</option></optgroup>
                  </select>
                  {value === '__custom' && <Input aria-label={`Attribute name for ${h}`} className="h-8" value={custom[h] ?? ''} placeholder="Attribute name" maxLength={60} onChange={e => onChange(mapping, { ...custom, [h]: e.target.value })} />}
                </td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
    </div>
  );
}

/** Pick which tabs (Google Sheet) or sheets (Excel file) to import. */
function TabPicker({ tabs, all, selected, allLabel, simple, onChange }: { tabs: { id: string; name: string; note: string; empty?: boolean | undefined }[]; all: boolean; selected: string[]; allLabel: string; simple?: boolean; onChange: (all: boolean, selected: string[]) => void }) {
  const usable = tabs.filter(t => !t.empty);
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <p className="text-sm font-medium">{tabs.length} {simple ? 'sheets in this file' : 'tabs found'}</p>
      {!simple && <>
      <label className="flex items-start gap-2 text-sm"><input type="radio" className="mt-1" checked={all} onChange={() => onChange(true, usable.map(t => t.id))} /><span>{allLabel}</span></label>
      <label className="flex items-start gap-2 text-sm"><input type="radio" className="mt-1" checked={!all} onChange={() => onChange(false, selected)} /><span>Only the tabs I pick</span></label>
      </>}
      <div className={`grid gap-1 sm:grid-cols-2 ${simple ? '' : 'pl-6'}`}>{tabs.map(t => (
        <label key={t.id} className={`flex items-center gap-2 text-sm ${t.empty ? 'text-muted-foreground' : ''}`}>
          <input type="checkbox" disabled={all || t.empty} checked={!t.empty && (all || selected.includes(t.id))} onChange={e => onChange(false, e.target.checked ? [...selected, t.id] : selected.filter(x => x !== t.id))} />
          <span className="truncate">{t.name || 'Untitled'}</span><span className="shrink-0 text-xs text-muted-foreground">{t.note}</span>
        </label>))}
      </div>
    </div>
  );
}

const customOk = (c: CustomMap) => Object.values(c).every(v => v.trim()) && new Set(Object.values(c).map(v => customKey(v))).size === Object.keys(c).length;
const enough = (m: Mapping) => !!(m.linkedin_url || m.email || ((m.full_name || m.first_name) && (m.company_name || m.company_domain)));

export function PeopleData() {
  const qc = useQueryClient();
  const list = useServerFn(listPeopleSources), preview = useServerFn(previewSheet), save = useServerFn(saveSheetSource), sync = useServerFn(syncPeopleSource), remove = useServerFn(deletePeopleSource);
  const start = useServerFn(startPeopleUpload), batch = useServerFn(uploadPeopleBatch);
  const { data, error } = useQuery({ queryKey: ['people-sources'], queryFn: () => list(), refetchInterval: q => (q.state.data?.sources.some(s => ['queued', 'syncing'].includes(s.status)) ? 5000 : false) });
  const [sheet, setSheet] = useState<{ url: string; name: string; info?: Awaited<ReturnType<typeof preview>> | undefined; mapping?: Mapping; custom?: CustomMap; auto: boolean; allTabs: boolean; tabs: string[] } | null>(null);
  type FileSheet = { name: string; headers: string[]; rows: string[][] };
  const [file, setFile] = useState<{ name: string; sheets: FileSheet[]; picked: string[]; headers: string[]; rows: string[][]; mapping: Mapping; custom: CustomMap } | null>(null);
  /** Merges the picked sheets of an Excel file into one list, columns matched by name. */
  const combine = (sheets: FileSheet[], picked: string[]) => {
    const use = sheets.filter(x => picked.includes(x.name));
    const headers = unionHeaders(use.map(x => x.headers));
    return { headers, rows: use.flatMap(x => x.rows.map(r => alignRow(x.headers, r, headers))) };
  };
  const pickSheets = (picked: string[]) => {
    if (!file) return;
    const { headers, rows } = combine(file.sheets, picked);
    const m = guessMapping(headers);
    setFile({ ...file, picked, headers, rows, mapping: m, custom: defaultCustom(headers, m) });
  };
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
      // Every sheet in the workbook is read; all of them are imported unless you untick some.
      const sheets: FileSheet[] = wb.SheetNames.map(n => {
        const all = (XLSX.utils.sheet_to_json(wb.Sheets[n]!, { header: 1, raw: false, defval: '' }) as unknown[][]).map(r => r.map(v => String(v ?? '')));
        return { name: n, headers: (all[0] ?? []).map(h => h.trim()), rows: all.slice(1).filter(r => r.some(v => v.trim())) };
      }).filter(x => x.headers.some(Boolean));
      if (!sheets.length) throw new Error('The first row should hold column names.');
      const picked = sheets.map(x => x.name);
      const { headers, rows } = combine(sheets, picked);
      const m = guessMapping(headers);
      setFile({ name: f.name.replace(/\.(csv|xlsx|xls)$/i, ''), sheets, picked, headers, rows, mapping: m, custom: defaultCustom(headers, m) });
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(null); }
  };

  const runUpload = async () => {
    if (!file) return;
    setBusy('upload');
    try {
      const { id, runId } = await start({ data: { name: file.name, headers: file.headers, mapping: file.mapping, custom: Object.fromEntries(Object.entries(file.custom).map(([k, v]) => [k, v.trim()])), total: file.rows.length } });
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
          <Button variant="outline" onClick={() => setSheet({ url: '', name: '', auto: true, allTabs: true, tabs: [] })}><FileSpreadsheet className="size-4" />Connect Google Sheet</Button>
          <Button asChild disabled={busy === 'read'}><label className="cursor-pointer"><Upload className="size-4" />{busy === 'read' ? 'Reading…' : 'Upload CSV / Excel'}<input type="file" accept=".csv,.xlsx,.xls" className="sr-only" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void readFile(f); }} /></label></Button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border bg-card"><table className="w-full text-left text-sm">
        <thead className="text-xs text-muted-foreground"><tr>{['Source', 'Status', 'People', 'Last synced', 'Daily sync', ''].map(h => <th key={h} className="p-3 font-medium">{h}</th>)}</tr></thead>
        <tbody>{data.sources.length === 0 ? <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">No sources yet. Connect a Google Sheet or upload an Apollo/CSV export.</td></tr> : data.sources.map(s => (
          <tr key={s.id} className="border-t">
            <td className="p-3"><p className="font-medium">{s.name}</p><p className="text-xs text-muted-foreground">{s.kind === 'google_sheet' ? `Google Sheet · ${s.all_tabs ? `all tabs (${s.tabs?.length ?? 1})` : (s.tabs?.length ?? 1) > 1 ? `${s.tabs!.length} tabs` : '1 tab'}` : 'Upload'}</p></td>
            <td className="p-3">
              <Badge variant={s.status === 'error' ? 'destructive' : s.status === 'done' ? 'default' : 'secondary'}>{s.status === 'syncing' ? `Importing${(s.tabs?.length ?? 1) > 1 ? ` · tab ${(s.tab ?? 0) + 1} of ${s.tabs!.length}` : ''} · ${s.cursor_row.toLocaleString('en-IN')} rows` : s.status === 'queued' ? 'Waiting to start' : s.status === 'done' ? 'Up to date' : s.status === 'error' ? 'Failed' : 'Idle'}</Badge>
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
            <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground"><li>In Google Sheets click <b>Share</b> → General access → <b>Anyone with the link</b> (Viewer).</li><li>Copy the link from the address bar and paste it here. All tabs are found automatically; you can pick which ones to import.</li><li>Row 1 of each tab must hold the column names. Columns with the same name in different tabs are treated as the same column.</li></ol>
            <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
              <div><Label htmlFor="sheet-url">Sheet link</Label><Input id="sheet-url" value={sheet.url} onChange={e => setSheet({ ...sheet, url: e.target.value.trim(), info: undefined })} placeholder="https://docs.google.com/spreadsheets/d/…/edit#gid=0" /></div>
              <Button className="self-end" disabled={!sheet.url || busy === 'preview'} onClick={async () => { setBusy('preview'); try { const info = await preview({ data: { url: sheet.url } }); setSheet({ ...sheet, info, mapping: info.mapping, custom: info.custom, name: sheet.name || 'Google Sheet', allTabs: true, tabs: info.tabs.filter(t => !t.empty).map(t => t.gid) }); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(null); } }}>{busy === 'preview' ? 'Reading…' : 'Read columns'}</Button>
            </div>
            {sheet.info && sheet.mapping && <>
              <div><Label htmlFor="sheet-name">Name</Label><Input id="sheet-name" value={sheet.name} onChange={e => setSheet({ ...sheet, name: e.target.value })} /></div>
              {sheet.info.tabs.length > 1 && <TabPicker tabs={sheet.info.tabs.map(t => ({ id: t.gid, name: t.name, note: t.empty ? 'empty' : `${t.columns} columns`, empty: t.empty }))} all={sheet.allTabs} selected={sheet.tabs} allLabel="All tabs, including tabs you add later (re-checked on every sync)" onChange={(all, tabs) => setSheet({ ...sheet, allTabs: all, tabs })} />}
              {sheet.info.truncated && <p className="text-xs text-muted-foreground">Only the first 60 tabs are shown here; with "All tabs" every tab is still imported.</p>}
              {!sheet.allTabs && !sheet.tabs.length && <p className="text-sm text-destructive">Pick at least one tab.</p>}
              <p className="text-sm text-muted-foreground">Each column is matched to a field. Change any that are wrong, keep extra columns as custom attributes (rename them if you like), or choose Do not import.</p>
              <MappingEditor headers={sheet.info.headers} sample={sheet.info.sample} mapping={sheet.mapping} custom={sheet.custom ?? {}} onChange={(m, c) => setSheet({ ...sheet, mapping: m, custom: c })} />
              {!customOk(sheet.custom ?? {}) && <p className="text-sm text-destructive">Every custom attribute needs a name, and two attributes can't share the same name.</p>}
              <label className="flex items-center gap-2 text-sm"><Switch checked={sheet.auto} onCheckedChange={v => setSheet({ ...sheet, auto: v })} />Re-sync every day, so edits in the sheet show up here</label>
              {!enough(sheet.mapping) && <p className="text-sm text-destructive">Map a LinkedIn URL or email column, or a name plus company, so people can be told apart.</p>}
              <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setSheet(null)}>Cancel</Button><Button disabled={!enough(sheet.mapping) || !customOk(sheet.custom ?? {}) || busy === 'save' || (!sheet.allTabs && !sheet.tabs.length)} onClick={async () => { setBusy('save'); try { const { id } = await save({ data: { name: sheet.name, sheetId: sheet.info!.sheetId, gid: sheet.info!.gid, headers: sheet.info!.headers, mapping: sheet.mapping!, custom: Object.fromEntries(Object.entries(sheet.custom ?? {}).map(([k, v]) => [k, v.trim()])), autoSync: sheet.auto, allTabs: sheet.allTabs && sheet.info!.tabs.length > 1, tabs: (() => { const info = sheet.info!; const ts = info.tabs.filter(t => !t.empty && (sheet.allTabs || sheet.tabs.includes(t.gid))); return (ts.length ? ts : [{ gid: info.gid, name: '' }]).map(t => ({ gid: t.gid, name: t.name })); })() } }); await sync({ data: { id } }).catch(() => undefined); toast.success('Import started. Large sheets take a few minutes.'); setSheet(null); refresh(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(null); } }}>{busy === 'save' ? 'Starting…' : 'Save and import'}</Button></div>
            </>}
          </div>}
        </SheetContent>
      </Sheet>

      <Sheet open={!!file} onOpenChange={o => !o && busy !== 'upload' && setFile(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
          <SheetHeader><SheetTitle>Upload {file?.rows.length.toLocaleString('en-IN')} rows</SheetTitle></SheetHeader>
          {file && <div className="mt-4 space-y-4">
            <div><Label htmlFor="file-name">Name</Label><Input id="file-name" value={file.name} onChange={e => setFile({ ...file, name: e.target.value })} /></div>
            {file.sheets.length > 1 && <TabPicker tabs={file.sheets.map(x => ({ id: x.name, name: x.name, note: `${x.rows.length.toLocaleString('en-IN')} rows` }))} all={false} simple selected={file.picked} allLabel="" onChange={(_, picked) => pickSheets(picked)} />}
            <MappingEditor headers={file.headers} sample={file.rows.slice(0, 5)} mapping={file.mapping} custom={file.custom} onChange={(m, c) => setFile({ ...file, mapping: m, custom: c })} />
            {!customOk(file.custom) && <p className="text-sm text-destructive">Every custom attribute needs a name, and two attributes can't share the same name.</p>}
            {!enough(file.mapping) && <p className="text-sm text-destructive">Map a LinkedIn URL or email column, or a name plus company.</p>}
            {progress && <p className="text-sm">{progress}</p>}
            <div className="flex justify-end gap-2"><Button variant="outline" disabled={busy === 'upload'} onClick={() => setFile(null)}>Cancel</Button><Button disabled={!enough(file.mapping) || !customOk(file.custom) || busy === 'upload' || !file.name.trim() || !file.picked.length} onClick={() => void runUpload()}>{busy === 'upload' ? 'Importing… keep this tab open' : 'Import'}</Button></div>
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
