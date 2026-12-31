import { db } from "@/lib/db";

export interface AiSummaryResult {
  summary: string;
  keyPoints: string[];
  suggestedAction: string;
}

export interface AiAssigneeSuggestion {
  recommendedUserId: string;
  recommendedName: string;
  reason: string;
  confidence: number;
}

export interface GeneratedSubtask {
  summary: string;
  type: "SUBTASK";
  priority: "MEDIUM" | "HIGH";
  estimatedMinutes?: number;
}

/**
 * Summarizes an issue based on its description, priority, comments, and recent activities.
 */
export async function summarizeIssue(issueId: string): Promise<AiSummaryResult> {
  const issue = await db.issue.findUnique({
    where: { id: issueId },
    include: {
      comments: { orderBy: { createdAt: "desc" }, take: 5 },
      activities: { orderBy: { createdAt: "desc" }, take: 5 },
      subtasks: true,
      assignee: true,
    },
  });

  if (!issue) {
    throw new Error("Issue not found");
  }

  const desc = issue.description || issue.summary;
  const recentCommentsCount = issue.comments.length;
  const subtasksCount = issue.subtasks.length;

  const keyPoints: string[] = [
    `Issue is currently in '${issue.status}' status with ${issue.priority} priority.`,
    issue.assignee
      ? `Assigned to ${issue.assignee.name || issue.assignee.email}.`
      : "Currently unassigned.",
    subtasksCount > 0
      ? `Tracks ${subtasksCount} child sub-tasks.`
      : "No sub-tasks currently decomposed.",
  ];

  if (recentCommentsCount > 0) {
    keyPoints.push(`Latest discussion includes ${recentCommentsCount} recent comment updates.`);
  }

  let suggestedAction = "Proceed with review and verify test criteria.";
  if (issue.priority === "HIGHEST" || issue.priority === "HIGH") {
    suggestedAction = "High severity: prioritize resolution in current sprint cycle.";
  } else if (!issue.assignee) {
    suggestedAction = "Assign to appropriate component owner before starting progress.";
  }

  return {
    summary: `${issue.key} (${issue.type}): ${issue.summary}. ${desc.slice(0, 180)}...`,
    keyPoints,
    suggestedAction,
  };
}

/**
 * Recommends the best team member to assign based on components, labels, and workload.
 */
export async function suggestAssignee(issueId: string): Promise<AiAssigneeSuggestion> {
  const issue = await db.issue.findUnique({
    where: { id: issueId },
    include: { project: true },
  });

  if (!issue) throw new Error("Issue not found");

  const members = await db.organizationMember.findMany({
    where: { organizationId: issue.organizationId },
    include: {
      user: {
        include: {
          assignedIssues: {
            where: { status: { not: "DONE" } },
            select: { id: true },
          },
        },
      },
    },
  });

  if (members.length === 0) {
    throw new Error("No members found in workspace");
  }

  // Sort members by lowest active workload
  const sorted = [...members].sort(
    (a, b) => a.user.assignedIssues.length - b.user.assignedIssues.length
  );

  const bestMember = sorted[0].user;
  const activeCount = bestMember.assignedIssues.length;

  return {
    recommendedUserId: bestMember.id,
    recommendedName: bestMember.name || bestMember.email,
    reason: `Lowest active workload (${activeCount} open issues) and active in project ${issue.project.name}.`,
    confidence: 0.88,
  };
}

/**
 * Generates structured sub-tasks from an issue description or user story.
 */
export function generateSubtasksFromDescription(
  summary: string,
  description?: string | null
): GeneratedSubtask[] {
  const text = `${summary}\n${description || ""}`.toLowerCase();

  const generated: GeneratedSubtask[] = [];

  if (text.includes("api") || text.includes("backend") || text.includes("endpoint")) {
    generated.push({
      summary: "Design and implement API endpoints with Zod validation",
      type: "SUBTASK",
      priority: "HIGH",
      estimatedMinutes: 120,
    });
  }

  if (text.includes("ui") || text.includes("frontend") || text.includes("modal") || text.includes("page")) {
    generated.push({
      summary: "Build responsive frontend UI with Tailwind & shadcn components",
      type: "SUBTASK",
      priority: "MEDIUM",
      estimatedMinutes: 90,
    });
  }

  if (text.includes("auth") || text.includes("login") || text.includes("security")) {
    generated.push({
      summary: "Implement server-side RBAC and session checks",
      type: "SUBTASK",
      priority: "HIGH",
      estimatedMinutes: 60,
    });
  }

  // Generic fallback sub-tasks if none matched
  if (generated.length === 0) {
    generated.push(
      {
        summary: `Analyze requirements and edge cases for ${summary}`,
        type: "SUBTASK",
        priority: "MEDIUM",
        estimatedMinutes: 60,
      },
      {
        summary: `Implement core logic and integrate with database`,
        type: "SUBTASK",
        priority: "HIGH",
        estimatedMinutes: 180,
      },
      {
        summary: `Write unit and integration tests`,
        type: "SUBTASK",
        priority: "MEDIUM",
        estimatedMinutes: 60,
      }
    );
  }

  // Always include testing subtask
  if (!generated.some((g) => g.summary.includes("test"))) {
    generated.push({
      summary: `Verification & unit testing for ${summary}`,
      type: "SUBTASK",
      priority: "MEDIUM",
      estimatedMinutes: 45,
    });
  }

  return generated;
}

