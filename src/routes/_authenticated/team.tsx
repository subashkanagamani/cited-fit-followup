import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Copy, Trash2, UserPlus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useMyRole, useSession } from "@/hooks/useAuth";
import { PageHeader } from "@/components/crm/PageHeader";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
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

  return (
    <div className="space-y-6">
      <PageHeader title="Team" description="Everyone here shares this workspace. New sign-ups get their own workspace unless they join through your invite." />

      {manager && (
        <form onSubmit={invite} className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4 shadow-soft">
          <div className="min-w-56 flex-1"><label className="text-sm font-medium">Invite by email</label><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="teammate@company.com" /></div>
          <Select value={role} onValueChange={(v) => setRole(v as "member" | "admin")}>
            <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="member">Member</SelectItem>{myRole === "owner" && <SelectItem value="admin">Admin</SelectItem>}</SelectContent>
          </Select>
          <Button type="submit" disabled={busy}><UserPlus className="size-4" />Create invite</Button>
        </form>
      )}

      <div className="overflow-x-auto rounded-xl border bg-card shadow-soft">
        <Table>
          <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Role</TableHead><TableHead className="w-12" /></TableRow></TableHeader>
          <TableBody>
            {(data?.members ?? []).map((m) => (
              <TableRow key={m.user_id}>
                <TableCell className="font-medium">{m.profile?.full_name ?? "—"}</TableCell>
                <TableCell>{m.profile?.email}</TableCell>
                <TableCell>
                  {myRole === "owner" && m.role !== "owner" ? (
                    <Select value={m.role} onValueChange={(v) => run(supabase.rpc("set_workspace_member_role", { _user: m.user_id, _role: v }), "Role updated")}>
                      <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="admin">Admin</SelectItem><SelectItem value="member">Member</SelectItem></SelectContent>
                    </Select>
                  ) : <Badge variant="secondary" className="capitalize">{m.role}</Badge>}
                </TableCell>
                <TableCell>
                  {manager && m.role !== "owner" && m.user_id !== user?.id && (myRole === "owner" || m.role === "member") && (
                    <Button size="icon" variant="ghost" aria-label="Remove teammate" onClick={() => { if (confirm("Remove this teammate from the workspace?")) run(supabase.rpc("remove_workspace_member", { _user: m.user_id }), "Teammate removed"); }}><Trash2 className="size-4" /></Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {manager && (data?.invites.length ?? 0) > 0 && (
        <div className="space-y-2">
          <h2 className="text-sm font-semibold">Pending invites</h2>
          <div className="overflow-x-auto rounded-xl border bg-card shadow-soft">
            <Table>
              <TableBody>
                {data!.invites.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell>{i.email}</TableCell>
                    <TableCell><Badge variant="outline" className="capitalize">{i.role}</Badge></TableCell>
                    <TableCell className="text-muted-foreground">Expires {new Date(i.expires_at).toLocaleDateString()}</TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant="ghost" onClick={() => { navigator.clipboard.writeText(inviteLink(i.token)); toast.success("Invite link copied"); }}><Copy className="size-4" />Copy link</Button>
                      <Button size="sm" variant="ghost" onClick={() => run(supabase.rpc("revoke_workspace_invite", { _id: i.id }), "Invite cancelled")}>Cancel</Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}
    </div>
  );
}
