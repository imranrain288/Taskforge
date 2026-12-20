"use server";

import { revalidatePath } from "next/cache";
import { SprintStatus, StatusCategory, IssueResolution } from "@prisma/client";
import { db } from "@/lib/db";
import {
  requireOrgPermission,
  AuthorizationError,
} from "@/lib/permissions";
import {
  createSprintSchema,
  updateSprintSchema,
  startSprintSchema,
  completeSprintSchema,
  updateColumnWipLimitSchema,
  moveKanbanCardSchema,
  reorderBacklogIssuesSchema,
  assignIssueSprintSchema,
  updateRoadmapDatesSchema,
  objectIdSchema,
} from "@/lib/validators";
import { executeWorkflowTransitionAction } from "./workflow.actions";
import { dispatchNotification } from "@/lib/notifications";
import { broadcastRealtimeEvent } from "@/lib/realtime";
import type { ActionResponse } from "./auth.actions";

/**
 * Creates a new Scrum Sprint in PLANNED status for a project.
 */
export async function createSprintAction(
  rawInput: unknown
): Promise<ActionResponse<{ id: string; name: string }>> {
  try {
    const parsed = createSprintSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid sprint data.",
      };
    }

    const { projectId, name, goal, startDate, endDate } = parsed.data;

    const project = await db.project.findUnique({
      where: { id: projectId },
    });

    if (!project) {
      return { success: false, error: "Project not found." };
    }

    const { organization } = await requireOrgPermission(
      project.organizationId,
      "sprint:manage"
    );

    const existingCount = await db.sprint.count({
      where: { projectId: project.id },
    });

    const sprint = await db.sprint.create({
      data: {
        organizationId: project.organizationId,
        projectId: project.id,
        name,
        goal: goal || null,
        status: SprintStatus.PLANNED,
        startDate: startDate ? new Date(startDate) : null,
        endDate: endDate ? new Date(endDate) : null,
        order: existingCount,
      },
    });

    revalidatePath(`/${organization.slug}/projects/${project.key}`, "layout");

    return {
      success: true,
      message: `Sprint "${sprint.name}" created.`,
      data: { id: sprint.id, name: sprint.name },
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    console.error("[createSprintAction]", error);
    return { success: false, error: "Failed to create sprint." };
  }
}

/**
 * Updates an existing Sprint's name, goal, start date, or end date.
 */
export async function updateSprintAction(
  rawInput: unknown
): Promise<ActionResponse> {
  try {
    const parsed = updateSprintSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid sprint update data.",
      };
    }

    const { sprintId, name, goal, startDate, endDate } = parsed.data;

    const sprint = await db.sprint.findUnique({
      where: { id: sprintId },
      include: { project: true },
    });

    if (!sprint) {
      return { success: false, error: "Sprint not found." };
    }

    const { organization } = await requireOrgPermission(
      sprint.organizationId,
      "sprint:manage"
    );

    await db.sprint.update({
      where: { id: sprint.id },
      data: {
        name,
        goal: goal || null,
        startDate: startDate ? new Date(startDate) : null,
        endDate: endDate ? new Date(endDate) : null,
      },
    });

    revalidatePath(
      `/${organization.slug}/projects/${sprint.project.key}`,
      "layout"
    );

    return {
      success: true,
      message: `Sprint "${name}" updated.`,
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to update sprint." };
  }
}

/**
 * Deletes a PLANNED sprint and returns any assigned issues to the Backlog.
 */
export async function deleteSprintAction(
  sprintId: string
): Promise<ActionResponse> {
  try {
    const idCheck = objectIdSchema.safeParse(sprintId);
    if (!idCheck.success) {
      return { success: false, error: "Invalid sprint ID." };
    }

    const sprint = await db.sprint.findUnique({
      where: { id: sprintId },
      include: { project: true },
    });

    if (!sprint) {
      return { success: false, error: "Sprint not found." };
    }

    const { organization } = await requireOrgPermission(
      sprint.organizationId,
      "sprint:manage"
    );

    if (sprint.status === SprintStatus.ACTIVE) {
      return {
        success: false,
        error:
          "Cannot delete an active sprint. Complete the sprint first or move its issues.",
      };
    }

    // Move issues assigned to this sprint back to the backlog
    await db.issue.updateMany({
      where: { sprintId: sprint.id },
      data: { sprintId: null },
    });

    await db.sprint.delete({
      where: { id: sprint.id },
    });

    revalidatePath(
      `/${organization.slug}/projects/${sprint.project.key}`,
      "layout"
    );

    return {
      success: true,
      message: `Sprint "${sprint.name}" deleted and issues returned to backlog.`,
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to delete sprint." };
  }
}

/**
 * Starts a PLANNED sprint (transitions status to ACTIVE).
 * Enforces that only one sprint can be ACTIVE at a time per project.
 */
export async function startSprintAction(
  rawInput: unknown
): Promise<ActionResponse> {
  try {
    const parsed = startSprintSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid start sprint data.",
      };
    }

    const { sprintId, name, goal, startDate, endDate } = parsed.data;

    const start = new Date(startDate);
    const end = new Date(endDate);
    if (end <= start) {
      return {
        success: false,
        error: "Sprint end date must be after the start date.",
      };
    }

    const sprint = await db.sprint.findUnique({
      where: { id: sprintId },
      include: { project: true },
    });

    if (!sprint) {
      return { success: false, error: "Sprint not found." };
    }

    const { organization } = await requireOrgPermission(
      sprint.organizationId,
      "sprint:manage"
    );

    if (sprint.status !== SprintStatus.PLANNED) {
      return {
        success: false,
        error: `Sprint "${sprint.name}" is already ${sprint.status.toLowerCase()}.`,
      };
    }

    const activeSprint = await db.sprint.findFirst({
      where: {
        projectId: sprint.projectId,
        status: SprintStatus.ACTIVE,
      },
    });

    if (activeSprint && activeSprint.id !== sprint.id) {
      return {
        success: false,
        error: `Sprint "${activeSprint.name}" is currently active. Complete it before starting a new sprint.`,
      };
    }

    await db.sprint.update({
      where: { id: sprint.id },
      data: {
        name,
        goal: goal || null,
        startDate: start,
        endDate: end,
        status: SprintStatus.ACTIVE,
      },
    });

    revalidatePath(
      `/${organization.slug}/projects/${sprint.project.key}`,
      "layout"
    );

    return {
      success: true,
      message: `Sprint "${name}" is now active!`,
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    console.error("[startSprintAction]", error);
    return { success: false, error: "Failed to start sprint." };
  }
}

/**
 * Completes an ACTIVE sprint and moves unfinished issues (not in a DONE-category status)
 * to either the Backlog ("BACKLOG") or a selected target PLANNED sprint.
 */
export async function completeSprintAction(
  rawInput: unknown
): Promise<
  ActionResponse<{
    completedCount: number;
    movedCount: number;
  }>
> {
  try {
    const parsed = completeSprintSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.errors[0]?.message || "Invalid complete sprint input.",
      };
    }

    const { sprintId, moveUnfinishedTo } = parsed.data;

    const sprint = await db.sprint.findUnique({
      where: { id: sprintId },
      include: {
        project: {
          include: {
            workflowStatuses: true,
          },
        },
        issues: true,
      },
    });

    if (!sprint) {
      return { success: false, error: "Sprint not found." };
    }

    const { user, organization } = await requireOrgPermission(
      sprint.organizationId,
      "sprint:manage"
    );

    if (sprint.status !== SprintStatus.ACTIVE) {
      return {
        success: false,
        error: "Only an active sprint can be completed.",
      };
    }

    let destinationSprintId: string | null = null;
    let destinationLabel = "Backlog";

    if (moveUnfinishedTo !== "BACKLOG") {
      const idCheck = objectIdSchema.safeParse(moveUnfinishedTo);
      if (!idCheck.success) {
        return {
          success: false,
          error: "Invalid destination sprint selected.",
        };
      }
      const nextSprint = await db.sprint.findUnique({
        where: { id: moveUnfinishedTo },
      });
      if (
        !nextSprint ||
        nextSprint.projectId !== sprint.projectId ||
        nextSprint.status === SprintStatus.COMPLETED
      ) {
        return {
          success: false,
          error: "Selected destination sprint is not valid.",
        };
      }
      destinationSprintId = nextSprint.id;
      destinationLabel = nextSprint.name;
    }

    const doneStatusKeys = new Set(
      sprint.project.workflowStatuses
        .filter((s) => s.category === StatusCategory.DONE)
        .map((s) => s.key)
    );
    doneStatusKeys.add("DONE");

    const completedIssues = sprint.issues.filter((i) =>
      doneStatusKeys.has(i.status)
    );
    const unfinishedIssues = sprint.issues.filter(
      (i) => !doneStatusKeys.has(i.status)
    );

    if (unfinishedIssues.length > 0) {
      const unfinishedIds = unfinishedIssues.map((i) => i.id);
      await db.issue.updateMany({
        where: { id: { in: unfinishedIds } },
        data: { sprintId: destinationSprintId },
      });

      for (const issue of unfinishedIssues) {
        await db.issueActivity.create({
          data: {
            issueId: issue.id,
            actorId: user.id,
            action: "UPDATED_FIELD",
            field: "Sprint (Sprint Completed)",
            oldValue: sprint.name,
            newValue: destinationLabel,
          },
        });
      }
    }

    await db.sprint.update({
      where: { id: sprint.id },
      data: {
        status: SprintStatus.COMPLETED,
        completedAt: new Date(),
      },
    });

    revalidatePath(
      `/${organization.slug}/projects/${sprint.project.key}`,
      "layout"
    );

    return {
      success: true,
      message: `Sprint "${sprint.name}" completed! ${completedIssues.length} issue(s) done, ${unfinishedIssues.length} unfinished issue(s) moved to ${destinationLabel}.`,
      data: {
        completedCount: completedIssues.length,
        movedCount: unfinishedIssues.length,
      },
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    console.error("[completeSprintAction]", error);
    return { success: false, error: "Failed to complete sprint." };
  }
}

/**
 * Assigns or unassigns an issue to a Sprint (or moves it back to the Backlog).
 */
export async function assignIssueToSprintAction(
  rawInput: unknown
): Promise<ActionResponse> {
  try {
    const parsed = assignIssueSprintSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid sprint assignment.",
      };
    }

    const { issueId, sprintId } = parsed.data;
    const targetSprintId = sprintId || null;

    const issue = await db.issue.findUnique({
      where: { id: issueId },
      include: {
        project: true,
        sprint: true,
      },
    });

    if (!issue) {
      return { success: false, error: "Issue not found." };
    }

    const { user, organization } = await requireOrgPermission(
      issue.organizationId,
      "issue:update"
    );

    let newSprintName = "Backlog";
    if (targetSprintId) {
      const targetSprint = await db.sprint.findUnique({
        where: { id: targetSprintId },
      });
      if (!targetSprint || targetSprint.projectId !== issue.projectId) {
        return { success: false, error: "Target sprint not found." };
      }
      newSprintName = targetSprint.name;
    }

    const oldSprintName = issue.sprint?.name || "Backlog";

    await db.issue.update({
      where: { id: issue.id },
      data: { sprintId: targetSprintId },
    });

    if (oldSprintName !== newSprintName) {
      await db.issueActivity.create({
        data: {
          issueId: issue.id,
          actorId: user.id,
          action: "UPDATED_FIELD",
          field: "Sprint",
          oldValue: oldSprintName,
          newValue: newSprintName,
        },
      });
    }

    // Phase 7: Real-time issue update broadcast
    broadcastRealtimeEvent(`org-${issue.organizationId}`, "issue:updated", {
      issueId: issue.id,
      key: issue.key,
      projectId: issue.projectId,
      sprintId: targetSprintId,
    }).catch((e) => console.error("[broadcastRealtimeEvent error]", e));

    revalidatePath(
      `/${organization.slug}/projects/${issue.project.key}`,
      "layout"
    );

    return {
      success: true,
      message: `${issue.key} moved to ${newSprintName}.`,
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to assign issue to sprint." };
  }
}

/**
 * Persists drag-to-prioritize ordering and sprint assignment for Backlog & Sprint lists.
 */
export async function reorderBacklogIssuesAction(
  rawInput: unknown
): Promise<ActionResponse> {
  try {
    const parsed = reorderBacklogIssuesSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid backlog order data.",
      };
    }

    const { projectId, sprintId, orderedIssueIds } = parsed.data;
    const targetSprintId = sprintId || null;

    const project = await db.project.findUnique({
      where: { id: projectId },
    });

    if (!project) {
      return { success: false, error: "Project not found." };
    }

    const { organization } = await requireOrgPermission(
      project.organizationId,
      "issue:update"
    );

    for (let idx = 0; idx < orderedIssueIds.length; idx++) {
      const id = orderedIssueIds[idx];
      await db.issue.update({
        where: { id },
        data: {
          sprintId: targetSprintId,
          backlogOrder: idx,
        },
      });
    }

    revalidatePath(`/${organization.slug}/projects/${project.key}`, "layout");

    return {
      success: true,
      message: "Backlog priority order updated.",
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    console.error("[reorderBacklogIssuesAction]", error);
    return { success: false, error: "Failed to reorder backlog issues." };
  }
}

/**
 * Moves a card on the Kanban board (either reordering within the same status column
 * or transitioning to a different status column while enforcing Phase 3 workflow rules).
 */
export async function moveKanbanCardAction(
  rawInput: unknown
): Promise<
  ActionResponse<{
    requiresTransitionModal?: boolean;
    transitionId?: string;
  }>
> {
  try {
    const parsed = moveKanbanCardSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid board move data.",
      };
    }

    const { issueId, targetStatusKey, orderedIssueIds } = parsed.data;

    const issue = await db.issue.findUnique({
      where: { id: issueId },
      include: {
        project: {
          include: {
            workflowStatuses: true,
            workflowTransitions: true,
          },
        },
      },
    });

    if (!issue) {
      return { success: false, error: "Issue not found." };
    }

    const { user, organization } = await requireOrgPermission(
      issue.organizationId,
      "issue:transition"
    );

    // 1. If moving to a DIFFERENT status column, check workflow transitions & rules
    if (issue.status !== targetStatusKey) {
      const targetStatusObj = issue.project.workflowStatuses.find(
        (s) => s.key === targetStatusKey
      );
      if (!targetStatusObj) {
        return {
          success: false,
          error: `Target status "${targetStatusKey}" does not exist in this project.`,
        };
      }

      // Find matching transition (prefer exact fromStatusKey match over wildcard "*")
      const matchingTransition =
        issue.project.workflowTransitions.find(
          (t) =>
            t.fromStatusKey === issue.status &&
            t.toStatusKey === targetStatusKey
        ) ||
        issue.project.workflowTransitions.find(
          (t) => t.fromStatusKey === "*" && t.toStatusKey === targetStatusKey
        );

      if (matchingTransition) {
        // Check if this transition requires any fields that are currently empty on the issue
        const missingRequired = matchingTransition.requiredFields.filter(
          (field) => {
            if (field === "comment") return true;
            if (field === "resolution") {
              return (
                !issue.resolution && !matchingTransition.autoSetResolution
              );
            }
            if (field === "assigneeId") {
              return (
                !issue.assigneeId &&
                matchingTransition.autoAssignTo !== "CURRENT_USER" &&
                matchingTransition.autoAssignTo !== "PROJECT_LEAD"
              );
            }
            if (field === "storyPoints") return issue.storyPoints === null;
            if (field === "dueDate") return !issue.dueDate;
            if (field === "fixVersion") return !issue.fixVersion;
            if (field === "description") return !issue.description;
            return false;
          }
        );

        if (missingRequired.length > 0) {
          return {
            success: false,
            error: `Transition "${matchingTransition.name}" requires additional fields.`,
            data: {
              requiresTransitionModal: true,
              transitionId: matchingTransition.id,
            },
          };
        }

        const transRes = await executeWorkflowTransitionAction({
          issueId: issue.id,
          transitionId: matchingTransition.id,
        });

        if (!transRes.success) {
          return {
            success: false,
            error: transRes.error || "Workflow transition rejected.",
          };
        }
      } else if (issue.project.workflowTransitions.length > 0) {
        return {
          success: false,
          error: `No workflow transition allows moving directly from "${issue.status}" to "${targetStatusObj.name}".`,
        };
      } else {
        // Fallback when no workflow transitions exist
        const isDone = targetStatusObj.category === StatusCategory.DONE;
        await db.issue.update({
          where: { id: issue.id },
          data: {
            status: targetStatusKey,
            resolution: isDone
              ? issue.resolution || IssueResolution.DONE
              : null,
            resolvedAt: isDone ? issue.resolvedAt || new Date() : null,
          },
        });

        await db.issueActivity.create({
          data: {
            issueId: issue.id,
            actorId: user.id,
            action: "TRANSITIONED",
            field: "Status",
            oldValue: issue.status,
            newValue: targetStatusObj.name,
          },
        });
      }
    }

    // 2. Update boardOrder for the ordered cards in the target column
    if (orderedIssueIds.length > 0) {
      for (let idx = 0; idx < orderedIssueIds.length; idx++) {
        await db.issue.update({
          where: { id: orderedIssueIds[idx] },
          data: { boardOrder: idx },
        });
      }
    }

    // Phase 7: Real-time board card move broadcast
    broadcastRealtimeEvent(`org-${issue.organizationId}`, "board:card-moved", {
      issueId: issue.id,
      key: issue.key,
      projectId: issue.projectId,
      targetStatusKey,
      orderedIssueIds,
    }).catch((e) => console.error("[broadcastRealtimeEvent error]", e));

    revalidatePath(
      `/${organization.slug}/projects/${issue.project.key}`,
      "layout"
    );

    return {
      success: true,
      message: `${issue.key} moved to ${targetStatusKey}.`,
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    console.error("[moveKanbanCardAction]", error);
    return { success: false, error: "Failed to move Kanban card." };
  }
}

/**
 * Updates the WIP (Work In Progress) limit for a Kanban status column.
 */
export async function updateColumnWipLimitAction(
  rawInput: unknown
): Promise<ActionResponse> {
  try {
    const parsed = updateColumnWipLimitSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid WIP limit.",
      };
    }

    const { statusId, wipLimit } = parsed.data;

    const status = await db.workflowStatus.findUnique({
      where: { id: statusId },
      include: { project: true },
    });

    if (!status) {
      return { success: false, error: "Workflow column not found." };
    }

    const { organization } = await requireOrgPermission(
      status.project.organizationId,
      "board:manage"
    );

    await db.workflowStatus.update({
      where: { id: status.id },
      data: { wipLimit: wipLimit ?? null },
    });

    revalidatePath(
      `/${organization.slug}/projects/${status.project.key}`,
      "layout"
    );

    return {
      success: true,
      message: wipLimit
        ? `WIP limit for "${status.name}" set to ${wipLimit}.`
        : `WIP limit cleared for "${status.name}".`,
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to update column WIP limit." };
  }
}

/**
 * Updates startDate and dueDate for an Epic or Issue on the Roadmap (Gantt) timeline.
 */
export async function updateRoadmapDatesAction(
  rawInput: unknown
): Promise<ActionResponse> {
  try {
    const parsed = updateRoadmapDatesSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid roadmap dates.",
      };
    }

    const { issueId, startDate, dueDate } = parsed.data;

    const start = startDate ? new Date(startDate) : null;
    const due = dueDate ? new Date(dueDate) : null;

    if (start && due && due < start) {
      return {
        success: false,
        error: "Due date cannot be earlier than the start date.",
      };
    }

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

    await db.issue.update({
      where: { id: issue.id },
      data: {
        startDate: start,
        dueDate: due,
      },
    });

    await db.issueActivity.create({
      data: {
        issueId: issue.id,
        actorId: user.id,
        action: "UPDATED_FIELD",
        field: "Roadmap Schedule",
        oldValue: `${issue.startDate ? issue.startDate.toISOString().slice(0, 10) : "Unset"} → ${issue.dueDate ? issue.dueDate.toISOString().slice(0, 10) : "Unset"}`,
        newValue: `${start ? start.toISOString().slice(0, 10) : "Unset"} → ${due ? due.toISOString().slice(0, 10) : "Unset"}`,
      },
    });

    // Phase 7: Real-time roadmap update broadcast
    broadcastRealtimeEvent(`org-${issue.organizationId}`, "roadmap:updated", {
      issueId: issue.id,
      key: issue.key,
      projectId: issue.projectId,
      startDate: start,
      dueDate: due,
    }).catch((e) => console.error("[broadcastRealtimeEvent error]", e));

    revalidatePath(
      `/${organization.slug}/projects/${issue.project.key}`,
      "layout"
    );

    return {
      success: true,
      message: `Roadmap schedule updated for ${issue.key}.`,
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to update roadmap schedule." };
  }
}

