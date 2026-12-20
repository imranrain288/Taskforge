import { db } from "@/lib/db";
import { IssuePriority, IssueType } from "@prisma/client";
import { broadcastRealtimeEvent } from "@/lib/realtime";
import { notifySlack } from "@/lib/integrations";
import { dispatchWebhooks } from "@/lib/webhooks";

export interface AutomationTriggerParams {
  organizationId: string;
  projectId?: string | null;
  trigger: "ISSUE_CREATED" | "ISSUE_UPDATED" | "ISSUE_TRANSITIONED" | "COMMENT_ADDED";
  issueId: string;
  commentId?: string;
  actorId?: string;
}

export interface AutomationCondition {
  field: string;
  operator: "EQUALS" | "NOT_EQUALS" | "CONTAINS" | "IS_EMPTY" | "IS_NOT_EMPTY";
  value?: any;
}

interface Action {
  type:
    | "SET_PRIORITY"
    | "SET_ASSIGNEE"
    | "SET_STATUS"
    | "ADD_LABEL"
    | "ADD_COMMENT"
    | "SEND_SLACK"
    | "TRIGGER_WEBHOOK";
  value: any;
}

/**
 * Evaluates conditions on an issue object. Returns true if all conditions pass.
 */
export function evaluateConditions(issue: any, conditions: AutomationCondition[]): boolean {
  if (!conditions || conditions.length === 0) return true;

  for (const cond of conditions) {
    const rawVal = issue[cond.field];
    const targetVal = cond.value;

    switch (cond.operator) {
      case "EQUALS": {
        if (typeof rawVal === "string" && typeof targetVal === "string") {
          if (rawVal.toLowerCase() !== targetVal.toLowerCase()) return false;
        } else if (rawVal !== targetVal) {
          return false;
        }
        break;
      }
      case "NOT_EQUALS": {
        if (typeof rawVal === "string" && typeof targetVal === "string") {
          if (rawVal.toLowerCase() === targetVal.toLowerCase()) return false;
        } else if (rawVal === targetVal) {
          return false;
        }
        break;
      }
      case "CONTAINS": {
        if (Array.isArray(rawVal)) {
          if (!rawVal.some((item) => String(item).toLowerCase() === String(targetVal).toLowerCase())) {
            return false;
          }
        } else if (typeof rawVal === "string") {
          if (!rawVal.toLowerCase().includes(String(targetVal).toLowerCase())) {
            return false;
          }
        } else {
          return false;
        }
        break;
      }
      case "IS_EMPTY": {
        if (Array.isArray(rawVal)) {
          if (rawVal.length > 0) return false;
        } else if (rawVal !== null && rawVal !== undefined && rawVal !== "") {
          return false;
        }
        break;
      }
      case "IS_NOT_EMPTY": {
        if (Array.isArray(rawVal)) {
          if (rawVal.length === 0) return false;
        } else if (rawVal === null || rawVal === undefined || rawVal === "") {
          return false;
        }
        break;
      }
      default:
        break;
    }
  }

  return true;
}

/**
 * Runs active automation rules matching a specific trigger for an issue.
 */
export async function evaluateAutomationRules({
  organizationId,
  projectId,
  trigger,
  issueId,
  actorId,
}: AutomationTriggerParams): Promise<void> {
  try {
    const rules = await db.automationRule.findMany({
      where: {
        organizationId,
        enabled: true,
        trigger,
        OR: [
          { projectId: null },
          ...(projectId ? [{ projectId }] : []),
        ],
      },
    });

    if (rules.length === 0) return;

    const issue = await db.issue.findUnique({
      where: { id: issueId },
      include: {
        project: {
          include: {
            workflowStatuses: true,
          },
        },
        assignee: true,
        reporter: true,
      },
    });

    if (!issue) return;

    for (const rule of rules) {
      const conditions = (rule.conditions as unknown as AutomationCondition[]) || [];
      const actions = (rule.actions as unknown as Action[]) || [];

      const matches = evaluateConditions(issue, conditions);
      if (!matches) continue;

      const appliedActions: string[] = [];
      let executionFailed = false;
      let failureReason = "";

      try {
        for (const action of actions) {
          switch (action.type) {
            case "SET_PRIORITY": {
              const priority = action.value as IssuePriority;
              if (Object.values(IssuePriority).includes(priority)) {
                await db.issue.update({
                  where: { id: issue.id },
                  data: { priority },
                });
                await db.issueActivity.create({
                  data: {
                    issueId: issue.id,
                    actorId: actorId || issue.reporterId,
                    action: "UPDATED_FIELD",
                    field: "Priority",
                    oldValue: issue.priority,
                    newValue: `${priority} (via Automation: ${rule.name})`,
                  },
                });
                appliedActions.push(`Set priority to ${priority}`);
              }
              break;
            }

            case "SET_ASSIGNEE": {
              const assigneeId = String(action.value || "");
              if (assigneeId) {
                const targetUser = await db.user.findUnique({
                  where: { id: assigneeId },
                  select: { id: true, name: true, email: true },
                });

                if (targetUser) {
                  await db.issue.update({
                    where: { id: issue.id },
                    data: { assigneeId: targetUser.id },
                  });
                  await db.issueActivity.create({
                    data: {
                      issueId: issue.id,
                      actorId: actorId || issue.reporterId,
                      action: "UPDATED_FIELD",
                      field: "Assignee",
                      oldValue: issue.assignee?.name || issue.assignee?.email || "Unassigned",
                      newValue: `${targetUser.name || targetUser.email} (via Automation: ${rule.name})`,
                    },
                  });
                  appliedActions.push(`Assigned to ${targetUser.name || targetUser.email}`);
                }
              }
              break;
            }

            case "SET_STATUS": {
              const targetStatusKey = String(action.value || "");
              if (targetStatusKey && targetStatusKey !== issue.status) {
                const statusObj = issue.project.workflowStatuses.find(
                  (s) => s.key === targetStatusKey
                );

                await db.issue.update({
                  where: { id: issue.id },
                  data: {
                    status: targetStatusKey,
                    ...(statusObj?.category === "DONE"
                      ? { resolution: "DONE", resolvedAt: new Date() }
                      : {}),
                  },
                });

                await db.issueActivity.create({
                  data: {
                    issueId: issue.id,
                    actorId: actorId || issue.reporterId,
                    action: "TRANSITIONED",
                    field: "Status",
                    oldValue: issue.status,
                    newValue: `${statusObj?.name || targetStatusKey} (via Automation: ${rule.name})`,
                  },
                });
                appliedActions.push(`Transitioned to ${targetStatusKey}`);
              }
              break;
            }

            case "ADD_LABEL": {
              const newLabel = String(action.value || "").trim();
              if (newLabel && !issue.labels.includes(newLabel)) {
                const updatedLabels = [...issue.labels, newLabel];
                await db.issue.update({
                  where: { id: issue.id },
                  data: { labels: updatedLabels },
                });
                appliedActions.push(`Added label "${newLabel}"`);
              }
              break;
            }

            case "ADD_COMMENT": {
              const commentText = String(action.value || "").trim();
              if (commentText) {
                await db.issueComment.create({
                  data: {
                    issueId: issue.id,
                    authorId: actorId || issue.reporterId,
                    body: `🤖 **Automation Bot (${rule.name}):**\n\n${commentText}`,
                  },
                });
                appliedActions.push("Added comment");
              }
              break;
            }

            case "SEND_SLACK": {
              const appUrl = process.env.NEXTAUTH_URL || "http://localhost:3000";
              const issueUrl = `${appUrl}/${issue.project.organizationId}/projects/${issue.project.key}/issues/${issue.key}`;
              await notifySlack({
                organizationId: issue.organizationId,
                projectId: issue.projectId,
                issueKey: issue.key,
                summary: issue.summary,
                type: issue.type,
                priority: issue.priority,
                status: issue.status,
                assigneeName: issue.assignee?.name || issue.assignee?.email,
                actionText: `Automation Rule [${rule.name}] Triggered`,
                linkUrl: issueUrl,
              });
              appliedActions.push("Sent Slack notification");
              break;
            }

            case "TRIGGER_WEBHOOK": {
              await dispatchWebhooks({
                organizationId: issue.organizationId,
                projectId: issue.projectId,
                event: "automation:triggered",
                payload: {
                  ruleId: rule.id,
                  ruleName: rule.name,
                  issueId: issue.id,
                  issueKey: issue.key,
                  summary: issue.summary,
                },
              });
              appliedActions.push("Triggered webhook");
              break;
            }

            default:
              break;
          }
        }
      } catch (actErr) {
        executionFailed = true;
        failureReason = actErr instanceof Error ? actErr.message : "Action failed";
      }

      // Record rule run log
      await db.automationRun.create({
        data: {
          ruleId: rule.id,
          issueId: issue.id,
          status: executionFailed ? "FAILED" : "SUCCESS",
          triggerEvent: trigger,
          details: executionFailed
            ? `Failed: ${failureReason}`
            : `Executed ${appliedActions.length} actions: ${appliedActions.join(", ")}`,
        },
      });

      // Update rule metrics
      await db.automationRule.update({
        where: { id: rule.id },
        data: {
          executionCount: { increment: 1 },
          lastRunAt: new Date(),
        },
      });

      // Broadcast real-time update
      if (appliedActions.length > 0) {
        broadcastRealtimeEvent(`org-${issue.organizationId}`, "issue:updated", {
          issueId: issue.id,
          key: issue.key,
          projectId: issue.projectId,
        }).catch((e) => console.error(e));
      }
    }
  } catch (error) {
    console.error("[evaluateAutomationRules error]", error);
  }
}
