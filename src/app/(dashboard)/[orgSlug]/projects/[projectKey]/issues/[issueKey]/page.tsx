import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireOrgPermission, hasRolePermission } from "@/lib/permissions";
import { ensureProjectWorkflow } from "@/lib/workflow-defaults";
import { IssueDetailClient } from "./issue-detail-client";

export default async function IssueDetailPage({
  params,
}: {
  params: { orgSlug: string; projectKey: string; issueKey: string };
}) {
  const org = await db.organization.findUnique({
    where: { slug: params.orgSlug },
  });

  if (!org) notFound();

  const { user, membership } = await requireOrgPermission(org.id, "issue:view");

  const issue = await db.issue.findUnique({
    where: { key: params.issueKey.toUpperCase() },
    include: {
      project: {
        include: {
          customFields: { orderBy: { createdAt: "asc" } },
        },
      },
      reporter: { select: { id: true, name: true, email: true, image: true } },
      assignee: { select: { id: true, name: true, email: true, image: true } },
      epic: { select: { id: true, key: true, summary: true, status: true } },
      epicIssues: {
        select: {
          id: true,
          key: true,
          summary: true,
          type: true,
          status: true,
          priority: true,
          storyPoints: true,
        },
        orderBy: { number: "asc" },
      },
      parent: { select: { id: true, key: true, summary: true, type: true } },
      subtasks: {
        select: {
          id: true,
          key: true,
          summary: true,
          status: true,
          priority: true,
          assignee: { select: { name: true, email: true } },
        },
        orderBy: { number: "asc" },
      },
      outgoingLinks: {
        include: {
          targetIssue: {
            select: {
              id: true,
              key: true,
              summary: true,
              type: true,
              status: true,
              priority: true,
            },
          },
        },
      },
      incomingLinks: {
        include: {
          sourceIssue: {
            select: {
              id: true,
              key: true,
              summary: true,
              type: true,
              status: true,
              priority: true,
            },
          },
        },
      },
      comments: {
        include: {
          author: { select: { id: true, name: true, email: true, image: true } },
        },
        orderBy: { createdAt: "asc" },
      },
      attachments: {
        include: {
          uploadedBy: { select: { id: true, name: true, email: true } },
        },
        orderBy: { createdAt: "desc" },
      },
      watchers: {
        include: {
          user: { select: { id: true, name: true, email: true } },
        },
      },
      votes: {
        include: {
          user: { select: { id: true, name: true, email: true } },
        },
      },
      workLogs: {
        include: {
          author: { select: { id: true, name: true, email: true } },
        },
        orderBy: { startedAt: "desc" },
      },
      activities: {
        include: {
          actor: { select: { id: true, name: true, email: true } },
        },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!issue || issue.organizationId !== org.id) {
    notFound();
  }

  await ensureProjectWorkflow(issue.projectId);

  const [projectIssues, members, workflowStatuses, workflowTransitions] =
    await Promise.all([
      db.issue.findMany({
        where: { projectId: issue.projectId },
        select: { id: true, key: true, summary: true, type: true },
        orderBy: { number: "desc" },
      }),
      db.organizationMember.findMany({
        where: { organizationId: org.id },
        include: { user: { select: { id: true, name: true, email: true } } },
      }),
      db.workflowStatus.findMany({
        where: { projectId: issue.projectId },
        orderBy: { order: "asc" },
      }),
      db.workflowTransition.findMany({
        where: { projectId: issue.projectId },
        orderBy: { createdAt: "asc" },
      }),
    ]);

  return (
    <IssueDetailClient
      orgSlug={org.slug}
      currentUserId={user.id}
      userRole={membership.role}
      canUpdate={hasRolePermission(membership.role, "issue:update")}
      canComment={hasRolePermission(membership.role, "issue:comment")}
      project={{
        id: issue.project.id,
        organizationId: org.id,
        key: issue.project.key,
        name: issue.project.name,
        availableComponents: issue.project.availableComponents,
        availableVersions: issue.project.availableVersions,
      }}
      workflowStatuses={workflowStatuses.map((s) => ({
        id: s.id,
        name: s.name,
        key: s.key,
        category: s.category,
        color: s.color,
        order: s.order,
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
      customFields={issue.project.customFields.map((cf) => ({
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
      projectIssues={projectIssues}
      issue={{
        id: issue.id,
        key: issue.key,
        summary: issue.summary,
        description: issue.description || "",
        type: issue.type,
        status: issue.status,
        priority: issue.priority,
        resolution: issue.resolution,
        resolvedAt: issue.resolvedAt ? issue.resolvedAt.toISOString() : "",
        reporterId: issue.reporterId,
        reporterName: issue.reporter.name || issue.reporter.email,
        reporterEmail: issue.reporter.email,
        assigneeId: issue.assigneeId || "",
        assigneeName: issue.assignee
          ? issue.assignee.name || issue.assignee.email
          : "Unassigned",
        epicId: issue.epicId || "",
        epic: issue.epic,
        epicIssues: issue.epicIssues,
        parentId: issue.parentId || "",
        parent: issue.parent,
        subtasks: issue.subtasks.map((st) => ({
          id: st.id,
          key: st.key,
          summary: st.summary,
          status: st.status,
          priority: st.priority,
          assigneeName: st.assignee
            ? st.assignee.name || st.assignee.email
            : "Unassigned",
        })),
        labels: issue.labels,
        components: issue.components,
        fixVersion: issue.fixVersion || "",
        dueDate: issue.dueDate ? issue.dueDate.toISOString() : "",
        storyPoints: issue.storyPoints,
        originalEstimateMinutes: issue.originalEstimateMinutes,
        remainingEstimateMinutes: issue.remainingEstimateMinutes,
        timeSpentMinutes: issue.timeSpentMinutes,
        customFieldValues:
          (issue.customFieldValues as Record<string, unknown>) || {},
        outgoingLinks: issue.outgoingLinks.map((l) => ({
          id: l.id,
          linkType: l.linkType,
          target: l.targetIssue,
        })),
        incomingLinks: issue.incomingLinks.map((l) => ({
          id: l.id,
          linkType: l.linkType,
          source: l.sourceIssue,
        })),
        comments: issue.comments.map((c) => ({
          id: c.id,
          authorId: c.authorId,
          authorName: c.author.name || c.author.email,
          authorEmail: c.author.email,
          body: c.body,
          mentions: c.mentions,
          createdAt: c.createdAt.toISOString(),
          updatedAt: c.updatedAt.toISOString(),
        })),
        attachments: issue.attachments.map((att) => ({
          id: att.id,
          fileName: att.fileName,
          fileUrl: att.fileUrl,
          fileSize: att.fileSize,
          mimeType: att.mimeType,
          uploadedByName: att.uploadedBy.name || att.uploadedBy.email,
          createdAt: att.createdAt.toISOString(),
        })),
        watchers: issue.watchers.map((w) => ({
          userId: w.userId,
          name: w.user.name || w.user.email,
        })),
        votes: issue.votes.map((v) => ({
          userId: v.userId,
          name: v.user.name || v.user.email,
        })),
        workLogs: issue.workLogs.map((wl) => ({
          id: wl.id,
          authorName: wl.author.name || wl.author.email,
          timeSpentMinutes: wl.timeSpentMinutes,
          startedAt: wl.startedAt.toISOString(),
          description: wl.description || "",
        })),
        activities: issue.activities.map((act) => ({
          id: act.id,
          actorName: act.actor.name || act.actor.email,
          action: act.action,
          field: act.field || "",
          oldValue: act.oldValue || "",
          newValue: act.newValue || "",
          createdAt: act.createdAt.toISOString(),
        })),
        createdAt: issue.createdAt.toISOString(),
        updatedAt: issue.updatedAt.toISOString(),
      }}
    />
  );
}
