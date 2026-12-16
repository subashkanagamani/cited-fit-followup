import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Copy, Trash2, UserPlus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useMyRole, useSession } from "@/hooks/useAuth";
import { SettingsPage, SettingsSection } from "@/components/crm/SettingsLayout";
import { initials } from "@/lib/dates";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/_authenticated/team")({
  head: () => ({ meta: [{ title: "Team — RevoLogic" }, { name: "description", content: "Invite teammates to your workspace and manage their roles." }, { property: "og:title", content: "Team — RevoLogic" }, { property: "og:description", content: "Invite teammates to your workspace and manage their roles." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: TeamPage,
});

const inviteLink = (token: string) => `${window.location.origin}/invite/${token}`;

function TeamPage() {
  const { user } = useSession();
  const { data: myRole } = useMyRole(user?.id);
  const qc = useQueryClient();
  const manager = myRole === "owner" || myRole === "admin";
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"member" | "admin">("member");
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ["team"],
    queryFn: async () => {
      const { data: ws } = await supabase.rpc("current_workspace_id");
      if (!ws) return { members: [], invites: [] };
      const [{ data: m, error }, { data: p }, { data: i }] = await Promise.all([
        supabase.from("saas_workspace_members").select("user_id,role,created_at").eq("workspace_id", ws).order("created_at"),
        supabase.from("profiles").select("id,full_name,email"),
        supabase.from("saas_workspace_invites").select("*").eq("workspace_id", ws).eq("status", "pending").order("created_at", { ascending: false }),
      ]);
      if (error) throw error;
      return {
        members: (m ?? []).map((x) => ({ ...x, profile: (p ?? []).find((y) => y.id === x.user_id) })),
        invites: i ?? [],
      };
    },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["team"] });

  const invite = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { data: token, error } = await supabase.rpc("create_workspace_invite", { _email: email, _role: role });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    await navigator.clipboard?.writeText(inviteLink(token as string)).catch(() => {});
    toast.success("Invite created — link copied. Send it to your teammate.");
    setEmail("");
    refresh();
  };
  const run = async (p: PromiseLike<{ error: { message: string } | null }>, ok: string) => {
    const { error } = await p;
    if (error) toast.error(error.message); else toast.success(ok);
    refresh();
  };

  const who = (m: { user_id: string; profile?: { full_name?: string | null; email?: string | null } | null | undefined }) => {
    const mine = m.user_id === user?.id;
    const name = m.profile?.full_name || (mine ? String(user?.user_metadata?.['full_name'] ?? '') : '') || '';
    const mail = m.profile?.email || (mine ? user?.email ?? '' : '');
    return { name: name || mail || 'Teammate', mail: name ? mail : '', mine };
  };
  return (
    <SettingsPage title="Team" description="Everyone here shares this workspace.">
      <SettingsSection title="Members" description={`${data?.members.length ?? 0} ${(data?.members.length ?? 0) === 1 ? 'person' : 'people'}`} flush>
        <div className="divide-y">
          {(data?.members ?? []).map((m) => { const w = who(m); return (
            <div key={m.user_id} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-xs font-semibold text-primary">{initials(w.name)}</span>
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{w.name}{w.mine && <span className="font-normal text-muted-foreground"> (you)</span>}</p>{w.mail && <p className="truncate text-sm text-muted-foreground">{w.mail}</p>}</div>
              {myRole === "owner" && m.role !== "owner" ? (
                <Select value={m.role} onValueChange={(v) => run(supabase.rpc("set_workspace_member_role", { _user: m.user_id, _role: v }), "Role updated")}>
                  <SelectTrigger className="h-8 w-28" aria-label={`Role of ${w.name}`}><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="admin">Admin</SelectItem><SelectItem value="member">Member</SelectItem></SelectContent>
                </Select>
              ) : <span className="w-28 text-sm capitalize text-muted-foreground">{m.role}</span>}
              <span className="w-9">{manager && m.role !== "owner" && m.user_id !== user?.id && (myRole === "owner" || m.role === "member") && (
                removing === m.user_id
                  ? null
                  : <Button size="icon" variant="ghost" className="size-8" aria-label={`Remove ${w.name}`} onClick={() => setRemoving(m.user_id)}><Trash2 className="size-4" /></Button>
              )}</span>
              {removing === m.user_id && <div className="flex w-full items-center justify-end gap-2 text-sm"><span className="text-muted-foreground">Remove {w.name} from this workspace?</span><Button size="sm" variant="destructive" onClick={() => { setRemoving(null); run(supabase.rpc("remove_workspace_member", { _user: m.user_id }), "Teammate removed"); }}>Remove</Button><Button size="sm" variant="ghost" onClick={() => setRemoving(null)}>Cancel</Button></div>}
            </div>
          ); })}
        </div>
      </SettingsSection>

      {manager && (
        <SettingsSection title="Invite a teammate" description="They join this workspace when they open the invite link.">
          <form onSubmit={invite} className="flex flex-wrap items-center gap-2 py-4">
            <Input className="min-w-56 flex-1" aria-label="Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="teammate@company.com" />
            <Select value={role} onValueChange={(v) => setRole(v as "member" | "admin")}>
              <SelectTrigger className="w-32" aria-label="Role"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="member">Member</SelectItem>{myRole === "owner" && <SelectItem value="admin">Admin</SelectItem>}</SelectContent>
            </Select>
            <Button type="submit" disabled={busy}><UserPlus className="size-4" />Invite</Button>
          </form>
        </SettingsSection>
      )}

      {manager && (data?.invites.length ?? 0) > 0 && (
        <SettingsSection title="Pending invites" flush>
          <div className="divide-y">
            {data!.invites.map((i) => (
              <div key={i.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                <span className="min-w-0 flex-1 truncate font-medium">{i.email}</span>
                <span className="capitalize text-muted-foreground">{i.role}</span>
                <span className="text-muted-foreground">Expires {new Date(i.expires_at).toLocaleDateString()}</span>
                <Button size="sm" variant="ghost" onClick={() => { navigator.clipboard.writeText(inviteLink(i.token)); toast.success("Invite link copied"); }}><Copy className="size-4" />Copy link</Button>
                <Button size="sm" variant="ghost" onClick={() => run(supabase.rpc("revoke_workspace_invite", { _id: i.id }), "Invite cancelled")}>Cancel</Button>
              </div>
            ))}
          </div>
        </SettingsSection>
      )}
    </SettingsPage>
  );
}
