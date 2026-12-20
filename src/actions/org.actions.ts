"use server";

import crypto from "crypto";
import { revalidatePath } from "next/cache";
import { Role, InviteStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import {
  requireAuthUser,
  requireOrgPermission,
  AuthorizationError,
} from "@/lib/permissions";
import {
  createOrganizationSchema,
  updateOrganizationSchema,
  inviteMemberSchema,
  updateMemberRoleSchema,
  removeMemberSchema,
} from "@/lib/validators";
import type { ActionResponse } from "./auth.actions";

/**
 * Creates a new organization/workspace and assigns the creator as OWNER.
 * Uses sequential MongoDB creates so standalone local MongoDB instances work without replica set errors.
 */
export async function createOrganizationAction(
  rawInput: unknown
): Promise<ActionResponse<{ slug: string }>> {
  try {
    const user = await requireAuthUser();

    const parsed = createOrganizationSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid workspace data.",
      };
    }

    const { name, slug, description } = parsed.data;

    const existing = await db.organization.findUnique({
      where: { slug },
    });

    if (existing) {
      return {
        success: false,
        error: `Workspace URL slug "${slug}" is already taken. Please choose another.`,
      };
    }

    const org = await db.organization.create({
      data: {
        name,
        slug,
        description: description || null,
      },
    });

    await db.organizationMember.create({
      data: {
        organizationId: org.id,
        userId: user.id,
        role: Role.OWNER,
      },
    });

    revalidatePath("/", "layout");

    return {
      success: true,
      message: `Workspace "${name}" created!`,
      data: { slug: org.slug },
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    console.error("[createOrganizationAction]", error);
    return {
      success: false,
      error: "Failed to create workspace.",
    };
  }
}

/**
 * Updates workspace details. Requires ADMIN or OWNER role.
 */
export async function updateOrganizationAction(
  rawInput: unknown
): Promise<ActionResponse> {
  try {
    const parsed = updateOrganizationSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid workspace details.",
      };
    }

    const { organizationId, name, description } = parsed.data;
    const { organization } = await requireOrgPermission(organizationId, "org:update");

    await db.organization.update({
      where: { id: organizationId },
      data: {
        name,
        description: description || null,
      },
    });

    revalidatePath(`/${organization.slug}`, "layout");

    return {
      success: true,
      message: "Workspace settings updated.",
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    console.error("[updateOrganizationAction]", error);
    return {
      success: false,
      error: "Failed to update workspace.",
    };
  }
}

/**
 * Regenerates the workspace shared invite code. Requires ADMIN or OWNER role.
 */
export async function regenerateInviteLinkAction(
  organizationId: string
): Promise<ActionResponse<{ inviteCode: string }>> {
  try {
    const { organization } = await requireOrgPermission(organizationId, "org:invite");

    const newInviteCode = crypto.randomBytes(12).toString("hex");

    const updated = await db.organization.update({
      where: { id: organizationId },
      data: { inviteCode: newInviteCode },
    });

    revalidatePath(`/${organization.slug}/members`);

    return {
      success: true,
      message: "Invite link regenerated.",
      data: { inviteCode: updated.inviteCode },
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return {
      success: false,
      error: "Failed to regenerate invite link.",
    };
  }
}

/**
 * Invites a member by email with a specific Role. Requires ADMIN or OWNER role.
 */
export async function inviteMemberByEmailAction(
  rawInput: unknown
): Promise<ActionResponse<{ inviteUrl: string }>> {
  try {
    const parsed = inviteMemberSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid invitation input.",
      };
    }

    const { organizationId, email, role } = parsed.data;
    const { user, organization } = await requireOrgPermission(
      organizationId,
      "org:invite"
    );

    // Check if user is already a member
    const existingUser = await db.user.findUnique({ where: { email } });
    if (existingUser) {
      const existingMember = await db.organizationMember.findUnique({
        where: {
          organizationId_userId: {
            organizationId,
            userId: existingUser.id,
          },
        },
      });
      if (existingMember) {
        return {
          success: false,
          error: "This user is already a member of the workspace.",
        };
      }
    }

    const token = crypto.randomBytes(24).toString("hex");
    const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7); // 7 days

    await db.invitation.create({
      data: {
        organizationId,
        email,
        role,
        token,
        invitedById: user.id,
        expiresAt,
      },
    });

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    const inviteUrl = `${appUrl}/invite/${token}`;

    await sendEmail({
      to: email,
      subject: `You've been invited to join ${organization.name} on TaskForge`,
      html: `
        <div style="font-family: sans-serif; max-width: 520px; margin: 0 auto;">
          <h2>Join ${organization.name} on TaskForge</h2>
          <p>${user.name || user.email} invited you to join <strong>${organization.name}</strong> with the <strong>${role}</strong> role.</p>
          <p><a href="${inviteUrl}" style="display:inline-block;padding:10px 18px;background:#2563eb;color:#fff;text-decoration:none;border-radius:6px;">Accept Invitation</a></p>
          <p>Or copy this link: <br/><code>${inviteUrl}</code></p>
        </div>
      `,
    });

    revalidatePath(`/${organization.slug}/members`);

    return {
      success: true,
      message: `Invitation sent to ${email}.`,
      data: { inviteUrl },
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    console.error("[inviteMemberByEmailAction]", error);
    return {
      success: false,
      error: "Failed to send invitation.",
    };
  }
}

/**
 * Accepts either an email invitation token OR a workspace shared inviteCode.
 */
export async function acceptInvitationAction(
  tokenOrCode: string
): Promise<ActionResponse<{ orgSlug: string }>> {
  try {
    const user = await requireAuthUser();

    // 1. Check if token matches a specific email Invitation
    const invitation = await db.invitation.findUnique({
      where: { token: tokenOrCode },
      include: { organization: true },
    });

    if (invitation) {
      if (invitation.status !== InviteStatus.PENDING || invitation.expiresAt < new Date()) {
        return {
          success: false,
          error: "This invitation has expired or was already used.",
        };
      }

      const existingMembership = await db.organizationMember.findUnique({
        where: {
          organizationId_userId: {
            organizationId: invitation.organizationId,
            userId: user.id,
          },
        },
      });

      if (!existingMembership) {
        await db.organizationMember.create({
          data: {
            organizationId: invitation.organizationId,
            userId: user.id,
            role: invitation.role,
          },
        });
      }

      await db.invitation.update({
        where: { id: invitation.id },
        data: { status: InviteStatus.ACCEPTED },
      });

      revalidatePath("/", "layout");
      return {
        success: true,
        message: `Joined ${invitation.organization.name}!`,
        data: { orgSlug: invitation.organization.slug },
      };
    }

    // 2. Otherwise check if token matches an Organization's shared inviteCode
    const orgByCode = await db.organization.findUnique({
      where: { inviteCode: tokenOrCode },
    });

    if (!orgByCode) {
      return {
        success: false,
        error: "Invalid or expired invitation link.",
      };
    }

    const existingMembership = await db.organizationMember.findUnique({
      where: {
        organizationId_userId: {
          organizationId: orgByCode.id,
          userId: user.id,
        },
      },
    });

    if (!existingMembership) {
      await db.organizationMember.create({
        data: {
          organizationId: orgByCode.id,
          userId: user.id,
          role: Role.MEMBER,
        },
      });
    }

    revalidatePath("/", "layout");
    return {
      success: true,
      message: `Joined ${orgByCode.name}!`,
      data: { orgSlug: orgByCode.slug },
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    console.error("[acceptInvitationAction]", error);
    return {
      success: false,
      error: "Failed to accept invitation.",
    };
  }
}

/**
 * Updates a member's role. Enforces RBAC on server (only ADMIN/OWNER, and only OWNER can promote/modify OWNER).
 */
export async function updateMemberRoleAction(
  rawInput: unknown
): Promise<ActionResponse> {
  try {
    const parsed = updateMemberRoleSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid input.",
      };
    }

    const { organizationId, memberId, role } = parsed.data;
    const { membership: actorMembership, organization } = await requireOrgPermission(
      organizationId,
      "org:manage_members"
    );

    const targetMember = await db.organizationMember.findUnique({
      where: { id: memberId },
    });

    if (!targetMember || targetMember.organizationId !== organizationId) {
      return { success: false, error: "Member not found in this workspace." };
    }

    // Only an OWNER can change an OWNER's role or assign the OWNER role
    if (
      (targetMember.role === Role.OWNER || role === Role.OWNER) &&
      actorMembership.role !== Role.OWNER
    ) {
      return {
        success: false,
        error: "Only a Workspace Owner can grant or revoke the Owner role.",
      };
    }

    // Prevent removing the last OWNER
    if (targetMember.role === Role.OWNER && role !== Role.OWNER) {
      const ownerCount = await db.organizationMember.count({
        where: { organizationId, role: Role.OWNER },
      });
      if (ownerCount <= 1) {
        return {
          success: false,
          error: "Workspace must have at least one Owner.",
        };
      }
    }

    await db.organizationMember.update({
      where: { id: memberId },
      data: { role },
    });

    revalidatePath(`/${organization.slug}/members`);

    return {
      success: true,
      message: "Member role updated.",
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return {
      success: false,
      error: "Failed to update member role.",
    };
  }
}

/**
 * Removes a member from the workspace. Enforces RBAC on server.
 */
export async function removeMemberAction(
  rawInput: unknown
): Promise<ActionResponse> {
  try {
    const parsed = removeMemberSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid input.",
      };
    }

    const { organizationId, memberId } = parsed.data;
    const { membership: actorMembership, organization } = await requireOrgPermission(
      organizationId,
      "org:manage_members"
    );

    const targetMember = await db.organizationMember.findUnique({
      where: { id: memberId },
    });

    if (!targetMember || targetMember.organizationId !== organizationId) {
      return { success: false, error: "Member not found." };
    }

    if (targetMember.role === Role.OWNER && actorMembership.role !== Role.OWNER) {
      return {
        success: false,
        error: "Admins cannot remove a Workspace Owner.",
      };
    }

    if (targetMember.role === Role.OWNER) {
      const ownerCount = await db.organizationMember.count({
        where: { organizationId, role: Role.OWNER },
      });
      if (ownerCount <= 1) {
        return {
          success: false,
          error: "Cannot remove the last Owner of the workspace.",
        };
      }
    }

    await db.organizationMember.delete({
      where: { id: memberId },
    });

    revalidatePath(`/${organization.slug}/members`);

    return {
      success: true,
      message: "Member removed from workspace.",
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return {
      success: false,
      error: "Failed to remove member.",
    };
  }
}
