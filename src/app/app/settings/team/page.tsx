import type { Metadata } from "next";
import { requireOrgContext } from "@/server/auth/session";
import { listMembers } from "@/server/modules/organizations";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { InviteForm } from "./invite-form";
import { RevokeButton } from "./revoke-button";

export const metadata: Metadata = { title: "Team" };

export default async function TeamPage() {
  const ctx = await requireOrgContext("members:read");
  const members = await listMembers(ctx);
  const canManage = ctx.permissions.has("members:manage");
  return (
    <div className="grid gap-6">
      <div className="overflow-hidden rounded-xl border bg-card">
        <Table>
          <TableHeader><TableRow><TableHead>Member</TableHead><TableHead>Role</TableHead><TableHead>Status</TableHead>{canManage && <TableHead className="sr-only">Actions</TableHead>}</TableRow></TableHeader>
          <TableBody>
            {members.map((m) => {
              const name = m.user?.name ?? m.inviteEmail ?? "Invited user";
              return (
                <TableRow key={m.id}>
                  <TableCell><p className="font-medium">{name}</p><p className="text-xs text-muted-foreground">{m.user?.email ?? m.inviteEmail}</p></TableCell>
                  <TableCell>{m.role.name}{m.extraPermissions.includes("billing:read") && <span className="text-xs text-muted-foreground"> + billing</span>}</TableCell>
                  <TableCell><Badge variant={m.status === "ACTIVE" ? "success" : "warning"}>{m.status === "ACTIVE" ? "Active" : "Invited"}</Badge></TableCell>
                  {canManage && <TableCell className="text-right">{m.id !== ctx.memberId && <RevokeButton memberId={m.id} name={name} />}</TableCell>}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      {canManage && <InviteForm canInviteOwner={ctx.roleKey === "org.owner"} />}
    </div>
  );
}
