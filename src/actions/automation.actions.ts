"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import {
  requireAuthUser,
  requireOrgPermission,
  AuthorizationError,
} from "@/lib/permissions";
import {
  createAutomationRuleSchema,
  updateAutomationRuleSchema,
} from "@/lib/validators";
import type { ActionResponse } from "./auth.actions";

export async function getAutomationRulesAction(
  orgSlug: string,
  projectId?: string
): Promise<
  ActionResponse<{
    rules: Array<{
      id: string;
      name: string;
      description: string | null;
      enabled: boolean;
      trigger: string;
      conditions: any;
      actions: any;
      executionCount: number;
      lastRunAt: Date | null;
      createdAt: Date;
      project: { id: string; name: string; key: string } | null;
    }>;
  }>
> {
  try {
    await requireAuthUser();

    const org = await db.organization.findUnique({
      where: { slug: orgSlug },
      select: { id: true },
    });

    if (!org) {
      return { success: false, error: "Workspace not found." };
    }

    await requireOrgPermission(org.id, "project:view");

    const rules = await db.automationRule.findMany({
      where: {
        organizationId: org.id,
        ...(projectId ? { projectId } : {}),
      },
      orderBy: { createdAt: "desc" },
      include: {
        project: {
          select: { id: true, name: true, key: true },
        },
      },
    });

    return {
      success: true,
      data: { rules },
    };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to fetch automation rules." };
  }
}

export async function createAutomationRuleAction(
  rawInput: unknown
): Promise<ActionResponse<{ ruleId: string }>> {
  try {
    const user = await requireAuthUser();
    const parsed = createAutomationRuleSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid automation rule.",
      };
    }

    const {
      organizationId,
      projectId,
      name,
      description,
      trigger,
      conditions,
      actions,
      enabled,
    } = parsed.data;

    const { organization } = await requireOrgPermission(
      organizationId,
      "project:create"
    );

    const rule = await db.automationRule.create({
      data: {
        organizationId,
        projectId: projectId || null,
        name,
        description: description || null,
        trigger,
        conditions,
        actions,
        enabled,
        createdById: user.id,
      },
    });

    revalidatePath(`/${organization.slug}/settings`, "layout");

    return {
      success: true,
      message: `Automation rule "${name}" created.`,
      data: { ruleId: rule.id },
    };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to create automation rule." };
  }
}

export async function toggleAutomationRuleAction(
  ruleId: string,
  enabled: boolean
): Promise<ActionResponse> {
  try {
    await requireAuthUser();

    const rule = await db.automationRule.findUnique({
      where: { id: ruleId },
      include: { organization: true },
    });

    if (!rule) {
      return { success: false, error: "Rule not found." };
    }

    await requireOrgPermission(rule.organizationId, "project:create");

    await db.automationRule.update({
      where: { id: ruleId },
      data: { enabled },
    });

    revalidatePath(`/${rule.organization.slug}/settings`, "layout");

    return {
      success: true,
      message: `Rule ${enabled ? "enabled" : "disabled"}.`,
    };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to toggle rule." };
  }
}

export async function deleteAutomationRuleAction(
  ruleId: string
): Promise<ActionResponse> {
  try {
    await requireAuthUser();

    const rule = await db.automationRule.findUnique({
      where: { id: ruleId },
      include: { organization: true },
    });

    if (!rule) {
      return { success: false, error: "Rule not found." };
    }

    await requireOrgPermission(rule.organizationId, "project:create");

    await db.automationRule.delete({ where: { id: ruleId } });

    revalidatePath(`/${rule.organization.slug}/settings`, "layout");

    return {
      success: true,
      message: `Automation rule deleted.`,
    };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to delete rule." };
  }
}

export async function getAutomationRunsAction(
  ruleId: string,
  limit = 20
): Promise<
  ActionResponse<{
    runs: Array<{
      id: string;
      status: string;
      triggerEvent: string;
      details: string | null;
      createdAt: Date;
      issue: { id: string; key: string; summary: string } | null;
    }>;
  }>
> {
  try {
    await requireAuthUser();

    const rule = await db.automationRule.findUnique({
      where: { id: ruleId },
      select: { organizationId: true },
    });

    if (!rule) {
      return { success: false, error: "Rule not found." };
    }

    await requireOrgPermission(rule.organizationId, "project:view");

    const runs = await db.automationRun.findMany({
      where: { ruleId },
      orderBy: { createdAt: "desc" },
      take: limit,
      include: {
        issue: {
          select: { id: true, key: true, summary: true },
        },
      },
    });

    return {
      success: true,
      data: { runs },
    };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to fetch rule runs." };
  }
}
