"use server";

import crypto from "crypto";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import {
  requireAuthUser,
  requireOrgPermission,
  AuthorizationError,
} from "@/lib/permissions";
import {
  createWebhookSchema,
  updateWebhookSchema,
  createIncomingWebhookSchema,
} from "@/lib/validators";
import { dispatchWebhooks } from "@/lib/webhooks";
import { validateExternalWebhookUrl } from "@/lib/url-security";
import type { ActionResponse } from "./auth.actions";

export async function getWebhooksAction(orgSlug: string): Promise<
  ActionResponse<{
    webhooks: Array<{
      id: string;
      name: string;
      url: string;
      events: string[];
      isActive: boolean;
      createdAt: Date;
      project: { id: string; name: string; key: string } | null;
      _count: { deliveries: number };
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

    const webhooks = await db.webhook.findMany({
      where: { organizationId: org.id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        url: true,
        events: true,
        isActive: true,
        createdAt: true,
        project: {
          select: { id: true, name: true, key: true },
        },
        _count: {
          select: { deliveries: true },
        },
      },
    });

    return {
      success: true,
      data: { webhooks },
    };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to fetch webhooks." };
  }
}

export async function createWebhookAction(
  rawInput: unknown
): Promise<ActionResponse<{ webhookId: string }>> {
  try {
    await requireAuthUser();
    const parsed = createWebhookSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid webhook input.",
      };
    }

    const { organizationId, projectId, name, url, secret, events, isActive } =
      parsed.data;

    const urlCheck = validateExternalWebhookUrl(url);
    if (!urlCheck.valid) {
      return {
        success: false,
        error: urlCheck.error || "Invalid webhook URL.",
      };
    }

    const { organization } = await requireOrgPermission(
      organizationId,
      "project:create"
    );

    const generatedSecret = secret || crypto.randomBytes(24).toString("hex");

    const webhook = await db.webhook.create({
      data: {
        organizationId,
        projectId: projectId || null,
        name,
        url,
        secret: generatedSecret,
        events,
        isActive,
      },
    });

    revalidatePath(`/${organization.slug}/settings`, "layout");

    return {
      success: true,
      message: `Webhook "${name}" created.`,
      data: { webhookId: webhook.id },
    };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to create webhook." };
  }
}

export async function deleteWebhookAction(
  webhookId: string
): Promise<ActionResponse> {
  try {
    await requireAuthUser();

    const webhook = await db.webhook.findUnique({
      where: { id: webhookId },
      include: { organization: true },
    });

    if (!webhook) {
      return { success: false, error: "Webhook not found." };
    }

    await requireOrgPermission(webhook.organizationId, "project:create");

    await db.webhook.delete({ where: { id: webhookId } });

    revalidatePath(`/${webhook.organization.slug}/settings`, "layout");

    return { success: true, message: "Webhook deleted." };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to delete webhook." };
  }
}

export async function testWebhookDeliveryAction(
  webhookId: string
): Promise<ActionResponse> {
  try {
    const user = await requireAuthUser();

    const webhook = await db.webhook.findUnique({
      where: { id: webhookId },
    });

    if (!webhook) {
      return { success: false, error: "Webhook not found." };
    }

    await requireOrgPermission(webhook.organizationId, "project:create");

    await dispatchWebhooks({
      organizationId: webhook.organizationId,
      projectId: webhook.projectId,
      event: "webhook:test",
      payload: {
        test: true,
        message: "This is a test event from TaskForge webhook manager.",
        sentAt: new Date().toISOString(),
        sentBy: user.email,
      },
    });

    return {
      success: true,
      message: "Test event dispatched. Check delivery logs below.",
    };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to dispatch test webhook." };
  }
}

export async function getWebhookDeliveriesAction(
  webhookId: string,
  limit = 20
): Promise<
  ActionResponse<{
    deliveries: Array<{
      id: string;
      event: string;
      statusCode: number | null;
      success: boolean;
      responseBody: string | null;
      durationMs: number | null;
      createdAt: Date;
    }>;
  }>
> {
  try {
    await requireAuthUser();

    const webhook = await db.webhook.findUnique({
      where: { id: webhookId },
      select: { organizationId: true },
    });

    if (!webhook) {
      return { success: false, error: "Webhook not found." };
    }

    await requireOrgPermission(webhook.organizationId, "project:create");

    const deliveries = await db.webhookDelivery.findMany({
      where: { webhookId },
      orderBy: { createdAt: "desc" },
      take: limit,
    });

    return {
      success: true,
      data: { deliveries },
    };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to fetch webhook deliveries." };
  }
}

// -----------------------------------------------------------------------------
// INCOMING WEBHOOKS
// -----------------------------------------------------------------------------

export async function getIncomingWebhooksAction(orgSlug: string): Promise<
  ActionResponse<{
    incomingWebhooks: Array<{
      id: string;
      name: string;
      secret: string;
      defaultIssueType: string;
      defaultPriority: string;
      isActive: boolean;
      createdAt: Date;
      project: { id: string; name: string; key: string };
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

    const incomingWebhooks = await db.incomingWebhook.findMany({
      where: { organizationId: org.id },
      orderBy: { createdAt: "desc" },
      include: {
        project: {
          select: { id: true, name: true, key: true },
        },
      },
    });

    return {
      success: true,
      data: { incomingWebhooks },
    };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to fetch incoming webhooks." };
  }
}

export async function createIncomingWebhookAction(
  rawInput: unknown
): Promise<ActionResponse<{ webhookId: string; endpointUrl: string }>> {
  try {
    await requireAuthUser();
    const parsed = createIncomingWebhookSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid incoming webhook.",
      };
    }

    const { organizationId, projectId, name, defaultIssueType, defaultPriority } =
      parsed.data;

    const { organization } = await requireOrgPermission(
      organizationId,
      "project:create"
    );

    const secret = crypto.randomBytes(20).toString("hex");

    const webhook = await db.incomingWebhook.create({
      data: {
        organizationId,
        projectId,
        name,
        secret,
        defaultIssueType,
        defaultPriority,
        isActive: true,
      },
    });

    const appUrl = process.env.NEXTAUTH_URL || "http://localhost:3000";
    const endpointUrl = `${appUrl}/api/webhooks/incoming/${secret}`;

    revalidatePath(`/${organization.slug}/settings`, "layout");

    return {
      success: true,
      message: `Incoming webhook "${name}" created.`,
      data: { webhookId: webhook.id, endpointUrl },
    };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to create incoming webhook." };
  }
}

export async function deleteIncomingWebhookAction(
  id: string
): Promise<ActionResponse> {
  try {
    await requireAuthUser();

    const webhook = await db.incomingWebhook.findUnique({
      where: { id },
      include: { organization: true },
    });

    if (!webhook) {
      return { success: false, error: "Incoming webhook not found." };
    }

    await requireOrgPermission(webhook.organizationId, "project:create");

    await db.incomingWebhook.delete({ where: { id } });

    revalidatePath(`/${webhook.organization.slug}/settings`, "layout");

    return { success: true, message: "Incoming webhook deleted." };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to delete incoming webhook." };
  }
}
