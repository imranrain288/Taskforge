"use server";

import { db } from "@/lib/db";
import { requireAuthUser, AuthorizationError } from "@/lib/permissions";
import {
  summarizeIssue,
  suggestAssignee,
  generateSubtasksFromDescription,
  AiSummaryResult,
  AiAssigneeSuggestion,
  GeneratedSubtask,
} from "@/lib/ai";
import type { ActionResponse } from "./auth.actions";

export async function summarizeIssueAction(
  issueKey: string
): Promise<ActionResponse<AiSummaryResult>> {
  try {
    await requireAuthUser();

    const issue = await db.issue.findUnique({
      where: { key: issueKey },
      select: { id: true },
    });

    if (!issue) {
      return { success: false, error: "Issue not found." };
    }

    const summary = await summarizeIssue(issue.id);

    return {
      success: true,
      data: summary,
    };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to summarize issue." };
  }
}

export async function suggestAssigneeAction(
  issueKey: string
): Promise<ActionResponse<AiAssigneeSuggestion>> {
  try {
    await requireAuthUser();

    const issue = await db.issue.findUnique({
      where: { key: issueKey },
      select: { id: true },
    });

    if (!issue) {
      return { success: false, error: "Issue not found." };
    }

    const suggestion = await suggestAssignee(issue.id);

    return {
      success: true,
      data: suggestion,
    };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to suggest assignee." };
  }
}

export async function generateSubtasksAction(
  summary: string,
  description?: string | null
): Promise<ActionResponse<{ subtasks: GeneratedSubtask[] }>> {
  try {
    await requireAuthUser();

    if (!summary || !summary.trim()) {
      return { success: false, error: "Summary is required to generate sub-tasks." };
    }

    const subtasks = generateSubtasksFromDescription(summary, description);

    return {
      success: true,
      data: { subtasks },
    };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to generate sub-tasks." };
  }
}

