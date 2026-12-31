"use server";

import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { requireAuthUser, AuthorizationError } from "@/lib/permissions";
import {
  generateTotpSetup,
  verifyTotpToken,
  generateBackupRecoveryCodes,
} from "@/lib/totp";
import {
  enableTwoFactorSchema,
  disableTwoFactorSchema,
} from "@/lib/validators";
import { logAuditEvent } from "@/lib/audit";
import type { ActionResponse } from "./auth.actions";

export async function initiateTwoFactorSetupAction(): Promise<
  ActionResponse<{
    secret: string;
    otpauthUrl: string;
    qrCodeDataUrl: string;
  }>
> {
  try {
    const user = await requireAuthUser();

    if (user.twoFactorEnabled) {
      return {
        success: false,
        error: "Two-factor authentication is already enabled for your account.",
      };
    }

    const setup = await generateTotpSetup(user.email);

    return {
      success: true,
      data: setup,
    };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to initiate 2FA setup." };
  }
}

export async function confirmTwoFactorEnableAction(
  rawInput: unknown
): Promise<
  ActionResponse<{
    backupCodes: string[];
  }>
> {
  try {
    const user = await requireAuthUser();
    const parsed = enableTwoFactorSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid 2FA verification code.",
      };
    }

    const { secret, token } = parsed.data;

    // Verify token against the generated secret
    const isValid = verifyTotpToken(token, secret);
    if (!isValid) {
      return {
        success: false,
        error: "Invalid 6-digit verification code. Please check your authenticator app and try again.",
      };
    }

    // Generate 10 backup recovery codes
    const { plaintextCodes, hashedCodes } = generateBackupRecoveryCodes(10);

    await db.user.update({
      where: { id: user.id },
      data: {
        twoFactorEnabled: true,
        twoFactorSecret: secret,
        twoFactorBackupCodes: hashedCodes,
      },
    });

    await logAuditEvent({
      userId: user.id,
      action: "2FA_ENABLED",
      entityType: "SECURITY",
      entityId: user.id,
      details: "User enabled Time-based One-Time Password (TOTP) two-factor authentication.",
    });

    return {
      success: true,
      message: "Two-factor authentication has been enabled successfully!",
      data: { backupCodes: plaintextCodes },
    };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to enable two-factor authentication." };
  }
}

export async function disableTwoFactorAction(
  rawInput: unknown
): Promise<ActionResponse> {
  try {
    const user = await requireAuthUser();
    const parsed = disableTwoFactorSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Password is required to disable 2FA.",
      };
    }

    if (!user.passwordHash) {
      return {
        success: false,
        error: "Accounts signed up with OAuth must use password credentials to manage security settings.",
      };
    }

    const validPassword = await bcrypt.compare(
      parsed.data.password,
      user.passwordHash
    );

    if (!validPassword) {
      return { success: false, error: "Incorrect password." };
    }

    await db.user.update({
      where: { id: user.id },
      data: {
        twoFactorEnabled: false,
        twoFactorSecret: null,
        twoFactorBackupCodes: [],
      },
    });

    await logAuditEvent({
      userId: user.id,
      action: "2FA_DISABLED",
      entityType: "SECURITY",
      entityId: user.id,
      details: "User disabled two-factor authentication.",
    });

    return {
      success: true,
      message: "Two-factor authentication disabled.",
    };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to disable 2FA." };
  }
}

export async function regenerateBackupCodesAction(): Promise<
  ActionResponse<{ backupCodes: string[] }>
> {
  try {
    const user = await requireAuthUser();

    if (!user.twoFactorEnabled) {
      return {
        success: false,
        error: "2FA is not enabled on this account.",
      };
    }

    const { plaintextCodes, hashedCodes } = generateBackupRecoveryCodes(10);

    await db.user.update({
      where: { id: user.id },
      data: { twoFactorBackupCodes: hashedCodes },
    });

    await logAuditEvent({
      userId: user.id,
      action: "BACKUP_CODES_REGENERATED",
      entityType: "SECURITY",
      entityId: user.id,
      details: "Regenerated 10 emergency 2FA backup recovery codes.",
    });

    return {
      success: true,
      message: "New backup codes generated. Old codes are now invalid.",
      data: { backupCodes: plaintextCodes },
    };
  } catch (error: unknown) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return { success: false, error: "Failed to regenerate backup codes." };
  }
}

