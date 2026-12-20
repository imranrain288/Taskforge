"use server";

import { revalidatePath } from "next/cache";
import { Role, CustomFieldType } from "@prisma/client";
import { db } from "@/lib/db";
import { slugify, formatDurationMinutes } from "@/lib/utils";
import {
  requireOrgPermission,
  AuthorizationError,
} from "@/lib/permissions";
import {
  createIssueSchema,
  updateIssueSchema,
  createIssueLinkSchema,
  createCommentSchema,
  updateCommentSchema,
  logWorkSchema,
  addAttachmentSchema,
  createCustomFieldSchema,
  objectIdSchema,
} from "@/lib/validators";
import { dispatchNotification } from "@/lib/notifications";
import { broadcastRealtimeEvent } from "@/lib/realtime";
import { evaluateAutomationRules } from "@/lib/automation";
import { dispatchWebhooks } from "@/lib/webhooks";
import { notifySlack } from "@/lib/integrations";
import type { ActionResponse } from "./auth.actions";

/**
 * Helper to validate dynamic customFieldValues against a project's CustomFieldDefinitions.
 */
function validateCustomFieldValues(
  definitions: {
    id: string;
    name: string;
    fieldKey: string;
    fieldType: CustomFieldType;
    options: string[];
    required: boolean;
  }[],
  values: Record<string, unknown> | undefined
): {
  valid: boolean;
  error?: string;
  sanitized: Record<string, string | number | boolean | null>;
} {
  const sanitized: Record<string, string | number | boolean | null> = {};
  const inputMap = values || {};

  for (const def of definitions) {
    const rawVal = inputMap[def.fieldKey] ?? inputMap[def.id];
    const isEmpty =
      rawVal === undefined ||
      rawVal === null ||
      (typeof rawVal === "string" && rawVal.trim() === "");

    if (def.required && isEmpty) {
      return {
        valid: false,
        error: `Custom field "${def.name}" is required.`,
        sanitized,
      };
    }

    if (isEmpty) {
      sanitized[def.fieldKey] = null;
      continue;
    }

    if (def.fieldType === CustomFieldType.NUMBER) {
      const num = Number(rawVal);
      if (Number.isNaN(num)) {
        return {
          valid: false,
          error: `Custom field "${def.name}" must be a valid number.`,
          sanitized,
        };
      }
      sanitized[def.fieldKey] = num;
    } else if (def.fieldType === CustomFieldType.SELECT) {
      const strVal = String(rawVal);
      if (def.options.length > 0 && !def.options.includes(strVal)) {
        return {
          valid: false,
          error: `Invalid option "${strVal}" for custom field "${def.name}".`,
          sanitized,
        };
      }
      sanitized[def.fieldKey] = strVal;
    } else {
      sanitized[def.fieldKey] = String(rawVal).trim();
    }
  }

  return { valid: true, sanitized };
}

/**
 * Creates a new Issue with an auto-generated key (PROJ-1, PROJ-2...),
 * registers the reporter as a watcher, and records an IssueActivity log.
 */
export async function createIssueAction(
  rawInput: unknown
): Promise<ActionResponse<{ id: string; key: string }>> {
  try {
    const parsed = createIssueSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid issue data.",
      };
    }

    const data = parsed.data;

    const project = await db.project.findUnique({
      where: { id: data.projectId },
      include: { customFields: true },
    });

    if (!project) {
      return { success: false, error: "Project not found." };
    }

    if (project.status === "ARCHIVED") {
      return {
        success: false,
        error: "Cannot create issues in an archived project.",
      };
    }

    const { user, organization } = await requireOrgPermission(
      project.organizationId,
      "issue:create"
    );

    // Validate per-project custom fields on the server
    const cfValidation = validateCustomFieldValues(
      project.customFields,
      data.customFieldValues
    );
    if (!cfValidation.valid) {
      return { success: false, error: cfValidation.error };
    }

    // Atomically increment the project's issueCounter in MongoDB
    const updatedProject = await db.project.update({
      where: { id: project.id },
      data: {
        issueCounter: { increment: 1 },
      },
    });

    const issueNumber = updatedProject.issueCounter;
    const issueKey = `${project.key}-${issueNumber}`;

    const origEst = data.originalEstimateMinutes ?? null;
    const remEst =
      data.remainingEstimateMinutes !== undefined &&
      data.remainingEstimateMinutes !== null
        ? data.remainingEstimateMinutes
        : origEst;

    const issue = await db.issue.create({
      data: {
        organizationId: project.organizationId,
        projectId: project.id,
        number: issueNumber,
        key: issueKey,
        summary: data.summary,
        description: data.description || null,
        type: data.type,
        status: data.status || "TODO",
        priority: data.priority,
        resolution: data.resolution || null,
        resolvedAt: data.resolution ? new Date() : null,
        reporterId: user.id,
        assigneeId: data.assigneeId || null,
        epicId: data.epicId || null,
        parentId: data.parentId || null,
        sprintId: data.sprintId || null,
        boardOrder: issueNumber,
        backlogOrder: issueNumber,
        labels: data.labels,
        components: data.components,
        fixVersion: data.fixVersion || null,
        startDate: data.startDate ? new Date(data.startDate) : null,
        dueDate: data.dueDate ? new Date(data.dueDate) : null,
        storyPoints: data.storyPoints,
        originalEstimateMinutes: origEst,
        remainingEstimateMinutes: remEst,
        customFieldValues: cfValidation.sanitized,
      },
    });

    // Auto-add creator as an initial watcher
    await db.issueWatcher.create({
      data: {
        issueId: issue.id,
        userId: user.id,
      },
    });

    // Record creation in activity history
    await db.issueActivity.create({
      data: {
        issueId: issue.id,
        actorId: user.id,
        action: "CREATED",
        field: "Issue",
        newValue: `${issue.key} (${issue.type})`,
      },
    });

    // Phase 7: Notify assignee if assigned on creation
    if (issue.assigneeId && issue.assigneeId !== user.id) {
      dispatchNotification({
        organizationId: project.organizationId,
        recipientUserId: issue.assigneeId,
        actorId: user.id,
        type: "ASSIGNED",
        title: `Assigned to ${issue.key}: ${issue.summary}`,
        message: `${user.name || user.email} assigned you to newly created issue ${issue.key} (${issue.summary}).`,
        link: `/${organization.slug}/projects/${project.key}/issues/${issue.key}`,
        entityType: "ISSUE",
        entityId: issue.id,
      }).catch((e) => console.error("[dispatchNotification error]", e));
    }

    // Phase 7: Real-time broadcast to workspace channel
    broadcastRealtimeEvent(`org-${project.organizationId}`, "issue:created", {
      issueId: issue.id,
      key: issue.key,
      projectId: project.id,
      status: issue.status,
    }).catch((e) => console.error("[broadcastRealtimeEvent error]", e));

    // Phase 8: Automation rules evaluation
    evaluateAutomationRules({
      organizationId: project.organizationId,
      projectId: project.id,
      trigger: "ISSUE_CREATED",
      issueId: issue.id,
      actorId: user.id,
    }).catch((e) => console.error("[evaluateAutomationRules error]", e));

    // Phase 8: Outgoing webhooks dispatch
    dispatchWebhooks({
      organizationId: project.organizationId,
      projectId: project.id,
      event: "issue:created",
      payload: {
        issueId: issue.id,
        key: issue.key,
        summary: issue.summary,
        type: issue.type,
        priority: issue.priority,
        status: issue.status,
        reporter: user.name || user.email,
      },
    }).catch((e) => console.error("[dispatchWebhooks error]", e));

    // Phase 8: Slack notification
    const appUrl = process.env.NEXTAUTH_URL || "http://localhost:3000";
    notifySlack({
      organizationId: project.organizationId,
      projectId: project.id,
      issueKey: issue.key,
      summary: issue.summary,
      type: issue.type,
      priority: issue.priority,
      status: issue.status,
      assigneeName: null,
      actionText: "New Issue Created",
      linkUrl: `${appUrl}/${organization.slug}/projects/${project.key}/issues/${issue.key}`,
    }).catch((e) => console.error("[notifySlack error]", e));

    revalidatePath(`/${organization.slug}/projects/${project.key}`, "layout");

    return {
      success: true,
      message: `Issue ${issue.key} created!`,
      data: { id: issue.id, key: issue.key },
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    console.error("[createIssueAction]", error);
    return {
      success: false,
      error: "Failed to create issue.",
    };
  }
}

/**
 * Updates an Issue and records granular field-by-field history in IssueActivity.
 */
export async function updateIssueAction(
  rawInput: unknown
): Promise<ActionResponse<{ key: string }>> {
  try {
    const parsed = updateIssueSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid issue update data.",
      };
    }

    const data = parsed.data;

    const existing = await db.issue.findUnique({
      where: { id: data.issueId },
      include: {
        project: {
          include: { customFields: true },
        },
      },
    });

    if (!existing) {
      return { success: false, error: "Issue not found." };
    }

    const { user, organization } = await requireOrgPermission(
      existing.organizationId,
      "issue:update"
    );

    // Prepare update payload and audit diff list
    const updatePayload: Record<string, unknown> = {};
    const activityDiffs: {
      field: string;
      oldValue: string | null;
      newValue: string | null;
    }[] = [];

    if (data.summary !== undefined && data.summary !== existing.summary) {
      updatePayload.summary = data.summary;
      activityDiffs.push({
        field: "Summary",
        oldValue: existing.summary,
        newValue: data.summary,
      });
    }

    if (
      data.description !== undefined &&
      (data.description || null) !== existing.description
    ) {
      updatePayload.description = data.description || null;
      activityDiffs.push({
        field: "Description",
        oldValue: existing.description ? "Previous description" : "None",
        newValue: data.description ? "Updated description" : "Cleared",
      });
    }

    if (data.type !== undefined && data.type !== existing.type) {
      updatePayload.type = data.type;
      activityDiffs.push({
        field: "Issue Type",
        oldValue: existing.type,
        newValue: data.type,
      });
    }

    if (data.status !== undefined && data.status !== existing.status) {
      updatePayload.status = data.status;
      activityDiffs.push({
        field: "Status",
        oldValue: existing.status,
        newValue: data.status,
      });
    }

    if (data.priority !== undefined && data.priority !== existing.priority) {
      updatePayload.priority = data.priority;
      activityDiffs.push({
        field: "Priority",
        oldValue: existing.priority,
        newValue: data.priority,
      });
    }

    if (data.resolution !== undefined) {
      const nextRes = data.resolution || null;
      if (nextRes !== existing.resolution) {
        updatePayload.resolution = nextRes;
        updatePayload.resolvedAt = nextRes ? new Date() : null;
        activityDiffs.push({
          field: "Resolution",
          oldValue: existing.resolution || "Unresolved",
          newValue: nextRes || "Unresolved",
        });
      }
    }

    if (data.assigneeId !== undefined) {
      const nextAssignee = data.assigneeId || null;
      if (nextAssignee !== existing.assigneeId) {
        updatePayload.assigneeId = nextAssignee;
        activityDiffs.push({
          field: "Assignee",
          oldValue: existing.assigneeId || "Unassigned",
          newValue: nextAssignee || "Unassigned",
        });
      }
    }

    if (data.epicId !== undefined) {
      const nextEpic = data.epicId || null;
      if (nextEpic !== existing.epicId) {
        updatePayload.epicId = nextEpic;
        activityDiffs.push({
          field: "Epic Link",
          oldValue: existing.epicId || "None",
          newValue: nextEpic || "None",
        });
      }
    }

    if (data.parentId !== undefined) {
      const nextParent = data.parentId || null;
      if (nextParent !== existing.parentId) {
        updatePayload.parentId = nextParent;
        activityDiffs.push({
          field: "Parent Issue",
          oldValue: existing.parentId || "None",
          newValue: nextParent || "None",
        });
      }
    }

    if (data.sprintId !== undefined) {
      const nextSprint = data.sprintId || null;
      if (nextSprint !== existing.sprintId) {
        updatePayload.sprintId = nextSprint;
        activityDiffs.push({
          field: "Sprint",
          oldValue: existing.sprintId || "Backlog",
          newValue: nextSprint || "Backlog",
        });
      }
    }

    if (data.startDate !== undefined) {
      const nextStart = data.startDate ? new Date(data.startDate) : null;
      const oldIso = existing.startDate
        ? existing.startDate.toISOString().slice(0, 10)
        : null;
      const newIso = nextStart ? nextStart.toISOString().slice(0, 10) : null;
      if (oldIso !== newIso) {
        updatePayload.startDate = nextStart;
        activityDiffs.push({
          field: "Start Date",
          oldValue: oldIso || "None",
          newValue: newIso || "None",
        });
      }
    }

    if (data.labels !== undefined) {
      const oldLabels = existing.labels.join(", ");
      const newLabels = data.labels.join(", ");
      if (oldLabels !== newLabels) {
        updatePayload.labels = data.labels;
        activityDiffs.push({
          field: "Labels",
          oldValue: oldLabels || "None",
          newValue: newLabels || "None",
        });
      }
    }

    if (data.components !== undefined) {
      const oldComp = existing.components.join(", ");
      const newComp = data.components.join(", ");
      if (oldComp !== newComp) {
        updatePayload.components = data.components;
        activityDiffs.push({
          field: "Components",
          oldValue: oldComp || "None",
          newValue: newComp || "None",
        });
      }
    }

    if (data.fixVersion !== undefined) {
      const nextFix = data.fixVersion || null;
      if (nextFix !== existing.fixVersion) {
        updatePayload.fixVersion = nextFix;
        activityDiffs.push({
          field: "Fix Version",
          oldValue: existing.fixVersion || "None",
          newValue: nextFix || "None",
        });
      }
    }

    if (data.dueDate !== undefined) {
      const nextDate = data.dueDate ? new Date(data.dueDate) : null;
      const oldIso = existing.dueDate
        ? existing.dueDate.toISOString().slice(0, 10)
        : null;
      const newIso = nextDate ? nextDate.toISOString().slice(0, 10) : null;
      if (oldIso !== newIso) {
        updatePayload.dueDate = nextDate;
        activityDiffs.push({
          field: "Due Date",
          oldValue: oldIso || "None",
          newValue: newIso || "None",
        });
      }
    }

    if (
      data.storyPoints !== undefined &&
      data.storyPoints !== existing.storyPoints
    ) {
      updatePayload.storyPoints = data.storyPoints;
      activityDiffs.push({
        field: "Story Points",
        oldValue:
          existing.storyPoints !== null ? String(existing.storyPoints) : "None",
        newValue: data.storyPoints !== null ? String(data.storyPoints) : "None",
      });
    }

    if (
      data.originalEstimateMinutes !== undefined &&
      data.originalEstimateMinutes !== existing.originalEstimateMinutes
    ) {
      updatePayload.originalEstimateMinutes = data.originalEstimateMinutes;
      activityDiffs.push({
        field: "Original Estimate",
        oldValue: formatDurationMinutes(existing.originalEstimateMinutes),
        newValue: formatDurationMinutes(data.originalEstimateMinutes),
      });
    }

    if (
      data.remainingEstimateMinutes !== undefined &&
      data.remainingEstimateMinutes !== existing.remainingEstimateMinutes
    ) {
      updatePayload.remainingEstimateMinutes = data.remainingEstimateMinutes;
      activityDiffs.push({
        field: "Remaining Estimate",
        oldValue: formatDurationMinutes(existing.remainingEstimateMinutes),
        newValue: formatDurationMinutes(data.remainingEstimateMinutes),
      });
    }

    if (data.customFieldValues !== undefined) {
      const mergedValues = {
        ...((existing.customFieldValues as Record<string, unknown>) || {}),
        ...data.customFieldValues,
      };
      const cfValidation = validateCustomFieldValues(
        existing.project.customFields,
        mergedValues
      );
      if (!cfValidation.valid) {
        return { success: false, error: cfValidation.error };
      }
      updatePayload.customFieldValues = cfValidation.sanitized;
      activityDiffs.push({
        field: "Custom Fields",
        oldValue: JSON.stringify(existing.customFieldValues || {}),
        newValue: JSON.stringify(cfValidation.sanitized),
      });
    }

    if (Object.keys(updatePayload).length > 0) {
      await db.issue.update({
        where: { id: existing.id },
        data: updatePayload,
      });

      for (const diff of activityDiffs) {
        await db.issueActivity.create({
          data: {
            issueId: existing.id,
            actorId: user.id,
            action: "UPDATED_FIELD",
            field: diff.field,
            oldValue: diff.oldValue,
            newValue: diff.newValue,
          },
        });
      }

      // Phase 7: If assignee changed, notify new assignee
      if (
        typeof updatePayload.assigneeId === "string" &&
        updatePayload.assigneeId &&
        updatePayload.assigneeId !== existing.assigneeId &&
        updatePayload.assigneeId !== user.id
      ) {
        dispatchNotification({
          organizationId: existing.organizationId,
          recipientUserId: updatePayload.assigneeId,
          actorId: user.id,
          type: "ASSIGNED",
          title: `Assigned to ${existing.key}: ${existing.summary}`,
          message: `${user.name || user.email} assigned you to ${existing.key}.`,
          link: `/${organization.slug}/projects/${existing.project.key}/issues/${existing.key}`,
          entityType: "ISSUE",
          entityId: existing.id,
        }).catch((e) => console.error("[dispatchNotification error]", e));
      }

      // Phase 7: Real-time broadcast
      broadcastRealtimeEvent(`org-${existing.organizationId}`, "issue:updated", {
        issueId: existing.id,
        key: existing.key,
        projectId: existing.projectId,
        changes: updatePayload,
      }).catch((e) => console.error("[broadcastRealtimeEvent error]", e));

      // Phase 8: Automation rules evaluation
      evaluateAutomationRules({
        organizationId: existing.organizationId,
        projectId: existing.projectId,
        trigger: "ISSUE_UPDATED",
        issueId: existing.id,
        actorId: user.id,
      }).catch((e) => console.error("[evaluateAutomationRules error]", e));

      // Phase 8: Outgoing webhooks dispatch
      dispatchWebhooks({
        organizationId: existing.organizationId,
        projectId: existing.projectId,
        event: "issue:updated",
        payload: {
          issueId: existing.id,
          key: existing.key,
          summary: existing.summary,
          changes: updatePayload,
          updatedBy: user.name || user.email,
        },
      }).catch((e) => console.error("[dispatchWebhooks error]", e));
    }

    revalidatePath(
      `/${organization.slug}/projects/${existing.project.key}`,
      "layout"
    );

    return {
      success: true,
      message: `Issue ${existing.key} updated.`,
      data: { key: existing.key },
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    console.error("[updateIssueAction]", error);
    return {
      success: false,
      error: "Failed to update issue.",
    };
  }
}

/**
 * Deletes an Issue. Requires reporter ownership or ADMIN/OWNER role.
 */
export async function deleteIssueAction(
  issueId: string
): Promise<ActionResponse> {
  try {
    const idCheck = objectIdSchema.safeParse(issueId);
    if (!idCheck.success) {
      return { success: false, error: "Invalid issue ID." };
    }

    const issue = await db.issue.findUnique({
      where: { id: issueId },
      include: { project: true },
    });

    if (!issue) {
      return { success: false, error: "Issue not found." };
    }

    const { user, membership, organization } = await requireOrgPermission(
      issue.organizationId,
      "issue:delete"
    );

    const isAdminOrOwner =
      membership.role === Role.OWNER || membership.role === Role.ADMIN;

    if (!isAdminOrOwner && issue.reporterId !== user.id) {
      return {
        success: false,
        error: "Only the issue reporter or a Workspace Admin can delete this issue.",
      };
    }

    // Detach any child issues referencing this issue as epic or parent
    await db.issue.updateMany({
      where: { epicId: issue.id },
      data: { epicId: null },
    });
    await db.issue.updateMany({
      where: { parentId: issue.id },
      data: { parentId: null },
    });
    await db.issueLink.deleteMany({
      where: {
        OR: [{ sourceIssueId: issue.id }, { targetIssueId: issue.id }],
      },
    });

    await db.issue.delete({
      where: { id: issue.id },
    });

    revalidatePath(
      `/${organization.slug}/projects/${issue.project.key}`,
      "layout"
    );

    return {
      success: true,
      message: `Issue ${issue.key} deleted.`,
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    console.error("[deleteIssueAction]", error);
    return {
      success: false,
      error: "Failed to delete issue.",
    };
  }
}

/**
 * Links two issues (blocks, is blocked by, relates to, duplicates).
 */
export async function createIssueLinkAction(
  rawInput: unknown
): Promise<ActionResponse> {
  try {
    const parsed = createIssueLinkSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid link data.",
      };
    }

    const { sourceIssueId, targetIssueId, linkType } = parsed.data;

    if (sourceIssueId === targetIssueId) {
      return {
        success: false,
        error: "An issue cannot be linked to itself.",
      };
    }

    const [sourceIssue, targetIssue] = await Promise.all([
      db.issue.findUnique({
        where: { id: sourceIssueId },
        include: { project: true },
      }),
      db.issue.findUnique({
        where: { id: targetIssueId },
      }),
    ]);

    if (!sourceIssue || !targetIssue) {
      return { success: false, error: "One or both issues were not found." };
    }

    if (sourceIssue.organizationId !== targetIssue.organizationId) {
      return {
        success: false,
        error: "Cannot link issues across different workspaces.",
      };
    }

    const { user, organization } = await requireOrgPermission(
      sourceIssue.organizationId,
      "issue:update"
    );

    const existingLink = await db.issueLink.findUnique({
      where: {
        sourceIssueId_targetIssueId_linkType: {
          sourceIssueId,
          targetIssueId,
          linkType,
        },
      },
    });

    if (existingLink) {
      return {
        success: false,
        error: "This link already exists between these issues.",
      };
    }

    await db.issueLink.create({
      data: {
        sourceIssueId,
        targetIssueId,
        linkType,
      },
    });

    await db.issueActivity.create({
      data: {
        issueId: sourceIssue.id,
        actorId: user.id,
        action: "LINKED_ISSUE",
        field: "Linked Issue",
        newValue: `${linkType.replace(/_/g, " ")} ${targetIssue.key}`,
      },
    });

    revalidatePath(
      `/${organization.slug}/projects/${sourceIssue.project.key}`,
      "layout"
    );

    return {
      success: true,
      message: `Linked ${sourceIssue.key} → ${targetIssue.key}.`,
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    console.error("[createIssueLinkAction]", error);
    return {
      success: false,
      error: "Failed to link issues.",
    };
  }
}

/**
 * Deletes an issue link.
 */
export async function deleteIssueLinkAction(
  linkId: string
): Promise<ActionResponse> {
  try {
    const link = await db.issueLink.findUnique({
      where: { id: linkId },
      include: {
        sourceIssue: { include: { project: true } },
        targetIssue: true,
      },
    });

    if (!link) {
      return { success: false, error: "Issue link not found." };
    }

    const { user, organization } = await requireOrgPermission(
      link.sourceIssue.organizationId,
      "issue:update"
    );

    await db.issueLink.delete({
      where: { id: link.id },
    });

    await db.issueActivity.create({
      data: {
        issueId: link.sourceIssueId,
        actorId: user.id,
        action: "UNLINKED_ISSUE",
        field: "Linked Issue",
        oldValue: `${link.linkType.replace(/_/g, " ")} ${link.targetIssue.key}`,
      },
    });

    revalidatePath(
      `/${organization.slug}/projects/${link.sourceIssue.project.key}`,
      "layout"
    );

    return {
      success: true,
      message: "Issue link removed.",
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return {
      success: false,
      error: "Failed to remove issue link.",
    };
  }
}

/**
 * Adds a comment to an issue, parses @mentions, and logs activity.
 */
export async function createCommentAction(
  rawInput: unknown
): Promise<ActionResponse> {
  try {
    const parsed = createCommentSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid comment.",
      };
    }

    const { issueId, body } = parsed.data;

    const issue = await db.issue.findUnique({
      where: { id: issueId },
      include: { project: true },
    });

    if (!issue) {
      return { success: false, error: "Issue not found." };
    }

    const { user, organization } = await requireOrgPermission(
      issue.organizationId,
      "issue:comment"
    );

    // Extract @mentions (e.g. @alex@acme.dev or @Alex)
    const mentionMatches = Array.from(
      body.matchAll(/@([a-zA-Z0-9._+-]+(?:@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})?)/g)
    ).map((m) => m[1]);

    await db.issueComment.create({
      data: {
        issueId: issue.id,
        authorId: user.id,
        body,
        mentions: mentionMatches,
      },
    });

    await db.issueActivity.create({
      data: {
        issueId: issue.id,
        actorId: user.id,
        action: "COMMENTED",
        field: "Comment",
        newValue: body.length > 80 ? `${body.slice(0, 80)}...` : body,
      },
    });

    // Phase 7: Notify mentioned members
    if (mentionMatches.length > 0) {
      const orgMembers = await db.organizationMember.findMany({
        where: { organizationId: issue.organizationId },
        include: { user: true },
      });

      for (const m of orgMembers) {
        const isMentioned = mentionMatches.some(
          (token) =>
            token.toLowerCase() === m.user.email.toLowerCase() ||
            (m.user.name &&
              token.toLowerCase() ===
                m.user.name.toLowerCase().replace(/\s+/g, "")) ||
            (m.user.name &&
              m.user.name.toLowerCase().includes(token.toLowerCase()))
        );

        if (isMentioned && m.userId !== user.id) {
          dispatchNotification({
            organizationId: issue.organizationId,
            recipientUserId: m.userId,
            actorId: user.id,
            type: "MENTIONED",
            title: `Mentioned in ${issue.key}`,
            message: `${user.name || user.email} mentioned you in a comment on ${issue.key}: "${body.slice(0, 100)}..."`,
            link: `/${organization.slug}/projects/${issue.project.key}/issues/${issue.key}`,
            entityType: "COMMENT",
            entityId: issue.id,
          }).catch((e) => console.error("[dispatchNotification error]", e));
        }
      }
    }

    // Phase 7: Notify assignee & reporter about new comment
    const participants = new Set<string>();
    if (issue.assigneeId && issue.assigneeId !== user.id) {
      participants.add(issue.assigneeId);
    }
    if (issue.reporterId && issue.reporterId !== user.id) {
      participants.add(issue.reporterId);
    }

    for (const recipientId of Array.from(participants)) {
      dispatchNotification({
        organizationId: issue.organizationId,
        recipientUserId: recipientId,
        actorId: user.id,
        type: "COMMENT_ADDED",
        title: `New comment on ${issue.key}`,
        message: `${user.name || user.email} commented on ${issue.key}: "${body.slice(0, 100)}..."`,
        link: `/${organization.slug}/projects/${issue.project.key}/issues/${issue.key}`,
        entityType: "COMMENT",
        entityId: issue.id,
      }).catch((e) => console.error("[dispatchNotification error]", e));
    }

    // Phase 7: Real-time broadcast
    broadcastRealtimeEvent(`org-${issue.organizationId}`, "comment:added", {
      issueId: issue.id,
      key: issue.key,
      authorId: user.id,
    }).catch((e) => console.error("[broadcastRealtimeEvent error]", e));

    // Phase 8: Automation rules evaluation
    evaluateAutomationRules({
      organizationId: issue.organizationId,
      projectId: issue.projectId,
      trigger: "COMMENT_ADDED",
      issueId: issue.id,
      actorId: user.id,
    }).catch((e) => console.error("[evaluateAutomationRules error]", e));

    // Phase 8: Outgoing webhooks dispatch
    dispatchWebhooks({
      organizationId: issue.organizationId,
      projectId: issue.projectId,
      event: "comment:added",
      payload: {
        issueId: issue.id,
        key: issue.key,
        author: user.name || user.email,
        content: body,
      },
    }).catch((e) => console.error("[dispatchWebhooks error]", e));

    revalidatePath(
      `/${organization.slug}/projects/${issue.project.key}/issues/${issue.key}`
    );

    return {
      success: true,
      message: "Comment posted.",
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return {
      success: false,
      error: "Failed to post comment.",
    };
  }
}

/**
 * Updates an existing comment. Only the comment author or ADMIN/OWNER can edit.
 */
export async function updateCommentAction(
  rawInput: unknown
): Promise<ActionResponse> {
  try {
    const parsed = updateCommentSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid comment.",
      };
    }

    const { commentId, body } = parsed.data;

    const comment = await db.issueComment.findUnique({
      where: { id: commentId },
      include: {
        issue: { include: { project: true } },
      },
    });

    if (!comment) {
      return { success: false, error: "Comment not found." };
    }

    const { user, membership, organization } = await requireOrgPermission(
      comment.issue.organizationId,
      "issue:comment"
    );

    const isAdminOrOwner =
      membership.role === Role.OWNER || membership.role === Role.ADMIN;

    if (comment.authorId !== user.id && !isAdminOrOwner) {
      return {
        success: false,
        error: "You can only edit your own comments.",
      };
    }

    const mentionMatches = Array.from(
      body.matchAll(/@([a-zA-Z0-9._+-]+(?:@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})?)/g)
    ).map((m) => m[1]);

    await db.issueComment.update({
      where: { id: comment.id },
      data: {
        body,
        mentions: mentionMatches,
      },
    });

    revalidatePath(
      `/${organization.slug}/projects/${comment.issue.project.key}/issues/${comment.issue.key}`
    );

    return {
      success: true,
      message: "Comment updated.",
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return {
      success: false,
      error: "Failed to update comment.",
    };
  }
}

/**
 * Deletes a comment. Only the comment author or ADMIN/OWNER can delete.
 */
export async function deleteCommentAction(
  commentId: string
): Promise<ActionResponse> {
  try {
    const comment = await db.issueComment.findUnique({
      where: { id: commentId },
      include: {
        issue: { include: { project: true } },
      },
    });

    if (!comment) {
      return { success: false, error: "Comment not found." };
    }

    const { user, membership, organization } = await requireOrgPermission(
      comment.issue.organizationId,
      "issue:comment"
    );

    const isAdminOrOwner =
      membership.role === Role.OWNER || membership.role === Role.ADMIN;

    if (comment.authorId !== user.id && !isAdminOrOwner) {
      return {
        success: false,
        error: "You can only delete your own comments.",
      };
    }

    await db.issueComment.delete({
      where: { id: comment.id },
    });

    revalidatePath(
      `/${organization.slug}/projects/${comment.issue.project.key}/issues/${comment.issue.key}`
    );

    return {
      success: true,
      message: "Comment deleted.",
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return {
      success: false,
      error: "Failed to delete comment.",
    };
  }
}

/**
 * Toggles watching an issue for the current user.
 */
export async function toggleIssueWatcherAction(
  issueId: string
): Promise<ActionResponse<{ watching: boolean }>> {
  try {
    const issue = await db.issue.findUnique({
      where: { id: issueId },
      include: { project: true },
    });

    if (!issue) {
      return { success: false, error: "Issue not found." };
    }

    const { user, organization } = await requireOrgPermission(
      issue.organizationId,
      "issue:vote_watch"
    );

    const existing = await db.issueWatcher.findUnique({
      where: {
        issueId_userId: {
          issueId: issue.id,
          userId: user.id,
        },
      },
    });

    if (existing) {
      await db.issueWatcher.delete({ where: { id: existing.id } });
    } else {
      await db.issueWatcher.create({
        data: {
          issueId: issue.id,
          userId: user.id,
        },
      });
    }

    revalidatePath(
      `/${organization.slug}/projects/${issue.project.key}/issues/${issue.key}`
    );

    return {
      success: true,
      message: existing ? "Stopped watching issue." : "Now watching issue.",
      data: { watching: !existing },
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return {
      success: false,
      error: "Failed to update watcher status.",
    };
  }
}

/**
 * Toggles voting on an issue for the current user.
 */
export async function toggleIssueVoteAction(
  issueId: string
): Promise<ActionResponse<{ voted: boolean }>> {
  try {
    const issue = await db.issue.findUnique({
      where: { id: issueId },
      include: { project: true },
    });

    if (!issue) {
      return { success: false, error: "Issue not found." };
    }

    const { user, organization } = await requireOrgPermission(
      issue.organizationId,
      "issue:vote_watch"
    );

    const existing = await db.issueVote.findUnique({
      where: {
        issueId_userId: {
          issueId: issue.id,
          userId: user.id,
        },
      },
    });

    if (existing) {
      await db.issueVote.delete({ where: { id: existing.id } });
    } else {
      await db.issueVote.create({
        data: {
          issueId: issue.id,
          userId: user.id,
        },
      });
    }

    revalidatePath(
      `/${organization.slug}/projects/${issue.project.key}/issues/${issue.key}`
    );

    return {
      success: true,
      message: existing ? "Vote removed." : "Vote recorded!",
      data: { voted: !existing },
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return {
      success: false,
      error: "Failed to toggle vote.",
    };
  }
}

/**
 * Logs work time on an issue, updates total timeSpentMinutes & remainingEstimateMinutes,
 * and writes an IssueActivity log.
 */
export async function logWorkAction(
  rawInput: unknown
): Promise<ActionResponse> {
  try {
    const parsed = logWorkSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid work log input.",
      };
    }

    const {
      issueId,
      timeSpentMinutes,
      remainingEstimateMinutes,
      startedAt,
      description,
    } = parsed.data;

    const issue = await db.issue.findUnique({
      where: { id: issueId },
      include: { project: true },
    });

    if (!issue) {
      return { success: false, error: "Issue not found." };
    }

    const { user, organization } = await requireOrgPermission(
      issue.organizationId,
      "issue:update"
    );

    await db.workLog.create({
      data: {
        issueId: issue.id,
        authorId: user.id,
        timeSpentMinutes,
        startedAt: startedAt ? new Date(startedAt) : new Date(),
        description: description || null,
      },
    });

    // Calculate new remaining time if not explicitly provided
    const currentRemaining =
      issue.remainingEstimateMinutes ?? issue.originalEstimateMinutes ?? 0;
    const nextRemaining =
      remainingEstimateMinutes !== undefined &&
      remainingEstimateMinutes !== null
        ? remainingEstimateMinutes
        : Math.max(0, currentRemaining - timeSpentMinutes);

    await db.issue.update({
      where: { id: issue.id },
      data: {
        timeSpentMinutes: issue.timeSpentMinutes + timeSpentMinutes,
        remainingEstimateMinutes: nextRemaining,
      },
    });

    await db.issueActivity.create({
      data: {
        issueId: issue.id,
        actorId: user.id,
        action: "LOGGED_WORK",
        field: "Time Tracking",
        oldValue: formatDurationMinutes(issue.timeSpentMinutes),
        newValue: `${formatDurationMinutes(
          issue.timeSpentMinutes + timeSpentMinutes
        )} (+${formatDurationMinutes(timeSpentMinutes)})`,
      },
    });

    revalidatePath(
      `/${organization.slug}/projects/${issue.project.key}/issues/${issue.key}`
    );

    return {
      success: true,
      message: `Logged ${formatDurationMinutes(timeSpentMinutes)} on ${issue.key}.`,
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return {
      success: false,
      error: "Failed to log work.",
    };
  }
}

/**
 * Adds a file attachment to an issue and logs activity.
 */
export async function addAttachmentAction(
  rawInput: unknown
): Promise<ActionResponse> {
  try {
    const parsed = addAttachmentSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid attachment data.",
      };
    }

    const { issueId, fileName, fileUrl, fileSize, mimeType } = parsed.data;

    const issue = await db.issue.findUnique({
      where: { id: issueId },
      include: { project: true },
    });

    if (!issue) {
      return { success: false, error: "Issue not found." };
    }

    const { user, organization } = await requireOrgPermission(
      issue.organizationId,
      "issue:update"
    );

    await db.issueAttachment.create({
      data: {
        issueId: issue.id,
        uploadedById: user.id,
        fileName,
        fileUrl,
        fileSize,
        mimeType,
      },
    });

    await db.issueActivity.create({
      data: {
        issueId: issue.id,
        actorId: user.id,
        action: "ADDED_ATTACHMENT",
        field: "Attachment",
        newValue: fileName,
      },
    });

    revalidatePath(
      `/${organization.slug}/projects/${issue.project.key}/issues/${issue.key}`
    );

    return {
      success: true,
      message: `Attached "${fileName}".`,
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return {
      success: false,
      error: "Failed to add attachment.",
    };
  }
}

/**
 * Removes an attachment from an issue.
 */
export async function deleteAttachmentAction(
  attachmentId: string
): Promise<ActionResponse> {
  try {
    const attachment = await db.issueAttachment.findUnique({
      where: { id: attachmentId },
      include: {
        issue: { include: { project: true } },
      },
    });

    if (!attachment) {
      return { success: false, error: "Attachment not found." };
    }

    const { user, organization } = await requireOrgPermission(
      attachment.issue.organizationId,
      "issue:update"
    );

    await db.issueAttachment.delete({
      where: { id: attachment.id },
    });

    await db.issueActivity.create({
      data: {
        issueId: attachment.issueId,
        actorId: user.id,
        action: "REMOVED_ATTACHMENT",
        field: "Attachment",
        oldValue: attachment.fileName,
      },
    });

    revalidatePath(
      `/${organization.slug}/projects/${attachment.issue.project.key}/issues/${attachment.issue.key}`
    );

    return {
      success: true,
      message: "Attachment removed.",
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return {
      success: false,
      error: "Failed to remove attachment.",
    };
  }
}

/**
 * Creates a per-project Custom Field definition (TEXT, NUMBER, SELECT, DATE).
 */
export async function createCustomFieldAction(
  rawInput: unknown
): Promise<ActionResponse> {
  try {
    const parsed = createCustomFieldSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid custom field input.",
      };
    }

    const { projectId, name, fieldType, options, required } = parsed.data;

    const project = await db.project.findUnique({
      where: { id: projectId },
    });

    if (!project) {
      return { success: false, error: "Project not found." };
    }

    const { organization } = await requireOrgPermission(
      project.organizationId,
      "custom_field:manage"
    );

    const fieldKey = slugify(name).replace(/-/g, "_");

    const existing = await db.customFieldDefinition.findUnique({
      where: {
        projectId_fieldKey: {
          projectId,
          fieldKey,
        },
      },
    });

    if (existing) {
      return {
        success: false,
        error: `A custom field with key "${fieldKey}" already exists in this project.`,
      };
    }

    await db.customFieldDefinition.create({
      data: {
        projectId,
        name,
        fieldKey,
        fieldType,
        options: fieldType === CustomFieldType.SELECT ? options : [],
        required,
      },
    });

    revalidatePath(
      `/${organization.slug}/projects/${project.key}`,
      "layout"
    );

    return {
      success: true,
      message: `Custom field "${name}" added to ${project.key}.`,
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return {
      success: false,
      error: "Failed to create custom field.",
    };
  }
}

/**
 * Deletes a per-project Custom Field definition.
 */
export async function deleteCustomFieldAction(
  customFieldId: string
): Promise<ActionResponse> {
  try {
    const field = await db.customFieldDefinition.findUnique({
      where: { id: customFieldId },
      include: { project: true },
    });

    if (!field) {
      return { success: false, error: "Custom field not found." };
    }

    const { organization } = await requireOrgPermission(
      field.project.organizationId,
      "custom_field:manage"
    );

    await db.customFieldDefinition.delete({
      where: { id: field.id },
    });

    revalidatePath(
      `/${organization.slug}/projects/${field.project.key}`,
      "layout"
    );

    return {
      success: true,
      message: `Custom field "${field.name}" removed.`,
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return {
      success: false,
      error: "Failed to remove custom field.",
    };
  }
}
