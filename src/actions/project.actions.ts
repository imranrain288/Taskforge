"use server";

import { revalidatePath } from "next/cache";
import { ProjectStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { requireOrgPermission, AuthorizationError } from "@/lib/permissions";
import { createProjectSchema, updateProjectSchema } from "@/lib/validators";
import { ensureProjectWorkflow } from "@/lib/workflow-defaults";
import type { ActionResponse } from "./auth.actions";

/**
 * Creates a new project with a globally unique uppercase Project Key (e.g., PROJ).
 * Enforces ADMIN or OWNER role on the server.
 */
export async function createProjectAction(
  rawInput: unknown
): Promise<ActionResponse<{ key: string }>> {
  try {
    const parsed = createProjectSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid project input.",
      };
    }

    const { organizationId, name, key, description, leadId } = parsed.data;

    // Server-side RBAC check: only ADMIN or OWNER can create projects
    const { user, organization } = await requireOrgPermission(
      organizationId,
      "project:create"
    );

    const existingKey = await db.project.findUnique({
      where: { key },
    });

    if (existingKey) {
      return {
        success: false,
        error: `Project key "${key}" is already in use. Please pick a unique key.`,
      };
    }

    const project = await db.project.create({
      data: {
        organizationId,
        name,
        key,
        description: description || null,
        leadId: leadId || user.id,
        status: ProjectStatus.ACTIVE,
      },
    });

    await ensureProjectWorkflow(project.id);

    revalidatePath(`/${organization.slug}`, "layout");

    return {
      success: true,
      message: `Project "${project.name}" (${project.key}) created!`,
      data: { key: project.key },
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    console.error("[createProjectAction]", error);
    return {
      success: false,
      error: "Failed to create project.",
    };
  }
}

/**
 * Updates project details (name, key, description, lead, status).
 * Enforces MEMBER+ for general updates, and ADMIN+ for archiving/unarchiving.
 */
export async function updateProjectAction(
  rawInput: unknown
): Promise<ActionResponse<{ key: string }>> {
  try {
    const parsed = updateProjectSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message || "Invalid project update data.",
      };
    }

    const { projectId, name, key, description, leadId, status } = parsed.data;

    const existingProject = await db.project.findUnique({
      where: { id: projectId },
    });

    if (!existingProject) {
      return { success: false, error: "Project not found." };
    }

    // If archiving/restoring status is changing, require project:archive (ADMIN/OWNER)
    const requiredAction =
      status && status !== existingProject.status
        ? "project:archive"
        : "project:update";

    const { organization } = await requireOrgPermission(
      existingProject.organizationId,
      requiredAction
    );

    if (key !== existingProject.key) {
      const duplicateKey = await db.project.findUnique({
        where: { key },
      });
      if (duplicateKey) {
        return {
          success: false,
          error: `Project key "${key}" is already taken.`,
        };
      }
    }

    const updated = await db.project.update({
      where: { id: projectId },
      data: {
        name,
        key,
        description: description || null,
        leadId: leadId || null,
        status: status ?? existingProject.status,
      },
    });

    revalidatePath(`/${organization.slug}`, "layout");

    return {
      success: true,
      message: `Project "${updated.name}" updated.`,
      data: { key: updated.key },
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    console.error("[updateProjectAction]", error);
    return {
      success: false,
      error: "Failed to update project.",
    };
  }
}

/**
 * Toggles a project between ACTIVE and ARCHIVED status.
 * Requires ADMIN or OWNER permission on the server.
 */
export async function toggleArchiveProjectAction(
  projectId: string
): Promise<ActionResponse> {
  try {
    const project = await db.project.findUnique({
      where: { id: projectId },
    });

    if (!project) {
      return { success: false, error: "Project not found." };
    }

    const { organization } = await requireOrgPermission(
      project.organizationId,
      "project:archive"
    );

    const nextStatus =
      project.status === ProjectStatus.ACTIVE
        ? ProjectStatus.ARCHIVED
        : ProjectStatus.ACTIVE;

    await db.project.update({
      where: { id: projectId },
      data: { status: nextStatus },
    });

    revalidatePath(`/${organization.slug}`, "layout");

    return {
      success: true,
      message:
        nextStatus === ProjectStatus.ARCHIVED
          ? `Project ${project.key} archived.`
          : `Project ${project.key} restored to active.`,
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { success: false, error: error.message };
    }
    return {
      success: false,
      error: "Failed to change project archive status.",
    };
  }
}

