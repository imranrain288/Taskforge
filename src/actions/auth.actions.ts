"use server";

import crypto from "crypto";
import bcrypt from "bcryptjs";
import { AuthError } from "next-auth";
import { Role } from "@prisma/client";
import { db } from "@/lib/db";
import { signIn, signOut } from "@/lib/auth";
import { sendEmail } from "@/lib/email";
import { slugify } from "@/lib/utils";
import {
  signUpSchema,
  signInSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from "@/lib/validators";

export type ActionResponse<T = undefined> = {
  success: boolean;
  message?: string;
  error?: string;
  data?: T;
};

/**
 * Registers a new user with email & password, creates a default personal workspace
 * so they immediately land in a working TaskForge organization, and signs them in.
 * Uses sequential MongoDB writes so it works on both standalone local MongoDB and Atlas replica sets.
 */
export async function registerUserAction(
  rawInput: unknown
): Promise<ActionResponse<{ orgSlug: string }>> {
  try {
    const parsed = signUpSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid input data.",
      };
    }

    const { name, email, password } = parsed.data;

    const existingUser = await db.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      return {
        success: false,
        error: "An account with this email already exists.",
      };
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const baseSlug = slugify(`${name}-workspace`) || "workspace";
    const uniqueSlug = `${baseSlug}-${crypto.randomBytes(3).toString("hex")}`;

    // 1. Create User document
    const user = await db.user.create({
      data: {
        name,
        email,
        passwordHash,
        timezone: "UTC",
      },
    });

    // 2. Create default Organization document
    const org = await db.organization.create({
      data: {
        name: `${name}'s Workspace`,
        slug: uniqueSlug,
        description: "Default workspace created on signup",
      },
    });

    // 3. Create OWNER membership
    await db.organizationMember.create({
      data: {
        organizationId: org.id,
        userId: user.id,
        role: Role.OWNER,
      },
    });

    // 4. Create starter project
    await db.project.create({
      data: {
        organizationId: org.id,
        name: "First Project",
        key: `TF${crypto.randomInt(100, 999)}`,
        description:
          "Welcome to TaskForge! Track your team issues and sprints here.",
        leadId: user.id,
      },
    });

    await signIn("credentials", {
      email,
      password,
      redirect: false,
    });

    return {
      success: true,
      message: "Account created successfully!",
      data: { orgSlug: org.slug },
    };
  } catch (error) {
    console.error("[registerUserAction]", error);
    return {
      success: false,
      error: "Failed to register account. Please try again.",
    };
  }
}

/**
 * Signs in a user using email and password credentials.
 */
export async function loginWithCredentialsAction(
  rawInput: unknown
): Promise<ActionResponse> {
  try {
    const parsed = signInSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid credentials.",
      };
    }

    const { email, password } = parsed.data;

    await signIn("credentials", {
      email,
      password,
      redirect: false,
    });

    return {
      success: true,
      message: "Signed in successfully.",
    };
  } catch (error) {
    if (error instanceof AuthError) {
      switch (error.type) {
        case "CredentialsSignin":
          return { success: false, error: "Invalid email or password." };
        default:
          return { success: false, error: "Authentication failed." };
      }
    }
    throw error;
  }
}

/**
 * Signs out the current user.
 */
export async function logoutAction() {
  await signOut({ redirectTo: "/login" });
}

/**
 * Generates a password reset token and sends a reset link via email (or console in dev).
 */
export async function forgotPasswordAction(
  rawInput: unknown
): Promise<ActionResponse<{ previewResetUrl?: string }>> {
  try {
    const parsed = forgotPasswordSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Please provide a valid email.",
      };
    }

    const { email } = parsed.data;
    const user = await db.user.findUnique({ where: { email } });

    // Always return success even if user does not exist to prevent email enumeration
    if (!user) {
      return {
        success: true,
        message: "If an account exists for that email, a password reset link has been sent.",
      };
    }

    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 1000 * 60 * 60); // 1 hour

    await db.passwordResetToken.create({
      data: {
        email,
        token,
        expiresAt,
        userId: user.id,
      },
    });

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    const resetUrl = `${appUrl}/reset-password?token=${token}`;

    const emailResult = await sendEmail({
      to: email,
      subject: "Reset your TaskForge password",
      html: `
        <div style="font-family: sans-serif; max-width: 520px; margin: 0 auto;">
          <h2>Reset your TaskForge Password</h2>
          <p>Hello ${user.name || "there"},</p>
          <p>We received a request to reset your TaskForge password. Click the button below to choose a new password:</p>
          <p><a href="${resetUrl}" style="display:inline-block;padding:10px 18px;background:#2563eb;color:#fff;text-decoration:none;border-radius:6px;">Reset Password</a></p>
          <p>Or copy this link: <br/><code>${resetUrl}</code></p>
          <p>This link will expire in 1 hour.</p>
        </div>
      `,
    });

    return {
      success: true,
      message: "Password reset instructions have been sent to your email.",
      data:
        emailResult.simulated && process.env.NODE_ENV === "development"
          ? { previewResetUrl: resetUrl }
          : undefined,
    };
  } catch (error) {
    console.error("[forgotPasswordAction]", error);
    return {
      success: false,
      error: "Failed to process password reset request.",
    };
  }
}

/**
 * Resets a user's password using a valid token.
 */
export async function resetPasswordAction(
  rawInput: unknown
): Promise<ActionResponse> {
  try {
    const parsed = resetPasswordSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid reset request.",
      };
    }

    const { token, password } = parsed.data;

    const resetRecord = await db.passwordResetToken.findUnique({
      where: { token },
    });

    if (!resetRecord || resetRecord.used || resetRecord.expiresAt < new Date()) {
      return {
        success: false,
        error: "This password reset token is invalid or has expired.",
      };
    }

    const passwordHash = await bcrypt.hash(password, 12);

    await db.user.update({
      where: { id: resetRecord.userId },
      data: { passwordHash },
    });

    await db.passwordResetToken.update({
      where: { id: resetRecord.id },
      data: { used: true },
    });

    return {
      success: true,
      message: "Your password has been updated. You can now sign in.",
    };
  } catch (error) {
    console.error("[resetPasswordAction]", error);
    return {
      success: false,
      error: "Could not reset password. Please try again.",
    };
  }
}
