import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireOrgPermission, hasRolePermission } from "@/lib/permissions";
import { ensureProjectWorkflow } from "@/lib/workflow-defaults";
import { ProjectIssuesClient } from "./project-issues-client";

export default async function SingleProjectPage({
  params,
}: {
  params: { orgSlug: string; projectKey: string };
}) {
  const org = await db.organization.findUnique({
    where: { slug: params.orgSlug },
  });

  if (!org) notFound();

  const { user, membership } = await requireOrgPermission(
    org.id,
    "project:view"
  );

  const project = await db.project.findUnique({
    where: { key: params.projectKey.toUpperCase() },
    include: {
      lead: { select: { id: true, name: true, email: true } },
      customFields: {
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!project || project.organizationId !== org.id) {
    notFound();
  }

  await ensureProjectWorkflow(project.id);

  const [
    issues,
    members,
    workflowStatuses,
    workflowTransitions,
    sprints,
    recentActivities,
  ] = await Promise.all([
    db.issue.findMany({
      where: { projectId: project.id },
      include: {
        assignee: { select: { id: true, name: true, email: true, image: true } },
        reporter: { select: { id: true, name: true, email: true, image: true } },
        epic: { select: { id: true, key: true, summary: true } },
        parent: { select: { id: true, key: true, summary: true } },
        sprint: { select: { id: true, name: true, status: true } },
        _count: {
          select: {
            comments: true,
            subtasks: true,
            votes: true,
            watchers: true,
            attachments: true,
          },
        },
      },
      orderBy: { number: "desc" },
    }),
    db.organizationMember.findMany({
      where: { organizationId: org.id },
      include: {
        user: { select: { id: true, name: true, email: true } },
      },
      orderBy: { joinedAt: "asc" },
    }),
    db.workflowStatus.findMany({
      where: { projectId: project.id },
      orderBy: { order: "asc" },
    }),
    db.workflowTransition.findMany({
      where: { projectId: project.id },
      orderBy: { createdAt: "asc" },
    }),
    db.sprint.findMany({
      where: { projectId: project.id },
      orderBy: { order: "asc" },
    }),
    db.issueActivity.findMany({
      where: {
        issue: { projectId: project.id },
      },
      include: {
        issue: { select: { key: true } },
        actor: { select: { name: true, email: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
  ]);

  return (
    <ProjectIssuesClient
      orgSlug={org.slug}
      currentUserId={user.id}
      userRole={membership.role}
      canCreateIssue={hasRolePermission(membership.role, "issue:create")}
      canUpdateIssue={hasRolePermission(membership.role, "issue:update")}
      canManageSprints={hasRolePermission(membership.role, "sprint:manage")}
      canManageBoard={hasRolePermission(membership.role, "board:manage")}
      canManageCustomFields={hasRolePermission(
        membership.role,
        "custom_field:manage"
      )}
      project={{
        id: project.id,
        organizationId: project.organizationId,
        name: project.name,
        key: project.key,
        description: project.description || "",
        status: project.status,
        leadName: project.lead?.name || project.lead?.email || "Unassigned",
        availableComponents: project.availableComponents,
        availableVersions: project.availableVersions,
      }}
      workflowStatuses={workflowStatuses.map((s) => ({
        id: s.id,
        name: s.name,
        key: s.key,
        category: s.category,
        color: s.color,
        order: s.order,
        wipLimit: s.wipLimit,
      }))}
      workflowTransitions={workflowTransitions.map((t) => ({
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
      sprints={sprints.map((sp) => ({
        id: sp.id,
        name: sp.name,
        goal: sp.goal || "",
        status: sp.status,
        startDate: sp.startDate ? sp.startDate.toISOString() : "",
        endDate: sp.endDate ? sp.endDate.toISOString() : "",
        completedAt: sp.completedAt ? sp.completedAt.toISOString() : "",
        order: sp.order,
      }))}
      recentActivities={recentActivities.map((act) => ({
        id: act.id,
        issueKey: act.issue.key,
        actorName: act.actor.name || act.actor.email,
        action: act.action,
        field: act.field || "",
        oldValue: act.oldValue || "",
        newValue: act.newValue || "",
        createdAt: act.createdAt.toISOString(),
      }))}
      customFields={project.customFields.map((cf) => ({
        id: cf.id,
        name: cf.name,
        fieldKey: cf.fieldKey,
        fieldType: cf.fieldType,
        options: cf.options,
        required: cf.required,
      }))}
      members={members.map((m) => ({
        userId: m.user.id,
        name: m.user.name || m.user.email,
        email: m.user.email,
      }))}
      issues={issues.map((issue) => ({
        id: issue.id,
        number: issue.number,
        key: issue.key,
        summary: issue.summary,
        description: issue.description || "",
        type: issue.type,
        status: issue.status,
        priority: issue.priority,
        resolution: issue.resolution,
        reporterId: issue.reporterId,
        reporterName: issue.reporter.name || issue.reporter.email,
        assigneeId: issue.assigneeId || "",
        assigneeName: issue.assignee
          ? issue.assignee.name || issue.assignee.email
          : "Unassigned",
        epicId: issue.epicId || "",
        epicKey: issue.epic?.key || "",
        epicSummary: issue.epic?.summary || "",
        parentId: issue.parentId || "",
        parentKey: issue.parent?.key || "",
        sprintId: issue.sprintId || "",
        sprintName: issue.sprint?.name || "",
        boardOrder: issue.boardOrder,
        backlogOrder: issue.backlogOrder,
        labels: issue.labels,
        components: issue.components,
        fixVersion: issue.fixVersion || "",
        startDate: issue.startDate ? issue.startDate.toISOString() : "",
        dueDate: issue.dueDate ? issue.dueDate.toISOString() : "",
        storyPoints: issue.storyPoints,
        originalEstimateMinutes: issue.originalEstimateMinutes,
        remainingEstimateMinutes: issue.remainingEstimateMinutes,
        timeSpentMinutes: issue.timeSpentMinutes,
        customFieldValues:
          (issue.customFieldValues as Record<string, unknown>) || {},
        commentsCount: issue._count.comments,
        subtasksCount: issue._count.subtasks,
        votesCount: issue._count.votes,
        watchersCount: issue._count.watchers,
        attachmentsCount: issue._count.attachments,
        createdAt: issue.createdAt.toISOString(),
      }))}
    />
  );
}
