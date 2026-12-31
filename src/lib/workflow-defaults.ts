import { Role, StatusCategory, IssueResolution } from "@prisma/client";
import { db } from "@/lib/db";

export const DEFAULT_WORKFLOW_STATUSES = [
  {
    name: "To Do",
    key: "TODO",
    category: StatusCategory.TODO,
    color: "slate",
    order: 0,
  },
  {
    name: "In Progress",
    key: "IN_PROGRESS",
    category: StatusCategory.IN_PROGRESS,
    color: "blue",
    order: 1,
  },
  {
    name: "In Review",
    key: "IN_REVIEW",
    category: StatusCategory.IN_PROGRESS,
    color: "amber",
    order: 2,
  },
  {
    name: "Done",
    key: "DONE",
    category: StatusCategory.DONE,
    color: "emerald",
    order: 3,
  },
] as const;

export const DEFAULT_WORKFLOW_TRANSITIONS = [
  {
    name: "Start Work",
    fromStatusKey: "TODO",
    toStatusKey: "IN_PROGRESS",
    allowedRoles: [Role.OWNER, Role.ADMIN, Role.MEMBER],
    onlyAssignee: false,
    onlyReporter: false,
    requiredFields: [] as string[],
    requireSubtasksClosed: false,
    requireNoBlockerLinks: true,
    autoAssignTo: "CURRENT_USER",
    autoSetResolution: null,
    clearResolution: true,
    clearRemainingEstimate: false,
  },
  {
    name: "Submit for Review",
    fromStatusKey: "IN_PROGRESS",
    toStatusKey: "IN_REVIEW",
    allowedRoles: [Role.OWNER, Role.ADMIN, Role.MEMBER],
    onlyAssignee: false,
    onlyReporter: false,
    requiredFields: ["assigneeId"],
    requireSubtasksClosed: false,
    requireNoBlockerLinks: false,
    autoAssignTo: "NONE",
    autoSetResolution: null,
    clearResolution: false,
    clearRemainingEstimate: false,
  },
  {
    name: "Request Changes",
    fromStatusKey: "IN_REVIEW",
    toStatusKey: "IN_PROGRESS",
    allowedRoles: [Role.OWNER, Role.ADMIN, Role.MEMBER],
    onlyAssignee: false,
    onlyReporter: false,
    requiredFields: ["comment"],
    requireSubtasksClosed: false,
    requireNoBlockerLinks: false,
    autoAssignTo: "NONE",
    autoSetResolution: null,
    clearResolution: true,
    clearRemainingEstimate: false,
  },
  {
    name: "Complete & Resolve",
    fromStatusKey: "IN_REVIEW",
    toStatusKey: "DONE",
    allowedRoles: [Role.OWNER, Role.ADMIN, Role.MEMBER],
    onlyAssignee: false,
    onlyReporter: false,
    requiredFields: ["resolution"],
    requireSubtasksClosed: true,
    requireNoBlockerLinks: true,
    autoAssignTo: "NONE",
    autoSetResolution: IssueResolution.DONE,
    clearResolution: false,
    clearRemainingEstimate: true,
  },
  {
    name: "Mark Done Directly",
    fromStatusKey: "*",
    toStatusKey: "DONE",
    allowedRoles: [Role.OWNER, Role.ADMIN, Role.MEMBER],
    onlyAssignee: false,
    onlyReporter: false,
    requiredFields: ["resolution"],
    requireSubtasksClosed: true,
    requireNoBlockerLinks: false,
    autoAssignTo: "NONE",
    autoSetResolution: IssueResolution.DONE,
    clearResolution: false,
    clearRemainingEstimate: true,
  },
  {
    name: "Reopen Issue",
    fromStatusKey: "DONE",
    toStatusKey: "TODO",
    allowedRoles: [Role.OWNER, Role.ADMIN, Role.MEMBER],
    onlyAssignee: false,
    onlyReporter: false,
    requiredFields: [] as string[],
    requireSubtasksClosed: false,
    requireNoBlockerLinks: false,
    autoAssignTo: "NONE",
    autoSetResolution: null,
    clearResolution: true,
    clearRemainingEstimate: false,
  },
];

/**
 * Ensures a project has its workflow statuses & transitions seeded in MongoDB.
 * Safe for both standalone MongoDB and replica sets.
 */
export async function ensureProjectWorkflow(projectId: string) {
  const existingCount = await db.workflowStatus.count({
    where: { projectId },
  });

  if (existingCount > 0) {
    return;
  }

  for (const st of DEFAULT_WORKFLOW_STATUSES) {
    await db.workflowStatus.create({
      data: {
        projectId,
        name: st.name,
        key: st.key,
        category: st.category,
        color: st.color,
        order: st.order,
      },
    });
  }

  for (const tr of DEFAULT_WORKFLOW_TRANSITIONS) {
    await db.workflowTransition.create({
      data: {
        projectId,
        name: tr.name,
        fromStatusKey: tr.fromStatusKey,
        toStatusKey: tr.toStatusKey,
        allowedRoles: tr.allowedRoles,
        onlyAssignee: tr.onlyAssignee,
        onlyReporter: tr.onlyReporter,
        requiredFields: tr.requiredFields,
        requireSubtasksClosed: tr.requireSubtasksClosed,
        requireNoBlockerLinks: tr.requireNoBlockerLinks,
        autoAssignTo: tr.autoAssignTo,
        autoSetResolution: tr.autoSetResolution,
        clearResolution: tr.clearResolution,
        clearRemainingEstimate: tr.clearRemainingEstimate,
      },
    });
  }
}

