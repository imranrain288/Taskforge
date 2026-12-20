"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Mail,
  Link2,
  Copy,
  RefreshCw,
  Trash2,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import { Role } from "@prisma/client";
import { toast } from "sonner";
import {
  inviteMemberByEmailAction,
  regenerateInviteLinkAction,
  updateMemberRoleAction,
  removeMemberAction,
} from "@/actions/org.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface MemberItem {
  id: string;
  userId: string;
  name: string;
  email: string;
  image: string;
  timezone: string;
  role: Role;
  joinedAt: string;
}

interface InvitationItem {
  id: string;
  email: string;
  role: Role;
  token: string;
  inviteUrl: string;
  invitedBy: string;
  expiresAt: string;
}

interface MembersClientProps {
  organization: {
    id: string;
    name: string;
    slug: string;
    inviteLink: string;
  };
  currentUserId: string;
  currentUserRole: Role;
  canInvite: boolean;
  canManageMembers: boolean;
  members: MemberItem[];
  invitations: InvitationItem[];
}

export function MembersClient({
  organization,
  currentUserId,
  currentUserRole,
  canInvite,
  canManageMembers,
  members,
  invitations,
}: MembersClientProps) {
  const router = useRouter();
  const [inviteEmail, setInviteEmail] = React.useState("");
  const [inviteRole, setInviteRole] = React.useState<Role>(Role.MEMBER);
  const [sendingInvite, setSendingInvite] = React.useState(false);
  const [shareLink, setShareLink] = React.useState(organization.inviteLink);

  const handleInviteByEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingInvite(true);
    const res = await inviteMemberByEmailAction({
      organizationId: organization.id,
      email: inviteEmail,
      role: inviteRole,
    });
    setSendingInvite(false);

    if (!res.success) {
      toast.error(res.error || "Could not send invitation.");
      return;
    }

    toast.success(res.message);
    setInviteEmail("");
    router.refresh();
  };

  const handleCopyLink = async (url: string) => {
    await navigator.clipboard.writeText(url);
    toast.success("Invite link copied to clipboard!");
  };

  const handleRegenerateLink = async () => {
    const res = await regenerateInviteLinkAction(organization.id);
    if (!res.success || !res.data) {
      toast.error(res.error || "Could not regenerate link.");
      return;
    }
    const origin = window.location.origin;
    setShareLink(`${origin}/invite/${res.data.inviteCode}`);
    toast.success(res.message);
    router.refresh();
  };

  const handleRoleChange = async (memberId: string, newRole: Role) => {
    const res = await updateMemberRoleAction({
      organizationId: organization.id,
      memberId,
      role: newRole,
    });
    if (!res.success) {
      toast.error(res.error || "Failed to update role.");
      return;
    }
    toast.success(res.message);
    router.refresh();
  };

  const handleRemoveMember = async (memberId: string) => {
    const res = await removeMemberAction({
      organizationId: organization.id,
      memberId,
    });
    if (!res.success) {
      toast.error(res.error || "Failed to remove member.");
      return;
    }
    toast.success(res.message);
    router.refresh();
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Members & Role Permissions
        </h1>
        <p className="text-sm text-muted-foreground">
          Manage workspace access for {organization.name}. Server RBAC enforces{" "}
          <strong>Owner</strong>, <strong>Admin</strong>,{" "}
          <strong>Member</strong>, and <strong>Viewer</strong> permissions.
        </p>
      </div>

      {/* Invite Section (Only visible to ADMIN / OWNER) */}
      {canInvite && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <UserPlus className="h-4 w-4 text-primary" />
                <span>Invite Member by Email</span>
              </CardTitle>
              <CardDescription>
                Send a personalized invite link with a pre-assigned role
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleInviteByEmail} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="invite-email">Email Address</Label>
                  <Input
                    id="invite-email"
                    type="email"
                    placeholder="teammate@acme.dev"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="invite-role">Role</Label>
                  <select
                    id="invite-role"
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as Role)}
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
                  >
                    <option value={Role.ADMIN}>
                      ADMIN — Manage projects & members
                    </option>
                    <option value={Role.MEMBER}>
                      MEMBER — Create & edit project work
                    </option>
                    <option value={Role.VIEWER}>
                      VIEWER — Read-only access
                    </option>
                  </select>
                </div>
                <Button type="submit" disabled={sendingInvite} className="w-full">
                  <Mail className="mr-2 h-4 w-4" />
                  {sendingInvite ? "Sending..." : "Send Email Invite"}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Link2 className="h-4 w-4 text-primary" />
                <span>Invite via Shared Link</span>
              </CardTitle>
              <CardDescription>
                Anyone with this link can join {organization.name} as a{" "}
                <strong>MEMBER</strong>
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="shared-invite-link">Workspace Invite URL</Label>
                <div className="flex gap-2">
                  <Input id="shared-invite-link" value={shareLink} readOnly />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleCopyLink(shareLink)}
                  >
                    <Copy className="mr-1.5 h-4 w-4" />
                    Copy
                  </Button>
                </div>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleRegenerateLink}
              >
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                Reset Shared Invite Link
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Active Members List */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Workspace Members ({members.length})
          </CardTitle>
          <CardDescription>
            Roles are verified on the server for every mutation
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="divide-y rounded-lg border">
            {members.map((m) => {
              const initials = m.name
                .split(" ")
                .map((n) => n[0])
                .join("")
                .toUpperCase()
                .slice(0, 2);

              const isSelf = m.userId === currentUserId;

              return (
                <div
                  key={m.id}
                  className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center"
                >
                  <div className="flex items-center gap-3">
                    <Avatar className="h-9 w-9 border">
                      {m.image && <AvatarImage src={m.image} alt={m.name} />}
                      <AvatarFallback>{initials}</AvatarFallback>
                    </Avatar>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold">{m.name}</span>
                        {isSelf && (
                          <Badge variant="outline" className="text-[10px]">
                            You
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {m.email} • {m.timezone}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {canManageMembers ? (
                      <select
                        aria-label={`Role for ${m.name}`}
                        value={m.role}
                        onChange={(e) =>
                          handleRoleChange(m.id, e.target.value as Role)
                        }
                        disabled={
                          m.role === Role.OWNER &&
                          currentUserRole !== Role.OWNER
                        }
                        className="h-8 rounded-md border border-input bg-background px-2.5 text-xs font-medium shadow-sm"
                      >
                        <option value={Role.OWNER}>OWNER</option>
                        <option value={Role.ADMIN}>ADMIN</option>
                        <option value={Role.MEMBER}>MEMBER</option>
                        <option value={Role.VIEWER}>VIEWER</option>
                      </select>
                    ) : (
                      <Badge variant="secondary">{m.role}</Badge>
                    )}

                    {canManageMembers && !isSelf && (
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleRemoveMember(m.id)}
                        aria-label={`Remove ${m.name}`}
                        className="text-destructive hover:text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Pending Email Invitations */}
      {invitations.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Pending Email Invitations ({invitations.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="divide-y rounded-lg border">
              {invitations.map((inv) => (
                <div
                  key={inv.id}
                  className="flex flex-col justify-between gap-2 p-3.5 sm:flex-row sm:items-center"
                >
                  <div>
                    <p className="text-sm font-medium">{inv.email}</p>
                    <p className="text-xs text-muted-foreground">
                      Invited by {inv.invitedBy} as{" "}
                      <strong>{inv.role}</strong>
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleCopyLink(inv.inviteUrl)}
                  >
                    <Copy className="mr-1.5 h-3.5 w-3.5" />
                    Copy Invite Link
                  </Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Role Permissions Matrix Reference */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-4 w-4 text-primary" />
            <span>Server-Enforced Role Permissions Matrix</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 text-xs sm:grid-cols-4">
            <div className="rounded-lg border p-3">
              <p className="font-bold text-foreground">OWNER</p>
              <p className="mt-1 text-muted-foreground">
                Full control over workspace settings, billing, owners, admins,
                projects, and archiving.
              </p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="font-bold text-foreground">ADMIN</p>
              <p className="mt-1 text-muted-foreground">
                Can create/archive projects, update workspace settings, and
                invite or manage Members & Viewers.
              </p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="font-bold text-foreground">MEMBER</p>
              <p className="mt-1 text-muted-foreground">
                Can view workspace, edit project details, and create/transition
                issues.
              </p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="font-bold text-foreground">VIEWER</p>
              <p className="mt-1 text-muted-foreground">
                Read-only access to projects and boards. Cannot mutate projects
                or workspace settings.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

