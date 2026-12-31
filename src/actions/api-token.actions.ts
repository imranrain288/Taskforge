"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import {
  requireAuthUser,
  requireOrgPermission,
  AuthorizationError,
} from "@/lib/permissions";
import { createApiTokenSchema } from "@/lib/validators";
import { generateApiToken } from "@/lib/api-tokens";
import type { ActionResponse } from "./auth.actions";

export async function getApiTokensAction(orgSlug: string): Promise<
  ActionResponse<{
    tokens: Array<{
      id: string;
      name: string;
      tokenPrefix: string;
      scopes: string[];
      expiresAt: Date | null;
      lastUsedAt: Date | null;
      revokedAt: Date | null;
      createdAt: Date;
      user: { id: string; name: string | null; email: string };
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

    const tokens = await db.apiToken.findMany({
      where: { organizationId: org.id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        tokenPrefix: true,
        scopes: true,
        expiresAt: true,
        lastUsedAt: true,
        revokedAt: true,
        createdAt: true,
        user: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    return {
      success: true,
      data: { tokens },
    };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to fetch API tokens." };
  }
}

export async function createApiTokenAction(
  rawInput: unknown
): Promise<
  ActionResponse<{
    tokenId: string;
    plaintextToken: string;
    tokenPrefix: string;
  }>
> {
  try {
    const user = await requireAuthUser();
    const parsed = createApiTokenSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid API token input.",
      };
    }

    const { organizationId, name, scopes, expiresInDays } = parsed.data;

    const { organization } = await requireOrgPermission(
      organizationId,
      "project:create"
    );

    const { token, tokenPrefix, tokenHash } = generateApiToken();

    const expiresAt =
      expiresInDays > 0
        ? new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000)
        : null;

    const apiToken = await db.apiToken.create({
      data: {
        userId: user.id,
        organizationId,
        name,
        tokenHash,
        tokenPrefix,
        scopes,
        expiresAt,
      },
    });

    revalidatePath(`/${organization.slug}/settings`, "layout");

    return {
      success: true,
      message: "API token generated. Make sure to copy it now; you won't be able to see it again!",
      data: {
        tokenId: apiToken.id,
        plaintextToken: token,
        tokenPrefix,
      },
    };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to generate API token." };
  }
}

export async function revokeApiTokenAction(
  tokenId: string
): Promise<ActionResponse> {
  try {
    await requireAuthUser();

    const token = await db.apiToken.findUnique({
      where: { id: tokenId },
      include: { organization: true },
    });

    if (!token) {
      return { success: false, error: "Token not found." };
    }

    await requireOrgPermission(token.organizationId, "project:create");

    await db.apiToken.update({
      where: { id: tokenId },
      data: { revokedAt: new Date() },
    });

    revalidatePath(`/${token.organization.slug}/settings`, "layout");

    return { success: true, message: "API token revoked." };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to revoke API token." };
  }
}
