import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {},
}));

import { Role } from "@prisma/client";
import { ROLE_HIERARCHY, hasRolePermission } from "@/lib/permissions";

describe("Permissions and RBAC Hierarchy", () => {
  it("enforces strict hierarchy values: OWNER > ADMIN > MEMBER > VIEWER", () => {
    expect(ROLE_HIERARCHY[Role.OWNER]).toBeGreaterThan(ROLE_HIERARCHY[Role.ADMIN]);
    expect(ROLE_HIERARCHY[Role.ADMIN]).toBeGreaterThan(ROLE_HIERARCHY[Role.MEMBER]);
    expect(ROLE_HIERARCHY[Role.MEMBER]).toBeGreaterThan(ROLE_HIERARCHY[Role.VIEWER]);
  });

  it("permits OWNER for all privileged actions", () => {
    expect(hasRolePermission(Role.OWNER, "org:delete")).toBe(true);
    expect(hasRolePermission(Role.OWNER, "org:update")).toBe(true);
    expect(hasRolePermission(Role.OWNER, "project:delete")).toBe(true);
    expect(hasRolePermission(Role.OWNER, "project:archive")).toBe(true);
    expect(hasRolePermission(Role.OWNER, "issue:create")).toBe(true);
    expect(hasRolePermission(Role.OWNER, "issue:view")).toBe(true);
  });

  it("prevents ADMIN from deleting organization or deleting project", () => {
    expect(hasRolePermission(Role.ADMIN, "org:delete")).toBe(false);
    expect(hasRolePermission(Role.ADMIN, "project:delete")).toBe(false);
    // But ADMIN can invite members and archive projects
    expect(hasRolePermission(Role.ADMIN, "org:invite")).toBe(true);
    expect(hasRolePermission(Role.ADMIN, "project:archive")).toBe(true);
  });

  it("permits MEMBER to create and update issues, but denies admin actions", () => {
    expect(hasRolePermission(Role.MEMBER, "issue:create")).toBe(true);
    expect(hasRolePermission(Role.MEMBER, "issue:update")).toBe(true);
    expect(hasRolePermission(Role.MEMBER, "issue:comment")).toBe(true);
    expect(hasRolePermission(Role.MEMBER, "sprint:manage")).toBe(true);

    // Denied org administration
    expect(hasRolePermission(Role.MEMBER, "org:invite")).toBe(false);
    expect(hasRolePermission(Role.MEMBER, "org:manage_members")).toBe(false);
    expect(hasRolePermission(Role.MEMBER, "project:create")).toBe(false);
  });

  it("limits VIEWER to read-only actions and voting/watching", () => {
    expect(hasRolePermission(Role.VIEWER, "org:view")).toBe(true);
    expect(hasRolePermission(Role.VIEWER, "project:view")).toBe(true);
    expect(hasRolePermission(Role.VIEWER, "issue:view")).toBe(true);
    expect(hasRolePermission(Role.VIEWER, "issue:vote_watch")).toBe(true);

    // Mutating actions denied
    expect(hasRolePermission(Role.VIEWER, "issue:create")).toBe(false);
    expect(hasRolePermission(Role.VIEWER, "issue:update")).toBe(false);
    expect(hasRolePermission(Role.VIEWER, "issue:delete")).toBe(false);
    expect(hasRolePermission(Role.VIEWER, "issue:comment")).toBe(false);
    expect(hasRolePermission(Role.VIEWER, "project:create")).toBe(false);
  });
});
