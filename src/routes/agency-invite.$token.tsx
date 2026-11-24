import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { queryOptions, useQuery, useSuspenseQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AppLogo } from '@/components/crm/AppLogo';
import { supabase } from '@/integrations/supabase/client';
import { getAgencyInvite } from '@/lib/agency-invites.functions';
import { pageHead } from '@/lib/page-head';
const inviteOptions = (token: string) => queryOptions({ queryKey: ['agency-invite', token], queryFn: () => getAgencyInvite({ data: { token } }) });
export const Route = createFileRoute('/agency-invite/$token')({
  head: () => pageHead('Join an agency client', 'Accept a verified invitation to one authorized RevoLogic agency client workspace.'),
  loader: ({ context, params }) => /^[a-f0-9]{64}$/.test(params.token) ? context.queryClient.ensureQueryData(inviteOptions(params.token)) : null,
  component: AgencyInvite,
});
function AgencyInvite() {
  const { token } = Route.useParams();
  if (!/^[a-f0-9]{64}$/.test(token)) return <div className="p-8">Invalid invitation</div>;
  return <Invitation token={token} />;
}
function Invitation({ token }: { token: string }) {
  const { data } = useSuspenseQuery(inviteOptions(token));
  const { data: session } = useQuery({ queryKey: ['session'], queryFn: async () => (await supabase.auth.getSession()).data.session, staleTime: Infinity });
  const qc = useQueryClient(), navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const valid = data?.status === 'pending' && !data.expired;
  return <main className="grid min-h-dvh place-items-center bg-background p-6"><div className="w-full max-w-md space-y-5"><AppLogo /><h1 className="text-2xl font-semibold">{valid ? `Join ${data.client_name}` : 'Invitation unavailable'}</h1>{valid ? <><p className="text-sm text-muted-foreground">{data.agency_name} · {data.role}</p>{session ? <Button className="w-full" disabled={busy} onClick={async () => { setBusy(true); try { await qc.cancelQueries(); const { error } = await supabase.rpc('accept_agency_invite', { _token: token }); if (error) throw error; qc.clear(); await navigate({ to: '/agency', replace: true }); toast.success('Agency client joined'); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } }}>Accept invitation</Button> : <Button asChild className="w-full"><Link to="/auth" search={{ redirect: `/agency-invite/${token}` }}>Sign in to join</Link></Button>}</> : <Button asChild variant="outline"><Link to="/auth">Sign in</Link></Button>}</div></main>;
}