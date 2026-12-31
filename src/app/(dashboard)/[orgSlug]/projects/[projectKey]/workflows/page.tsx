import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireOrgPermission, hasRolePermission } from "@/lib/permissions";
import { ensureProjectWorkflow } from "@/lib/workflow-defaults";
import { WorkflowEditorClient } from "./workflow-editor-client";

export default async function ProjectWorkflowsPage({
  params,
}: {
  params: { orgSlug: string; projectKey: string };
}) {
  const org = await db.organization.findUnique({
    where: { slug: params.orgSlug },
  });

  if (!org) notFound();

  const { membership } = await requireOrgPermission(org.id, "workflow:view");

  const project = await db.project.findUnique({
    where: { key: params.projectKey.toUpperCase() },
  });

  if (!project || project.organizationId !== org.id) {
    notFound();
  }

  // Ensure default workflow statuses & transitions exist for this project
  await ensureProjectWorkflow(project.id);

  const [statuses, transitions, issues] = await Promise.all([
    db.workflowStatus.findMany({
      where: { projectId: project.id },
      orderBy: { order: "asc" },
    }),
    db.workflowTransition.findMany({
      where: { projectId: project.id },
      orderBy: { createdAt: "asc" },
    }),
    db.issue.findMany({
      where: { projectId: project.id },
      select: { status: true },
    }),
  ]);

  // Count how many issues are in each status
  const statusCounts: Record<string, number> = {};
  for (const iss of issues) {
    statusCounts[iss.status] = (statusCounts[iss.status] || 0) + 1;
  }

  return (
    <WorkflowEditorClient
      orgSlug={org.slug}
      userRole={membership.role}
      canManage={hasRolePermission(membership.role, "workflow:manage")}
      project={{
        id: project.id,
        key: project.key,
        name: project.name,
      }}
      statuses={statuses.map((s) => ({
        id: s.id,
        name: s.name,
        key: s.key,
        category: s.category,
        color: s.color,
        order: s.order,
        issueCount: statusCounts[s.key] || 0,
      }))}
      transitions={transitions.map((t) => ({
        id: t.id,
        name: t.name,
        fromStatusKey: t.fromStatusKey,
        toStatusKey: t.toStatusKey,
        allowedRoles: t.allowedRoles,
        onlyAssignee: t.onlyAssignee,
        onlyReporter: t.onlyReporter,
        requiredFields: t.requiredFields,
        requireSubtasksClosed: t.requireSubtasksClosed,
        requireNoBlockerLinks: t.requireNoBlockerLinks,
        autoAssignTo: t.autoAssignTo,
        autoSetResolution: t.autoSetResolution,
        clearResolution: t.clearResolution,
        clearRemainingEstimate: t.clearRemainingEstimate,
      }))}
    />
  );
}

