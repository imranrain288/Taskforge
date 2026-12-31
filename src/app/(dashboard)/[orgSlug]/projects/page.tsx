import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireOrgPermission, hasRolePermission } from "@/lib/permissions";
import { ProjectsClient } from "./projects-client";

export default async function ProjectsPage({
  params,
}: {
  params: { orgSlug: string };
}) {
  const org = await db.organization.findUnique({
    where: { slug: params.orgSlug },
  });

  if (!org) notFound();

  const { membership } = await requireOrgPermission(org.id, "project:view");

  const [projects, members] = await Promise.all([
    db.project.findMany({
      where: { organizationId: org.id },
      include: {
        lead: {
          select: { id: true, name: true, email: true },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    db.organizationMember.findMany({
      where: { organizationId: org.id },
      include: {
        user: { select: { id: true, name: true, email: true } },
      },
    }),
  ]);

  return (
    <ProjectsClient
      organization={{
        id: org.id,
        name: org.name,
        slug: org.slug,
      }}
      userRole={membership.role}
      canCreate={hasRolePermission(membership.role, "project:create")}
      canUpdate={hasRolePermission(membership.role, "project:update")}
      canArchive={hasRolePermission(membership.role, "project:archive")}
      projects={projects.map((p) => ({
        id: p.id,
        name: p.name,
        key: p.key,
        description: p.description || "",
        status: p.status,
        leadId: p.leadId || "",
        leadName: p.lead?.name || p.lead?.email || "Unassigned",
        createdAt: p.createdAt.toISOString(),
      }))}
      members={members.map((m) => ({
        userId: m.user.id,
        name: m.user.name || m.user.email,
      }))}
    />
  );
}

