import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireOrgPermission, hasRolePermission } from "@/lib/permissions";
import { MembersClient } from "./members-client";

export default async function MembersPage({
  params,
}: {
  params: { orgSlug: string };
}) {
  const org = await db.organization.findUnique({
    where: { slug: params.orgSlug },
  });

  if (!org) notFound();

  const { user, membership } = await requireOrgPermission(org.id, "org:view");

  const [members, invitations] = await Promise.all([
    db.organizationMember.findMany({
      where: { organizationId: org.id },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            image: true,
            timezone: true,
          },
        },
      },
      orderBy: { joinedAt: "asc" },
    }),
    db.invitation.findMany({
      where: { organizationId: org.id, status: "PENDING" },
      include: {
        invitedBy: { select: { name: true, email: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

  return (
    <MembersClient
      organization={{
        id: org.id,
        name: org.name,
        slug: org.slug,
        inviteLink: `${appUrl}/invite/${org.inviteCode}`,
      }}
      currentUserId={user.id}
      currentUserRole={membership.role}
      canInvite={hasRolePermission(membership.role, "org:invite")}
      canManageMembers={hasRolePermission(
        membership.role,
        "org:manage_members"
      )}
      members={members.map((m) => ({
        id: m.id,
        userId: m.user.id,
        name: m.user.name || "Unnamed User",
        email: m.user.email,
        image: m.user.image || "",
        timezone: m.user.timezone,
        role: m.role,
        joinedAt: m.joinedAt.toISOString(),
      }))}
      invitations={invitations.map((inv) => ({
        id: inv.id,
        email: inv.email,
        role: inv.role,
        token: inv.token,
        inviteUrl: `${appUrl}/invite/${inv.token}`,
        invitedBy: inv.invitedBy.name || inv.invitedBy.email,
        expiresAt: inv.expiresAt.toISOString(),
      }))}
    />
  );
}

