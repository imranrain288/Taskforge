import { Role } from "@prisma/client";
import { db } from "@/lib/db";
import { auth } from "@/lib/auth";

export const ROLE_HIERARCHY: Record<Role, number> = {
  OWNER: 40,
  ADMIN: 30,
  MEMBER: 20,
  VIEWER: 10,
};

export type PermissionAction =
  | "org:view"
  | "org:update"
  | "org:delete"
  | "org:invite"
  | "org:manage_members"
  | "project:view"
  | "project:create"
  | "project:update"
  | "project:archive"
  | "project:delete"
  | "issue:view"
  | "issue:create"
  | "issue:update"
  | "issue:delete"
  | "issue:comment"
  | "issue:vote_watch"
  | "issue:transition"
  | "custom_field:manage"
  | "workflow:view"
  | "workflow:manage"
  | "sprint:manage"
  | "board:manage"
  | "filter:view"
  | "filter:create"
  | "filter:share"
  | "dashboard:view"
  | "dashboard:manage";

const ACTION_MIN_ROLE: Record<PermissionAction, Role> = {
  "org:view": Role.VIEWER,
  "org:update": Role.ADMIN,
  "org:delete": Role.OWNER,
  "org:invite": Role.ADMIN,
  "org:manage_members": Role.ADMIN,
  "project:view": Role.VIEWER,
  "project:create": Role.ADMIN,
  "project:update": Role.MEMBER,
  "project:archive": Role.ADMIN,
  "project:delete": Role.OWNER,
  "issue:view": Role.VIEWER,
  "issue:create": Role.MEMBER,
  "issue:update": Role.MEMBER,
  "issue:delete": Role.MEMBER,
  "issue:comment": Role.MEMBER,
  "issue:vote_watch": Role.VIEWER,
  "issue:transition": Role.VIEWER, // Specific transition allowedRoles are checked in executeWorkflowTransitionAction
  "custom_field:manage": Role.MEMBER,
  "workflow:view": Role.VIEWER,
  "workflow:manage": Role.MEMBER,
  "sprint:manage": Role.MEMBER,
  "board:manage": Role.MEMBER,
  "filter:view": Role.VIEWER,
  "filter:create": Role.VIEWER,
  "filter:share": Role.MEMBER,
  "dashboard:view": Role.VIEWER,
  "dashboard:manage": Role.MEMBER,
};

export function hasRolePermission(userRole: Role, action: PermissionAction): boolean {
  const requiredRole = ACTION_MIN_ROLE[action];
  return ROLE_HIERARCHY[userRole] >= ROLE_HIERARCHY[requiredRole];
}

export class AuthorizationError extends Error {
  public statusCode: number;
  constructor(message = "You do not have permission to perform this action.", statusCode = 403) {
    super(message);
    this.name = "AuthorizationError";
    this.statusCode = statusCode;
  }
}

/**
 * Enforces authentication on the server and returns the current user.
 */
export async function requireAuthUser() {
  const session = await auth();
  if (!session?.user?.id) {
    throw new AuthorizationError("Authentication required. Please sign in.", 401);
  }
  const user = await db.user.findUnique({
    where: { id: session.user.id },
  });
  if (!user) {
    throw new AuthorizationError("User account not found.", 401);
  }
  return user;
}

/**
 * Enforces organization membership and minimum role permission on the server.
 */
export async function requireOrgPermission(
  organizationId: string,
  action: PermissionAction
) {
  const user = await requireAuthUser();

  const membership = await db.organizationMember.findUnique({
    where: {
      organizationId_userId: {
        organizationId,
        userId: user.id,
      },
    },
    include: {
      organization: true,
    },
  });

  if (!membership) {
    throw new AuthorizationError("You are not a member of this workspace.", 403);
  }

  if (!hasRolePermission(membership.role, action)) {
    throw new AuthorizationError(
      `Insufficient permissions. Required role: ${ACTION_MIN_ROLE[action]}, your role: ${membership.role}.`,
      403
    );
  }

  return { user, membership, organization: membership.organization };
}
