"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import {
  requireAuthUser,
  requireOrgPermission,
  AuthorizationError,
} from "@/lib/permissions";
import { updateIntegrationConfigSchema } from "@/lib/validators";
import { isValidSlackWebhookUrl } from "@/lib/url-security";
import type { ActionResponse } from "./auth.actions";

export async function getIntegrationConfigsAction(orgSlug: string): Promise<
  ActionResponse<{
    configs: Array<{
      id: string;
      provider: string;
      enabled: boolean;
      config: any;
      projectId: string | null;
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

    await requireOrgPermission(org.id, "project:create");

    const configs = await db.integrationConfig.findMany({
      where: { organizationId: org.id },
      include: {
        project: {
          select: { id: true, name: true, key: true },
        },
      },
    });

    return {
      success: true,
      data: { configs },
    };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to fetch integrations." };
  }
}

export async function saveIntegrationConfigAction(
  rawInput: unknown
): Promise<ActionResponse> {
  try {
    await requireAuthUser();
    const parsed = updateIntegrationConfigSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid integration config.",
      };
    }

    const { organizationId, projectId, provider, enabled, config } = parsed.data;

    if (
      provider === "SLACK" &&
      typeof config.webhookUrl === "string" &&
      config.webhookUrl.trim() !== "" &&
      !isValidSlackWebhookUrl(config.webhookUrl.trim())
    ) {
      return {
        success: false,
        error:
          "Please provide a valid Slack webhook URL starting with https://hooks.slack.com/services/",
      };
    }

    const { organization } = await requireOrgPermission(
      organizationId,
      "project:create"
    );

    await db.integrationConfig.upsert({
      where: {
        organizationId_projectId_provider: {
          organizationId,
          projectId: projectId || (null as any),
          provider,
        },
      },
      create: {
        organizationId,
        projectId: projectId || null,
        provider,
        enabled,
        config,
      },
      update: {
        enabled,
        config,
      },
    });

    revalidatePath(`/${organization.slug}/settings`, "layout");

    return {
      success: true,
      message: `${provider === "SLACK" ? "Slack" : "GitHub"} integration settings saved.`,
    };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to save integration config." };
  }
}

export async function testSlackWebhookAction(
  organizationId: string,
  webhookUrl: string
): Promise<ActionResponse> {
  try {
    await requireOrgPermission(organizationId, "project:create");

    if (!webhookUrl || !isValidSlackWebhookUrl(webhookUrl.trim())) {
      return {
        success: false,
        error:
          "Please provide a valid Slack webhook URL starting with https://hooks.slack.com/services/",
      };
    }

    const res = await fetch(webhookUrl.trim(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      redirect: "error",
      body: JSON.stringify({
        text: "⚡ TaskForge Slack integration verified successfully!",
        blocks: [
          {
            type: "section",
            text: {
              type: "mrkdwn",
              text: "*⚡ TaskForge Slack integration verified successfully!*",
            },
          },
          {
            type: "context",
            elements: [
              {
                type: "mrkdwn",
                text: "Your workspace is now connected to receive real-time issue updates.",
              },
            ],
          },
        ],
      }),
    });

    if (!res.ok) {
      return {
        success: false,
        error: `Slack returned status code ${res.status}. Check your webhook URL.`,
      };
    }

    return {
      success: true,
      message: "Test message posted to Slack channel successfully!",
    };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return {
      success: false,
      error: "Network error reaching Slack. Check the webhook URL.",
    };
  }
}
