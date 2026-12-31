import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireOrgPermission, hasRolePermission } from "@/lib/permissions";
import { WorkspaceSettingsClient } from "./settings-client";

export default async function WorkspaceSettingsPage({
  params,
}: {
  params: { orgSlug: string };
}) {
  const org = await db.organization.findUnique({
    where: { slug: params.orgSlug },
  });

  if (!org) notFound();

  const { membership } = await requireOrgPermission(org.id, "org:view");
  const canUpdate = hasRolePermission(membership.role, "org:update");

  const [projects, orgMembers] = await Promise.all([
    db.project.findMany({
      where: { organizationId: org.id },
      select: { id: true, name: true, key: true },
      orderBy: { name: "asc" },
    }),
    db.organizationMember.findMany({
      where: { organizationId: org.id },
      include: {
        user: { select: { id: true, name: true, email: true } },
      },
    }),
  ]);

  const members = orgMembers.map((m) => ({
    id: m.user.id,
    name: m.user.name,
    email: m.user.email,
  }));

  return (
    <WorkspaceSettingsClient
      organization={{
        id: org.id,
        name: org.name,
        slug: org.slug,
        description: org.description || "",
      }}
      userRole={membership.role}
      canUpdate={canUpdate}
      projects={projects}
      members={members}
    />
  );
}
