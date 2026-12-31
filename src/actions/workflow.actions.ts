"use server";

import { revalidatePath } from "next/cache";
import { StatusCategory, IssueLinkType, IssueResolution } from "@prisma/client";
import { db } from "@/lib/db";
import {
  requireOrgPermission,
  AuthorizationError,
} from "@/lib/permissions";
import {
  createWorkflowStatusSchema,
  updateWorkflowStatusSchema,
  createWorkflowTransitionSchema,
  updateWorkflowTransitionSchema,
  executeTransitionSchema,
  objectIdSchema,
} from "@/lib/validators";
import { ensureProjectWorkflow } from "@/lib/workflow-defaults";
import { dispatchNotification } from "@/lib/notifications";
import { broadcastRealtimeEvent } from "@/lib/realtime";
import { evaluateAutomationRules } from "@/lib/automation";
import { dispatchWebhooks } from "@/lib/webhooks";
import { notifySlack } from "@/lib/integrations";
import type { ActionResponse } from "./auth.actions";

/**
 * Creates a custom WorkflowStatus for a project.
 */
export async function createWorkflowStatusAction(
  rawInput: unknown
): Promise<ActionResponse> {
  try {
    const parsed = createWorkflowStatusSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid status data.",
      };
    }

    const { projectId, name, key, category, color, order, wipLimit } =
      parsed.data;

    const project = await db.project.findUnique({
      where: { id: projectId },
    });

    if (!project) {
      return { success: false, error: "Project not found." };
    }

    const { organization } = await requireOrgPermission(
      project.organizationId,
      "workflow:manage"
    );

    await ensureProjectWorkflow(project.id);

    const existing = await db.workflowStatus.findUnique({
      where: {
        projectId_key: {
          projectId,
          key,
        },
      },
    });

    if (existing) {
      return {
        success: false,
        error: `A status with key "${key}" already exists in this project.`,
      };
    }

    const currentCount = await db.workflowStatus.count({
      where: { projectId },
    });

    await db.workflowStatus.create({
      data: {
        projectId,
        name,
        key,
        category,
        color,
        order: order !== undefined ? order : currentCount,
        wipLimit: wipLimit ?? null,
      },
    });

    revalidatePath(
      `/${organization.slug}/projects/${project.key}`,
      "layout"
    );

    return {
      success: true,
      message: `Workflow status "${name}" (${key}) created.`,
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    console.error("[createWorkflowStatusAction]", error);
    return {
      success: false,
      error: "Failed to create workflow status.",
    };
  }
}

/**
 * Updates an existing WorkflowStatus (name, category, color, order).
 */
export async function updateWorkflowStatusAction(
  rawInput: unknown
): Promise<ActionResponse> {
  try {
    const parsed = updateWorkflowStatusSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid status update.",
      };
    }

    const { statusId, name, category, color, order, wipLimit } = parsed.data;

    const status = await db.workflowStatus.findUnique({
      where: { id: statusId },
      include: { project: true },
    });

    if (!status) {
      return { success: false, error: "Status not found." };
    }

    const { organization } = await requireOrgPermission(
      status.project.organizationId,
      "workflow:manage"
    );

    await db.workflowStatus.update({
      where: { id: status.id },
      data: {
        name,
        category,
        color,
        order,
        ...(wipLimit !== undefined ? { wipLimit } : {}),
      },
    });

    revalidatePath(
      `/${organization.slug}/projects/${status.project.key}`,
      "layout"
    );

    return {
      success: true,
      message: `Status "${name}" updated.`,
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return {
      success: false,
      error: "Failed to update status.",
    };
  }
}

/**
 * Deletes a custom WorkflowStatus if no issues currently use it.
 */
export async function deleteWorkflowStatusAction(
  statusId: string
): Promise<ActionResponse> {
  try {
    if (!objectIdSchema.safeParse(statusId).success) {
      return { success: false, error: "Invalid status ID." };
    }

    const status = await db.workflowStatus.findUnique({
      where: { id: statusId },
      include: { project: true },
    });

    if (!status) {
      return { success: false, error: "Workflow status not found." };
    }

    const { organization } = await requireOrgPermission(
      status.project.organizationId,
      "workflow:manage"
    );

    const totalStatuses = await db.workflowStatus.count({
      where: { projectId: status.projectId },
    });

    if (totalStatuses <= 1) {
      return {
        success: false,
        error: "Project workflow must have at least one status.",
      };
    }

    const issuesUsingStatus = await db.issue.count({
      where: {
        projectId: status.projectId,
        status: status.key,
      },
    });

    if (issuesUsingStatus > 0) {
      return {
        success: false,
        error: `Cannot delete status "${status.name}" because ${issuesUsingStatus} issue(s) are currently in this status. Move those issues first.`,
      };
    }

    // Delete any transitions referencing this status key
    await db.workflowTransition.deleteMany({
      where: {
        projectId: status.projectId,
        OR: [{ fromStatusKey: status.key }, { toStatusKey: status.key }],
      },
    });

    await db.workflowStatus.delete({
      where: { id: status.id },
    });

    revalidatePath(
      `/${organization.slug}/projects/${status.project.key}`,
      "layout"
    );

    return {
      success: true,
      message: `Status "${status.name}" deleted.`,
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return {
      success: false,
      error: "Failed to delete workflow status.",
    };
  }
}

/**
 * Creates a WorkflowTransition with transition rules, required fields, validators, and post-actions.
 */
export async function createWorkflowTransitionAction(
  rawInput: unknown
): Promise<ActionResponse> {
  try {
    const parsed = createWorkflowTransitionSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid transition data.",
      };
    }

    const data = parsed.data;

    const project = await db.project.findUnique({
      where: { id: data.projectId },
    });

    if (!project) {
      return { success: false, error: "Project not found." };
    }

    const { organization } = await requireOrgPermission(
      project.organizationId,
      "workflow:manage"
    );

    if (data.fromStatusKey === data.toStatusKey) {
      return {
        success: false,
        error: "Source and target status cannot be identical.",
      };
    }

    await db.workflowTransition.create({
      data: {
        projectId: data.projectId,
        name: data.name,
        fromStatusKey: data.fromStatusKey,
        toStatusKey: data.toStatusKey,
        allowedRoles: data.allowedRoles,
        onlyAssignee: data.onlyAssignee,
        onlyReporter: data.onlyReporter,
        requiredFields: data.requiredFields,
        requireSubtasksClosed: data.requireSubtasksClosed,
        requireNoBlockerLinks: data.requireNoBlockerLinks,
        autoAssignTo: data.autoAssignTo,
        autoSetResolution: data.autoSetResolution || null,
        clearResolution: data.clearResolution,
        clearRemainingEstimate: data.clearRemainingEstimate,
      },
    });

    revalidatePath(
      `/${organization.slug}/projects/${project.key}`,
      "layout"
    );

    return {
      success: true,
      message: `Transition "${data.name}" created.`,
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    console.error("[createWorkflowTransitionAction]", error);
    return {
      success: false,
      error: "Failed to create transition.",
    };
  }
}

/**
 * Updates an existing WorkflowTransition.
 */
export async function updateWorkflowTransitionAction(
  rawInput: unknown
): Promise<ActionResponse> {
  try {
    const parsed = updateWorkflowTransitionSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.errors[0]?.message || "Invalid transition update data.",
      };
    }

    const data = parsed.data;

    const existing = await db.workflowTransition.findUnique({
      where: { id: data.transitionId },
      include: { project: true },
    });

    if (!existing) {
      return { success: false, error: "Transition not found." };
    }

    const { organization } = await requireOrgPermission(
      existing.project.organizationId,
      "workflow:manage"
    );

    await db.workflowTransition.update({
      where: { id: existing.id },
      data: {
        name: data.name,
        fromStatusKey: data.fromStatusKey,
        toStatusKey: data.toStatusKey,
        allowedRoles: data.allowedRoles,
        onlyAssignee: data.onlyAssignee,
        onlyReporter: data.onlyReporter,
        requiredFields: data.requiredFields,
        requireSubtasksClosed: data.requireSubtasksClosed,
        requireNoBlockerLinks: data.requireNoBlockerLinks,
        autoAssignTo: data.autoAssignTo,
        autoSetResolution: data.autoSetResolution || null,
        clearResolution: data.clearResolution,
        clearRemainingEstimate: data.clearRemainingEstimate,
      },
    });

    revalidatePath(
      `/${organization.slug}/projects/${existing.project.key}`,
      "layout"
    );

    return {
      success: true,
      message: `Transition "${data.name}" updated.`,
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return {
      success: false,
      error: "Failed to update transition.",
    };
  }
}

/**
 * Deletes a WorkflowTransition.
 */
export async function deleteWorkflowTransitionAction(
  transitionId: string
): Promise<ActionResponse> {
  try {
    const existing = await db.workflowTransition.findUnique({
      where: { id: transitionId },
      include: { project: true },
    });

    if (!existing) {
      return { success: false, error: "Transition not found." };
    }

    const { organization } = await requireOrgPermission(
      existing.project.organizationId,
      "workflow:manage"
    );

    await db.workflowTransition.delete({
      where: { id: existing.id },
    });

    revalidatePath(
      `/${organization.slug}/projects/${existing.project.key}`,
      "layout"
    );

    return {
      success: true,
      message: `Transition "${existing.name}" deleted.`,
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return {
      success: false,
      error: "Failed to delete transition.",
    };
  }
}

/**
 * Resets a project's workflow back to the Default Workflow (To Do, In Progress, In Review, Done).
 */
export async function resetDefaultWorkflowAction(
  projectId: string
): Promise<ActionResponse> {
  try {
    const project = await db.project.findUnique({
      where: { id: projectId },
    });

    if (!project) {
      return { success: false, error: "Project not found." };
    }

    const { organization } = await requireOrgPermission(
      project.organizationId,
      "workflow:manage"
    );

    await db.workflowTransition.deleteMany({ where: { projectId } });
    await db.workflowStatus.deleteMany({ where: { projectId } });

    await ensureProjectWorkflow(projectId);

    revalidatePath(
      `/${organization.slug}/projects/${project.key}`,
      "layout"
    );

    return {
      success: true,
      message: "Project workflow reset to Default Workflow.",
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return {
      success: false,
      error: "Failed to reset workflow.",
    };
  }
}

/**
 * Executes a WorkflowTransition on an Issue.
 * Enforces all Server-Side Transition Rules:
 * 1. Valid source status
 * 2. Allowed Roles (Owner, Admin, Member, Viewer)
 * 3. Only Assignee / Only Reporter restrictions
 * 4. Validators: Sub-tasks closed & No unresolved Blocker links
 * 5. Required Fields (Assignee, Resolution, Story Points, Due Date, Fix Version, Description, Comment)
 * 6. Post-Actions: Auto-assign, Auto-set Resolution, Clear Resolution, Clear Remaining Estimate
 */
export async function executeWorkflowTransitionAction(
  rawInput: unknown
): Promise<ActionResponse<{ newStatus: string }>> {
  try {
    const parsed = executeTransitionSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid transition request.",
      };
    }

    const data = parsed.data;

    const [issue, transition] = await Promise.all([
      db.issue.findUnique({
        where: { id: data.issueId },
        include: {
          project: {
            include: {
              workflowStatuses: true,
            },
          },
          subtasks: true,
          outgoingLinks: {
            include: { targetIssue: true },
          },
          incomingLinks: {
            include: { sourceIssue: true },
          },
        },
      }),
      db.workflowTransition.findUnique({
        where: { id: data.transitionId },
      }),
    ]);

    if (!issue || !transition) {
      return {
        success: false,
        error: "Issue or workflow transition not found.",
      };
    }

    if (issue.projectId !== transition.projectId) {
      return {
        success: false,
        error: "Transition does not belong to this project.",
      };
    }

    const { user, membership, organization } = await requireOrgPermission(
      issue.organizationId,
      "issue:transition"
    );

    // 1. Verify valid source status
    if (
      transition.fromStatusKey !== "*" &&
      transition.fromStatusKey !== issue.status
    ) {
      return {
        success: false,
        error: `Cannot execute "${transition.name}" when issue is in status "${issue.status}". Expected "${transition.fromStatusKey}".`,
      };
    }

    // 2. Rule: Check allowed workspace roles
    if (
      transition.allowedRoles.length > 0 &&
      !transition.allowedRoles.includes(membership.role)
    ) {
      return {
        success: false,
        error: `Transition Rule Violation: Your role (${membership.role}) is not permitted to run "${transition.name}". Allowed roles: ${transition.allowedRoles.join(", ")}.`,
      };
    }

    // 3. Rule: Check Only Assignee
    if (transition.onlyAssignee && issue.assigneeId !== user.id) {
      return {
        success: false,
        error: `Transition Rule Violation: Only the assigned user of ${issue.key} can execute "${transition.name}".`,
      };
    }

    // 4. Rule: Check Only Reporter
    if (transition.onlyReporter && issue.reporterId !== user.id) {
      return {
        success: false,
        error: `Transition Rule Violation: Only the reporter of ${issue.key} can execute "${transition.name}".`,
      };
    }

    // Map DONE-category status keys for validator checks
    const doneStatusKeys = new Set(
      issue.project.workflowStatuses
        .filter((s) => s.category === StatusCategory.DONE)
        .map((s) => s.key)
    );
    doneStatusKeys.add("DONE");

    // 5. Validator: Require all Sub-tasks to be closed
    if (transition.requireSubtasksClosed && issue.subtasks.length > 0) {
      const openSubtasks = issue.subtasks.filter(
        (st) => !doneStatusKeys.has(st.status)
      );
      if (openSubtasks.length > 0) {
        return {
          success: false,
          error: `Validator Failed: All sub-tasks must be completed before running "${
            transition.name
          }". Open sub-task(s): ${openSubtasks.map((s) => s.key).join(", ")}.`,
        };
      }
    }

    // 6. Validator: Require no unresolved Blocking issues
    if (transition.requireNoBlockerLinks) {
      const unresolvedBlockers: string[] = [];

      // Outgoing IS_BLOCKED_BY links
      for (const link of issue.outgoingLinks) {
        if (
          link.linkType === IssueLinkType.IS_BLOCKED_BY &&
          !doneStatusKeys.has(link.targetIssue.status)
        ) {
          unresolvedBlockers.push(link.targetIssue.key);
        }
      }
      // Incoming BLOCKS links
      for (const link of issue.incomingLinks) {
        if (
          link.linkType === IssueLinkType.BLOCKS &&
          !doneStatusKeys.has(link.sourceIssue.status)
        ) {
          unresolvedBlockers.push(link.sourceIssue.key);
        }
      }

      if (unresolvedBlockers.length > 0) {
        return {
          success: false,
          error: `Validator Failed: ${
            issue.key
          } is blocked by unresolved issue(s): ${unresolvedBlockers.join(
            ", "
          )}.`,
        };
      }
    }

    // Merge current issue fields with any fields supplied during transition
    const effectiveAssigneeId =
      data.assigneeId !== undefined
        ? data.assigneeId || null
        : issue.assigneeId;
    const effectiveStoryPoints =
      data.storyPoints !== undefined && data.storyPoints !== null
        ? data.storyPoints
        : issue.storyPoints;
    const effectiveDueDate =
      data.dueDate !== undefined && data.dueDate !== ""
        ? data.dueDate
        : issue.dueDate
        ? issue.dueDate.toISOString()
        : null;
    const effectiveFixVersion =
      data.fixVersion !== undefined && data.fixVersion !== ""
        ? data.fixVersion
        : issue.fixVersion;
    const effectiveDescription =
      data.description !== undefined && data.description !== null
        ? data.description
        : issue.description;
    const effectiveResolution: IssueResolution | null =
      data.resolution !== undefined && data.resolution !== null
        ? data.resolution
        : transition.autoSetResolution || issue.resolution;

    // 7. Required Fields Check
    for (const reqField of transition.requiredFields) {
      if (reqField === "assigneeId" && !effectiveAssigneeId) {
        return {
          success: false,
          error: `Required Field Missing: "Assignee" is required to execute "${transition.name}".`,
        };
      }
      if (reqField === "resolution" && !effectiveResolution) {
        return {
          success: false,
          error: `Required Field Missing: "Resolution" (Done / Won't Do / Duplicate) is required to execute "${transition.name}".`,
        };
      }
      if (
        reqField === "storyPoints" &&
        (effectiveStoryPoints === null || effectiveStoryPoints === undefined)
      ) {
        return {
          success: false,
          error: `Required Field Missing: "Story Points" is required to execute "${transition.name}".`,
        };
      }
      if (reqField === "dueDate" && !effectiveDueDate) {
        return {
          success: false,
          error: `Required Field Missing: "Due Date" is required to execute "${transition.name}".`,
        };
      }
      if (reqField === "fixVersion" && !effectiveFixVersion) {
        return {
          success: false,
          error: `Required Field Missing: "Fix Version" is required to execute "${transition.name}".`,
        };
      }
      if (
        reqField === "description" &&
        (!effectiveDescription || !effectiveDescription.trim())
      ) {
        return {
          success: false,
          error: `Required Field Missing: "Description" is required to execute "${transition.name}".`,
        };
      }
      if (reqField === "comment" && (!data.comment || !data.comment.trim())) {
        return {
          success: false,
          error: `Required Field Missing: A transition comment is required to execute "${transition.name}".`,
        };
      }
    }

    // 8. Compute Post-Actions
    let finalAssigneeId = effectiveAssigneeId;
    const postActionNotes: string[] = [];

    if (transition.autoAssignTo === "CURRENT_USER") {
      finalAssigneeId = user.id;
      postActionNotes.push(`auto-assigned to ${user.name || user.email}`);
    } else if (
      transition.autoAssignTo === "PROJECT_LEAD" &&
      issue.project.leadId
    ) {
      finalAssigneeId = issue.project.leadId;
      postActionNotes.push("auto-assigned to Project Lead");
    } else if (transition.autoAssignTo === "UNASSIGN") {
      finalAssigneeId = null;
      postActionNotes.push("unassigned issue");
    }

    let finalResolution = effectiveResolution;
    let finalResolvedAt = issue.resolvedAt;

    if (transition.clearResolution) {
      finalResolution = null;
      finalResolvedAt = null;
      postActionNotes.push("cleared resolution");
    } else if (finalResolution) {
      finalResolvedAt = new Date();
      postActionNotes.push(`resolution set to ${finalResolution}`);
    }

    let finalRemainingEstimate = issue.remainingEstimateMinutes;
    if (transition.clearRemainingEstimate) {
      finalRemainingEstimate = 0;
      postActionNotes.push("remaining estimate set to 0m");
    }

    // 9. Persist updated Issue in MongoDB
    await db.issue.update({
      where: { id: issue.id },
      data: {
        status: transition.toStatusKey,
        assigneeId: finalAssigneeId,
        storyPoints: effectiveStoryPoints,
        dueDate: effectiveDueDate ? new Date(effectiveDueDate) : null,
        fixVersion: effectiveFixVersion || null,
        description: effectiveDescription || null,
        resolution: finalResolution,
        resolvedAt: finalResolvedAt,
        remainingEstimateMinutes: finalRemainingEstimate,
      },
    });

    // 10. Optional Transition Comment
    if (data.comment && data.comment.trim()) {
      await db.issueComment.create({
        data: {
          issueId: issue.id,
          authorId: user.id,
          body: `[Transition: ${transition.name}] ${data.comment.trim()}`,
          mentions: [],
        },
      });
    }

    // 11. Log transition in IssueActivity
    const postActionSuffix =
      postActionNotes.length > 0 ? ` (${postActionNotes.join(", ")})` : "";

    await db.issueActivity.create({
      data: {
        issueId: issue.id,
        actorId: user.id,
        action: "TRANSITIONED",
        field: transition.name,
        oldValue: issue.status,
        newValue: `${transition.toStatusKey}${postActionSuffix}`,
      },
    });

    // Phase 7: Notify assignee and reporter about status change
    const participants = new Set<string>();
    if (finalAssigneeId && finalAssigneeId !== user.id) {
      participants.add(finalAssigneeId);
    }
    if (issue.reporterId && issue.reporterId !== user.id) {
      participants.add(issue.reporterId);
    }

    for (const recipientId of Array.from(participants)) {
      dispatchNotification({
        organizationId: issue.organizationId,
        recipientUserId: recipientId,
        actorId: user.id,
        type: "STATUS_CHANGED",
        title: `${issue.key} moved to ${transition.toStatusKey}`,
        message: `${user.name || user.email} transitioned ${issue.key} from ${issue.status} to ${transition.toStatusKey} via "${transition.name}".`,
        link: `/${organization.slug}/projects/${issue.project.key}/issues/${issue.key}`,
        entityType: "ISSUE",
        entityId: issue.id,
      }).catch((e) => console.error("[dispatchNotification error]", e));
    }

    // Phase 7: Broadcast real-time issue transition event to workspace channel
    broadcastRealtimeEvent(`org-${issue.organizationId}`, "issue:transitioned", {
      issueId: issue.id,
      key: issue.key,
      projectId: issue.projectId,
      oldStatus: issue.status,
      newStatus: transition.toStatusKey,
      transitionName: transition.name,
    }).catch((e) => console.error("[broadcastRealtimeEvent error]", e));

    // Phase 8: Automation rules evaluation
    evaluateAutomationRules({
      organizationId: issue.organizationId,
      projectId: issue.projectId,
      trigger: "ISSUE_TRANSITIONED",
      issueId: issue.id,
      actorId: user.id,
    }).catch((e) => console.error("[evaluateAutomationRules error]", e));

    // Phase 8: Outgoing webhooks dispatch
    dispatchWebhooks({
      organizationId: issue.organizationId,
      projectId: issue.projectId,
      event: "issue:transitioned",
      payload: {
        issueId: issue.id,
        key: issue.key,
        oldStatus: issue.status,
        newStatus: transition.toStatusKey,
        transitionName: transition.name,
        actor: user.name || user.email,
      },
    }).catch((e) => console.error("[dispatchWebhooks error]", e));

    // Phase 8: Slack notification
    const appUrl = process.env.NEXTAUTH_URL || "http://localhost:3000";
    notifySlack({
      organizationId: issue.organizationId,
      projectId: issue.projectId,
      issueKey: issue.key,
      summary: issue.summary,
      type: issue.type,
      priority: issue.priority,
      status: transition.toStatusKey,
      assigneeName: null,
      actionText: `Issue Transitioned (${transition.name})`,
      linkUrl: `${appUrl}/${organization.slug}/projects/${issue.project.key}/issues/${issue.key}`,
    }).catch((e) => console.error("[notifySlack error]", e));

    revalidatePath(
      `/${organization.slug}/projects/${issue.project.key}`,
      "layout"
    );

    return {
      success: true,
      message: `Executed "${transition.name}" → ${transition.toStatusKey}${postActionSuffix}`,
      data: { newStatus: transition.toStatusKey },
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    console.error("[executeWorkflowTransitionAction]", error);
    return {
      success: false,
      error: "Failed to execute workflow transition.",
    };
  }
}

