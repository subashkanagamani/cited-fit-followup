import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { outreachAccounts, pendingOutreachInvitations, withdrawOutreachInvitation } from '@/lib/outreach.functions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export function WithdrawInvitations() {
  const list = useServerFn(outreachAccounts);
  const pending = useServerFn(pendingOutreachInvitations);
  const withdraw = useServerFn(withdrawOutreachInvitation);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState('');
  const [quantity, setQuantity] = useState('50');
  const [order, setOrder] = useState('recent');
  const [busy, setBusy] = useState(false);
  const [completed, setCompleted] = useState(0);
  const [failure, setFailure] = useState('');
  const { data: accounts = [] } = useQuery({ queryKey: ['outreach-accounts'], queryFn: () => list() });
  const senders = accounts.filter(a => a.can_send);
  const accountId = selected || senders[0]?.id || '';
  const invitations = useQuery({
    queryKey: ['withdraw-pending-invitations', accountId], enabled: open && !!accountId, retry: false,
    queryFn: async () => {
      const items: { id: string; name: string; date: string }[] = [];
      const ids = new Set<string>();
      const cursors = new Set<string>();
      let cursor: string | undefined;
      do {
        const page = await pending({ data: { accountId, ...(cursor ? { cursor } : {}) } });
        for (const item of page.items) if (item.id && !ids.has(item.id)) { ids.add(item.id); items.push(item); }
        cursor = page.cursor ?? undefined;
        if (cursor && cursors.has(cursor)) throw new Error('Could not load all invitations. Please try again.');
        if (cursor) cursors.add(cursor);
      } while (cursor);
      return items;
    },
  });
  const count = Number(quantity);
  const valid = Number.isInteger(count) && count > 0 && count <= (invitations.data?.length ?? 0);
  const submit = async () => {
    if (!valid || busy || !invitations.data) return;
    if (invitations.data.some(i => !Number.isFinite(Date.parse(i.date)))) { setFailure('Invitation dates are unavailable, so Oldest / Recent ordering cannot be confirmed.'); return; }
    const chosen = [...invitations.data].sort((a, b) => (Date.parse(a.date) - Date.parse(b.date)) * (order === 'oldest' ? 1 : -1)).slice(0, count);
    setBusy(true); setCompleted(0); setFailure('');
    let done = 0;
    try {
      for (const item of chosen) {
        await withdraw({ data: { accountId, invitationId: item.id } });
        done++; setCompleted(done);
        qc.setQueryData<typeof chosen>(['withdraw-pending-invitations', accountId], rows => rows?.filter(row => row.id !== item.id));
      }
      toast.success(`Withdrew ${done} pending invitation${done === 1 ? '' : 's'}`);
      setOpen(false);
    } catch (e) {
      setFailure(`${done} of ${count} withdrawn. Stopped: ${e instanceof Error ? e.message : 'Withdrawal could not be confirmed.'} No automatic retry.`);
    } finally {
      setBusy(false);
      void qc.invalidateQueries({ queryKey: ['outreach-invitations', accountId] });
      void qc.invalidateQueries({ queryKey: ['account-stats'] });
    }
  };

  return <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
    <div><p className="text-xs font-medium uppercase text-muted-foreground">Pending invitations</p><p className="mt-1 text-xl font-semibold tabular-nums">{invitations.data ? invitations.data.length : '—'}</p></div>
    <Button variant="outline" onClick={() => { setOpen(true); setFailure(''); setCompleted(0); }}>Withdraw</Button>
    <Dialog open={open} onOpenChange={value => { if (!busy) setOpen(value); }}>
      <DialogContent className="max-w-[494px] gap-6 sm:p-9" onEscapeKeyDown={e => { if (busy) e.preventDefault(); }} onInteractOutside={e => { if (busy) e.preventDefault(); }}>
        <DialogHeader className="text-left"><DialogTitle>Withdraw your pending invites in bulk</DialogTitle><DialogDescription>Keep pending invites below 1,500 as a precaution—not a guarantee of account safety.</DialogDescription></DialogHeader>
        {senders.length > 1 && <Select value={accountId} onValueChange={value => { setSelected(value); setFailure(''); }} disabled={busy}><SelectTrigger aria-label="Sending account"><SelectValue /></SelectTrigger><SelectContent>{senders.map(a => <SelectItem key={a.id} value={a.id}>{a.name || 'LinkedIn account'}</SelectItem>)}</SelectContent></Select>}
        {!senders.length && <p className="text-sm text-muted-foreground">Connect a LinkedIn sending account to manage pending invitations.</p>}
        <form className="space-y-5" onSubmit={e => { e.preventDefault(); void submit(); }}>
          <label htmlFor="withdraw-quantity" className="block text-sm text-muted-foreground">How many invites would you like to withdraw:</label>
          <div className="flex flex-wrap items-center gap-5">
            <Input id="withdraw-quantity" type="number" min={1} max={invitations.data?.length || undefined} step={1} value={quantity} disabled={busy} onChange={e => setQuantity(e.target.value)} className="h-11 min-w-0 flex-1 basis-36 border-primary" />
            <RadioGroup aria-label="Invitation order" value={order} onValueChange={setOrder} disabled={busy} className="flex shrink-0 gap-5">
              {([['oldest', 'Oldest'], ['recent', 'Recent']] as const).map(([value, label]) => <label key={value} className={`flex cursor-pointer items-center gap-2 text-sm ${order === value ? 'text-primary' : 'text-foreground'}`}><RadioGroupItem value={value} />{label}</label>)}
            </RadioGroup>
          </div>
          <div aria-live="polite" className="text-xs text-muted-foreground">
            {invitations.isFetching ? 'Loading pending invitations…' : invitations.error ? null : `${invitations.data?.length ?? 0} pending invitations available.`}
            {!invitations.isFetching && !invitations.error && !valid && !!invitations.data?.length && <p className="mt-1 text-destructive">Enter a whole number between 1 and {invitations.data.length}.</p>}
          </div>
          {(failure || invitations.error) && <p role="alert" className="break-words text-sm text-destructive">{failure || invitations.error?.message}</p>}
          {invitations.error && <Button type="button" variant="outline" onClick={() => void invitations.refetch()}>Try again</Button>}
          <Button type="submit" className="h-11 w-full" disabled={!valid || busy || invitations.isFetching || !!invitations.error}>{busy ? <><Loader2 className="animate-spin" />Withdrawing {completed} / {count}…</> : 'Withdraw'}</Button>
        </form>
      </DialogContent>
    </Dialog>
  </div>;
}