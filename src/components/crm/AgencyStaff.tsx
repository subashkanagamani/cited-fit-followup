import { queryOptions, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useState } from 'react';
import { UserMinus, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { listAgencyStaff, offboardAgencyMember } from '@/lib/agency.functions';

export const agencyStaffOptions = (agencyId: string) => queryOptions({ queryKey: ['agency-staff', agencyId], queryFn: () => listAgencyStaff({ data: { agencyId } }) });

export function AgencyStaff({ agencyId, currentUserId }: { agencyId: string; currentUserId: string }) {
  const { data } = useSuspenseQuery(agencyStaffOptions(agencyId)), qc = useQueryClient();
  const offboard = useServerFn(offboardAgencyMember);
  const managers = data.filter(s => s.role === 'owner' || s.role === 'admin');
  const [target, setTarget] = useState<Record<string, string>>({}), [busy, setBusy] = useState('');
  return <section className="space-y-3 border-t pt-6">
    <h2 className="flex items-center gap-2 font-semibold"><Users className="size-4 text-primary" />Agency staff</h2>
    <p className="text-sm text-muted-foreground">Offboarding removes access to every client of this agency, revokes their pending invitations and hands any client they own to the manager you choose.</p>
    <div className="divide-y border-y">{data.map(s => {
      const choices = managers.filter(m => m.user_id !== s.user_id), pick = target[s.user_id] ?? choices[0]?.user_id ?? '';
      return <div key={s.user_id} className="flex flex-wrap items-center gap-3 py-3">
        <div className="min-w-0 flex-1"><p className="break-all text-sm font-medium">{s.email ?? 'Unknown user'}{s.user_id === currentUserId && ' (you)'}</p><p className="text-xs text-muted-foreground">{s.role} · {s.client_count} client{s.client_count === 1 ? '' : 's'}</p></div>
        {s.user_id !== currentUserId && <>
          <Select value={pick} onValueChange={v => setTarget(t => ({ ...t, [s.user_id]: v }))}><SelectTrigger className="w-56" aria-label={`Transfer ownership from ${s.email}`}><SelectValue placeholder="Hand clients to…" /></SelectTrigger><SelectContent>{choices.map(m => <SelectItem key={m.user_id} value={m.user_id}>{m.email}</SelectItem>)}</SelectContent></Select>
          <Button variant="outline" size="sm" disabled={!pick || busy === s.user_id} onClick={async () => {
            if (!window.confirm(`Offboard ${s.email}? They lose access to all clients of this agency.`)) return;
            setBusy(s.user_id);
            try { const r = await offboard({ data: { agencyId, userId: s.user_id, transferTo: pick } }); await qc.invalidateQueries({ queryKey: ['agency-staff', agencyId] }); toast.success(`Offboarded; ${r.ownershipTransferred} client ownership${r.ownershipTransferred === 1 ? '' : 's'} transferred`); }
            catch (e) { toast.error((e as Error).message); } finally { setBusy(''); }
          }}><UserMinus className="size-4" />Offboard</Button>
        </>}
      </div>;
    })}</div>
  </section>;
}
