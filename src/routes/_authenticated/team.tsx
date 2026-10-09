import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useMyRole, useSession } from "@/hooks/useAuth";
import { PageHeader } from "@/components/crm/PageHeader";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/_authenticated/team")({
  head: () => ({ meta: [{ title: "Team — RevoLogic" }, { name: "description", content: "Manage teammates and workspace roles." }, { property: "og:title", content: "Team — RevoLogic" }, { property: "og:description", content: "Manage teammates and workspace roles." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: TeamPage,
});

type Role = "owner" | "admin" | "employee";

function TeamPage() {
  const { user } = useSession();
  const { data: myRole } = useMyRole(user?.id);
  const qc = useQueryClient();
  const { data = [] } = useQuery({
    queryKey: ["team"],
    queryFn: async () => {
      const [{ data: p }, { data: r }] = await Promise.all([
        supabase.from("profiles").select("*").order("created_at"),
        supabase.from("user_roles").select("*"),
      ]);
      return (p ?? []).map((x) => ({ ...x, role: (r ?? []).find((y) => y.user_id === x.id)?.role ?? "employee" }));
    },
  });

  const setRole = async (userId: string, role: Role) => {
    await supabase.from("user_roles").delete().eq("user_id", userId);
    const { error } = await supabase.from("user_roles").insert({ user_id: userId, role });
    if (error) toast.error(error.message); else toast.success("Role updated");
    qc.invalidateQueries();
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Team" description="Teammates join by signing up. Owners and admins can delete anyone's records; employees only their own." />
      <div className="overflow-hidden rounded-xl border bg-card shadow-soft">
        <Table>
          <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Role</TableHead></TableRow></TableHeader>
          <TableBody>
            {data.map((m) => (
              <TableRow key={m.id}>
                <TableCell className="font-medium">{m.full_name}</TableCell>
                <TableCell>{m.email}</TableCell>
                <TableCell>
                  {myRole === "owner" && m.id !== user?.id ? (
                    <Select value={m.role} onValueChange={(v) => setRole(m.id, v as Role)}>
                      <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="owner">Owner</SelectItem><SelectItem value="admin">Admin</SelectItem><SelectItem value="employee">Employee</SelectItem></SelectContent>
                    </Select>
                  ) : <Badge variant="secondary" className="capitalize">{m.role}</Badge>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
