"use server";

import { revalidatePath } from "next/cache";
import { Role, IssueType, IssuePriority, ProjectStatus } from "@prisma/client";
import { db } from "@/lib/db";
import {
  requireAuthUser,
  requireOrgPermission,
  AuthorizationError,
} from "@/lib/permissions";
import {
  updateMemberRoleSchema,
  removeMemberSchema,
  updateProjectAdminStatusSchema,
  exportIssuesSchema,
  importIssuesCsvSchema,
} from "@/lib/validators";
import { logAuditEvent } from "@/lib/audit";
import { sanitizeCsvField } from "@/lib/sanitize";
import { broadcastRealtimeEvent } from "@/lib/realtime";
import type { ActionResponse } from "./auth.actions";

export async function getAdminOverviewAction(orgSlug: string): Promise<
  ActionResponse<{
    totalMembers: number;
    totalProjects: number;
    totalIssues: number;
    twoFactorAdoptionCount: number;
    members: Array<{
      id: string;
      role: Role;
      joinedAt: Date;
      user: {
        id: string;
        name: string | null;
        email: string;
        image: string | null;
        twoFactorEnabled: boolean;
      };
    }>;
    projects: Array<{
      id: string;
      name: string;
      key: string;
      status: ProjectStatus;
      issueCounter: number;
      lead: { id: string; name: string | null; email: string } | null;
      _count: { issues: number };
    }>;
    recentAuditLogs: Array<{
      id: string;
      action: string;
      entityType: string;
      details: string | null;
      ipAddress: string | null;
      createdAt: Date;
      user: { id: string; name: string | null; email: string };
    }>;
  }>
> {
  try {
    const user = await requireAuthUser();

    const org = await db.organization.findUnique({
      where: { slug: orgSlug },
      select: { id: true },
    });

    if (!org) {
      return { success: false, error: "Workspace not found." };
    }

    // Require OWNER or ADMIN
    await requireOrgPermission(org.id, "org:update");

    const [members, projects, totalIssues, recentAuditLogs] = await Promise.all([
      db.organizationMember.findMany({
        where: { organizationId: org.id },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              image: true,
              twoFactorEnabled: true,
            },
          },
        },
        orderBy: { joinedAt: "asc" },
      }),
      db.project.findMany({
        where: { organizationId: org.id },
        include: {
          lead: { select: { id: true, name: true, email: true } },
          _count: { select: { issues: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      db.issue.count({ where: { organizationId: org.id } }),
      db.auditLog.findMany({
        where: { organizationId: org.id },
        orderBy: { createdAt: "desc" },
        take: 15,
        include: {
          user: { select: { id: true, name: true, email: true } },
        },
      }),
    ]);

    const twoFactorAdoptionCount = members.filter(
      (m) => m.user.twoFactorEnabled
    ).length;

    return {
      success: true,
      data: {
        totalMembers: members.length,
        totalProjects: projects.length,
        totalIssues,
        twoFactorAdoptionCount,
        members,
        projects,
        recentAuditLogs,
      },
    };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to load admin overview." };
  }
}

export async function updateMemberRoleAction(
  rawInput: unknown
): Promise<ActionResponse> {
  try {
    const user = await requireAuthUser();
    const parsed = updateMemberRoleSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { success: false, error: "Invalid role update data." };
    }

    const { organizationId, memberId, role } = parsed.data;

    // Only OWNER can modify roles
    const { membership, organization } = await requireOrgPermission(
      organizationId,
      "org:delete"
    );

    const targetMember = await db.organizationMember.findUnique({
      where: { id: memberId },
      include: { user: true },
    });

    if (!targetMember || targetMember.organizationId !== organizationId) {
      return { success: false, error: "Member not found." };
    }

    if (targetMember.userId === user.id) {
      return { success: false, error: "You cannot change your own workspace role." };
    }

    await db.organizationMember.update({
      where: { id: memberId },
      data: { role },
    });

    await logAuditEvent({
      organizationId,
      userId: user.id,
      action: "USER_ROLE_CHANGED",
      entityType: "USER",
      entityId: targetMember.userId,
      details: `Changed role of ${targetMember.user.email} from ${targetMember.role} to ${role}`,
    });

    revalidatePath(`/${organization.slug}/admin`, "layout");

    return {
      success: true,
      message: `Updated role for ${targetMember.user.name || targetMember.user.email} to ${role}.`,
    };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to update member role." };
  }
}

export async function removeMemberAction(
  rawInput: unknown
): Promise<ActionResponse> {
  try {
    const user = await requireAuthUser();
    const parsed = removeMemberSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { success: false, error: "Invalid member input." };
    }

    const { organizationId, memberId } = parsed.data;

    const { organization } = await requireOrgPermission(
      organizationId,
      "org:manage_members"
    );

    const targetMember = await db.organizationMember.findUnique({
      where: { id: memberId },
      include: { user: true },
    });

    if (!targetMember || targetMember.organizationId !== organizationId) {
      return { success: false, error: "Member not found." };
    }

    if (targetMember.role === Role.OWNER) {
      return { success: false, error: "Cannot remove workspace Owner." };
    }

    await db.organizationMember.delete({ where: { id: memberId } });

    await logAuditEvent({
      organizationId,
      userId: user.id,
      action: "MEMBER_REMOVED",
      entityType: "USER",
      entityId: targetMember.userId,
      details: `Removed ${targetMember.user.email} from workspace.`,
    });

    revalidatePath(`/${organization.slug}/admin`, "layout");

    return { success: true, message: "Member removed from workspace." };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to remove member." };
  }
}

export async function updateProjectStatusAction(
  rawInput: unknown
): Promise<ActionResponse> {
  try {
    const user = await requireAuthUser();
    const parsed = updateProjectAdminStatusSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { success: false, error: "Invalid project status data." };
    }

    const { projectId, status } = parsed.data;

    const project = await db.project.findUnique({
      where: { id: projectId },
      include: { organization: true },
    });

    if (!project) {
      return { success: false, error: "Project not found." };
    }

    await requireOrgPermission(project.organizationId, "project:archive");

    await db.project.update({
      where: { id: projectId },
      data: { status },
    });

    await logAuditEvent({
      organizationId: project.organizationId,
      userId: user.id,
      action: "PROJECT_ARCHIVED",
      entityType: "PROJECT",
      entityId: project.id,
      details: `Changed project [${project.key}] status to ${status}.`,
    });

    revalidatePath(`/${project.organization.slug}/admin`, "layout");

    return {
      success: true,
      message: `Project ${project.key} is now ${status.toLowerCase()}.`,
    };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to update project status." };
  }
}

export async function exportIssuesAction(
  rawInput: unknown
): Promise<
  ActionResponse<{
    filename: string;
    content: string;
    mimeType: string;
  }>
> {
  try {
    const user = await requireAuthUser();
    const parsed = exportIssuesSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { success: false, error: "Invalid export parameters." };
    }

    const { organizationId, projectId, format } = parsed.data;

    const { organization } = await requireOrgPermission(
      organizationId,
      "project:view"
    );

    const issues = await db.issue.findMany({
      where: {
        organizationId,
        ...(projectId ? { projectId } : {}),
      },
      include: {
        project: { select: { key: true, name: true } },
        assignee: { select: { name: true, email: true } },
        reporter: { select: { name: true, email: true } },
      },
      orderBy: { number: "asc" },
    });

    await logAuditEvent({
      organizationId,
      userId: user.id,
      action: "DATA_EXPORTED",
      entityType: "WORKSPACE",
      details: `Exported ${issues.length} issues in ${format.toUpperCase()} format.`,
    });

    const timestamp = new Date().toISOString().slice(0, 10);

    if (format === "json") {
      const jsonStr = JSON.stringify(issues, null, 2);
      return {
        success: true,
        data: {
          filename: `taskforge-export-${organization.slug}-${timestamp}.json`,
          content: jsonStr,
          mimeType: "application/json",
        },
      };
    }

    // CSV format
    const headers = [
      "Key",
      "Summary",
      "Type",
      "Status",
      "Priority",
      "Resolution",
      "Assignee",
      "Reporter",
      "StoryPoints",
      "DueDate",
      "Labels",
      "CreatedAt",
    ];

    const rows = issues.map((i) => [
      sanitizeCsvField(i.key),
      sanitizeCsvField(i.summary),
      sanitizeCsvField(i.type),
      sanitizeCsvField(i.status),
      sanitizeCsvField(i.priority),
      sanitizeCsvField(i.resolution || ""),
      sanitizeCsvField(i.assignee?.email || ""),
      sanitizeCsvField(i.reporter.email),
      sanitizeCsvField(i.storyPoints ?? ""),
      sanitizeCsvField(i.dueDate ? i.dueDate.toISOString().slice(0, 10) : ""),
      sanitizeCsvField(i.labels.join(";")),
      sanitizeCsvField(i.createdAt.toISOString()),
    ]);

    const csvContent = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");

    return {
      success: true,
      data: {
        filename: `taskforge-export-${organization.slug}-${timestamp}.csv`,
        content: csvContent,
        mimeType: "text/csv; charset=utf-8",
      },
    };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to export data." };
  }
}

export async function importIssuesCsvAction(
  rawInput: unknown
): Promise<
  ActionResponse<{
    totalRows: number;
    importedCount: number;
    errors: string[];
  }>
> {
  try {
    const user = await requireAuthUser();
    const parsed = importIssuesCsvSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { success: false, error: "Invalid CSV import data." };
    }

    const { organizationId, projectId, csvData } = parsed.data;

    const { organization } = await requireOrgPermission(
      organizationId,
      "issue:create"
    );

    const project = await db.project.findUnique({
      where: { id: projectId },
    });

    if (!project || project.organizationId !== organizationId) {
      return { success: false, error: "Target project not found." };
    }

    // Basic CSV line splitting
    const lines = csvData
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length < 2) {
      return {
        success: false,
        error: "CSV must contain a header row and at least one data row.",
      };
    }

    const headerTokens = lines[0].split(",").map((h) => h.replace(/^"|"$/g, "").trim().toLowerCase());
    const summaryIdx = headerTokens.findIndex((h) => h.includes("summary") || h.includes("title"));

    if (summaryIdx === -1) {
      return {
        success: false,
        error: "CSV must include a 'Summary' or 'Title' column.",
      };
    }

    const typeIdx = headerTokens.findIndex((h) => h === "type");
    const priorityIdx = headerTokens.findIndex((h) => h === "priority");
    const descIdx = headerTokens.findIndex((h) => h.includes("desc"));
    const storyPointsIdx = headerTokens.findIndex((h) => h.includes("story") || h.includes("point"));

    let importedCount = 0;
    const errors: string[] = [];

    for (let i = 1; i < lines.length; i++) {
      try {
        const tokens = lines[i].split(",").map((t) => t.replace(/^"|"$/g, "").trim());
        const summary = tokens[summaryIdx];
        if (!summary) continue;

        const rawType = typeIdx !== -1 ? tokens[typeIdx]?.toUpperCase() : "TASK";
        const rawPriority = priorityIdx !== -1 ? tokens[priorityIdx]?.toUpperCase() : "MEDIUM";
        const description = descIdx !== -1 ? tokens[descIdx] : null;
        const storyPoints = storyPointsIdx !== -1 && !isNaN(parseInt(tokens[storyPointsIdx], 10))
          ? parseInt(tokens[storyPointsIdx], 10)
          : null;

        const type = Object.values(IssueType).includes(rawType as any) ? (rawType as IssueType) : IssueType.TASK;
        const priority = Object.values(IssuePriority).includes(rawPriority as any) ? (rawPriority as IssuePriority) : IssuePriority.MEDIUM;

        const updatedProject = await db.project.update({
          where: { id: project.id },
          data: { issueCounter: { increment: 1 } },
        });

        const key = `${updatedProject.key}-${updatedProject.issueCounter}`;

        await db.issue.create({
          data: {
            organizationId,
            projectId: project.id,
            number: updatedProject.issueCounter,
            key,
            summary: summary.slice(0, 200),
            description,
            type,
            priority,
            status: "TODO",
            reporterId: user.id,
            storyPoints,
          },
        });

        importedCount++;
      } catch (rowErr) {
        errors.push(`Row ${i + 1}: Failed to import (${rowErr instanceof Error ? rowErr.message : "Invalid data"})`);
      }
    }

    await logAuditEvent({
      organizationId,
      userId: user.id,
      action: "DATA_IMPORTED",
      entityType: "PROJECT",
      entityId: project.id,
      details: `Bulk imported ${importedCount} issues into [${project.key}] via CSV.`,
    });

    // Real-time broadcast
    broadcastRealtimeEvent(`org-${organizationId}`, "board:card-moved", {
      projectId: project.id,
    }).catch((e) => console.error(e));

    revalidatePath(`/${organization.slug}/projects/${project.key}`, "layout");

    return {
      success: true,
      message: `Imported ${importedCount} issues successfully.`,
      data: {
        totalRows: lines.length - 1,
        importedCount,
        errors,
      },
    };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to import CSV." };
  }
}
