"use server";

import { revalidatePath } from "next/cache";
import { DashboardGadgetSize, DashboardGadgetType } from "@prisma/client";
import { db } from "@/lib/db";
import { requireOrgPermission } from "@/lib/permissions";
import {
  createDashboardSchema,
  updateDashboardSchema,
  addDashboardGadgetSchema,
  updateDashboardGadgetSchema,
  reorderDashboardGadgetsSchema,
} from "@/lib/validators";

const DEFAULT_GADGET_BLUEPRINTS: Array<{
  title: string;
  gadgetType: DashboardGadgetType;
  size: DashboardGadgetSize;
  daysRange: number;
}> = [
  {
    title: "Sprint Burndown Chart",
    gadgetType: DashboardGadgetType.BURNDOWN,
    size: DashboardGadgetSize.HALF,
    daysRange: 14,
  },
  {
    title: "Sprint Burnup Chart",
    gadgetType: DashboardGadgetType.BURNUP,
    size: DashboardGadgetSize.HALF,
    daysRange: 14,
  },
  {
    title: "Sprint Velocity (Committed vs Completed)",
    gadgetType: DashboardGadgetType.VELOCITY,
    size: DashboardGadgetSize.HALF,
    daysRange: 30,
  },
  {
    title: "Workload per Team Member",
    gadgetType: DashboardGadgetType.WORKLOAD_PER_USER,
    size: DashboardGadgetSize.HALF,
    daysRange: 14,
  },
  {
    title: "Cumulative Flow Diagram (CFD)",
    gadgetType: DashboardGadgetType.CUMULATIVE_FLOW,
    size: DashboardGadgetSize.FULL,
    daysRange: 14,
  },
  {
    title: "Created vs. Resolved Issues",
    gadgetType: DashboardGadgetType.CREATED_VS_RESOLVED,
    size: DashboardGadgetSize.HALF,
    daysRange: 14,
  },
  {
    title: "Sprint Report & Scope Breakdown",
    gadgetType: DashboardGadgetType.SPRINT_REPORT,
    size: DashboardGadgetSize.HALF,
    daysRange: 14,
  },
];

/**
 * Ensures the workspace has at least one default dashboard populated with all 7 Agile & Recharts gadgets.
 */
export async function ensureDefaultDashboardForOrg(
  organizationId: string,
  ownerId: string
) {
  const existingCount = await db.dashboard.count({
    where: { organizationId },
  });

  if (existingCount > 0) {
    return;
  }

  const dashboard = await db.dashboard.create({
    data: {
      organizationId,
      ownerId,
      name: "Executive & Agile Analytics",
      description:
        "Customizable workspace dashboard with Burndown, Burnup, Velocity, Sprint Report, Cumulative Flow, Created vs Resolved, and Workload per User.",
      isDefault: true,
      isShared: true,
    },
  });

  for (let i = 0; i < DEFAULT_GADGET_BLUEPRINTS.length; i++) {
    const bp = DEFAULT_GADGET_BLUEPRINTS[i];
    await db.dashboardGadget.create({
      data: {
        dashboardId: dashboard.id,
        title: bp.title,
        gadgetType: bp.gadgetType,
        size: bp.size,
        daysRange: bp.daysRange,
        position: i,
      },
    });
  }
}

/**
 * Create a new customizable dashboard (with starter gadgets).
 */
export async function createDashboardAction(input: {
  organizationId: string;
  name: string;
  description?: string;
  isShared?: boolean;
  seedAllGadgets?: boolean;
}) {
  try {
    const parsed = createDashboardSchema.safeParse(input);
    if (!parsed.success) {
      return {
        error: parsed.error.errors[0]?.message || "Invalid dashboard input",
      };
    }

    const { organizationId, name, description, isShared } = parsed.data;
    const { user, organization } = await requireOrgPermission(
      organizationId,
      "dashboard:manage"
    );

    const dashboard = await db.dashboard.create({
      data: {
        organizationId,
        ownerId: user.id,
        name,
        description: description || null,
        isShared,
        isDefault: false,
      },
    });

    const blueprints =
      input.seedAllGadgets !== false
        ? DEFAULT_GADGET_BLUEPRINTS
        : DEFAULT_GADGET_BLUEPRINTS.slice(0, 4);

    for (let i = 0; i < blueprints.length; i++) {
      const bp = blueprints[i];
      await db.dashboardGadget.create({
        data: {
          dashboardId: dashboard.id,
          title: bp.title,
          gadgetType: bp.gadgetType,
          size: bp.size,
          daysRange: bp.daysRange,
          position: i,
        },
      });
    }

    revalidatePath(`/${organization.slug}/reports`);
    return { success: true, dashboard };
  } catch (error: any) {
    console.error("[createDashboardAction]", error);
    return { error: error?.message || "Failed to create dashboard" };
  }
}

/**
 * Update dashboard metadata (name, description, sharing).
 */
export async function updateDashboardAction(input: {
  dashboardId: string;
  name: string;
  description?: string;
  isShared?: boolean;
}) {
  try {
    const parsed = updateDashboardSchema.safeParse(input);
    if (!parsed.success) {
      return {
        error: parsed.error.errors[0]?.message || "Invalid dashboard update input",
      };
    }

    const { dashboardId, name, description, isShared } = parsed.data;

    const existing = await db.dashboard.findUnique({
      where: { id: dashboardId },
    });

    if (!existing) {
      return { error: "Dashboard not found" };
    }

    const { user, membership, organization } = await requireOrgPermission(
      existing.organizationId,
      "dashboard:manage"
    );

    if (
      existing.ownerId !== user.id &&
      membership.role !== "OWNER" &&
      membership.role !== "ADMIN"
    ) {
      return {
        error: "Only the dashboard owner or a workspace admin can edit this dashboard",
      };
    }

    const updated = await db.dashboard.update({
      where: { id: dashboardId },
      data: {
        name,
        description: description || null,
        isShared,
      },
    });

    revalidatePath(`/${organization.slug}/reports`);
    return { success: true, dashboard: updated };
  } catch (error: any) {
    console.error("[updateDashboardAction]", error);
    return { error: error?.message || "Failed to update dashboard" };
  }
}

/**
 * Delete a custom dashboard.
 */
export async function deleteDashboardAction(dashboardId: string) {
  try {
    const existing = await db.dashboard.findUnique({
      where: { id: dashboardId },
    });

    if (!existing) {
      return { error: "Dashboard not found" };
    }

    const { user, membership, organization } = await requireOrgPermission(
      existing.organizationId,
      "dashboard:manage"
    );

    if (
      existing.ownerId !== user.id &&
      membership.role !== "OWNER" &&
      membership.role !== "ADMIN"
    ) {
      return {
        error: "Only the dashboard owner or a workspace admin can delete this dashboard",
      };
    }

    const count = await db.dashboard.count({
      where: { organizationId: existing.organizationId },
    });

    if (count <= 1) {
      return {
        error: "Cannot delete the last remaining dashboard in the workspace",
      };
    }

    await db.dashboard.delete({
      where: { id: dashboardId },
    });

    revalidatePath(`/${organization.slug}/reports`);
    return { success: true };
  } catch (error: any) {
    console.error("[deleteDashboardAction]", error);
    return { error: error?.message || "Failed to delete dashboard" };
  }
}

/**
 * Add a new gadget to a dashboard.
 */
export async function addDashboardGadgetAction(input: {
  dashboardId: string;
  title: string;
  gadgetType: DashboardGadgetType;
  size?: DashboardGadgetSize;
  projectId?: string | null;
  sprintId?: string | null;
  daysRange?: number;
}) {
  try {
    const parsed = addDashboardGadgetSchema.safeParse(input);
    if (!parsed.success) {
      return {
        error: parsed.error.errors[0]?.message || "Invalid gadget configuration",
      };
    }

    const {
      dashboardId,
      title,
      gadgetType,
      size,
      projectId,
      sprintId,
      daysRange,
    } = parsed.data;

    const dashboard = await db.dashboard.findUnique({
      where: { id: dashboardId },
      include: {
        gadgets: {
          select: { position: true },
          orderBy: { position: "desc" },
          take: 1,
        },
      },
    });

    if (!dashboard) {
      return { error: "Dashboard not found" };
    }

    const { organization } = await requireOrgPermission(
      dashboard.organizationId,
      "dashboard:manage"
    );

    const nextPosition =
      dashboard.gadgets.length > 0 ? dashboard.gadgets[0].position + 1 : 0;

    const gadget = await db.dashboardGadget.create({
      data: {
        dashboardId,
        title,
        gadgetType,
        size,
        projectId: projectId || null,
        sprintId: sprintId || null,
        daysRange,
        position: nextPosition,
      },
    });

    revalidatePath(`/${organization.slug}/reports`);
    return { success: true, gadget };
  } catch (error: any) {
    console.error("[addDashboardGadgetAction]", error);
    return { error: error?.message || "Failed to add gadget to dashboard" };
  }
}

/**
 * Update an existing gadget's title, size (HALF / FULL), project filter, sprint filter, or date window.
 */
export async function updateDashboardGadgetAction(input: {
  gadgetId: string;
  title: string;
  size: DashboardGadgetSize;
  projectId?: string | null;
  sprintId?: string | null;
  daysRange?: number;
}) {
  try {
    const parsed = updateDashboardGadgetSchema.safeParse(input);
    if (!parsed.success) {
      return {
        error: parsed.error.errors[0]?.message || "Invalid gadget settings",
      };
    }

    const { gadgetId, title, size, projectId, sprintId, daysRange } =
      parsed.data;

    const existing = await db.dashboardGadget.findUnique({
      where: { id: gadgetId },
      include: { dashboard: true },
    });

    if (!existing) {
      return { error: "Gadget not found" };
    }

    const { organization } = await requireOrgPermission(
      existing.dashboard.organizationId,
      "dashboard:manage"
    );

    const updated = await db.dashboardGadget.update({
      where: { id: gadgetId },
      data: {
        title,
        size,
        projectId: projectId || null,
        sprintId: sprintId || null,
        daysRange,
      },
    });

    revalidatePath(`/${organization.slug}/reports`);
    return { success: true, gadget: updated };
  } catch (error: any) {
    console.error("[updateDashboardGadgetAction]", error);
    return { error: error?.message || "Failed to update gadget" };
  }
}

/**
 * Remove a gadget from a dashboard.
 */
export async function removeDashboardGadgetAction(gadgetId: string) {
  try {
    const existing = await db.dashboardGadget.findUnique({
      where: { id: gadgetId },
      include: { dashboard: true },
    });

    if (!existing) {
      return { error: "Gadget not found" };
    }

    const { organization } = await requireOrgPermission(
      existing.dashboard.organizationId,
      "dashboard:manage"
    );

    await db.dashboardGadget.delete({
      where: { id: gadgetId },
    });

    revalidatePath(`/${organization.slug}/reports`);
    return { success: true };
  } catch (error: any) {
    console.error("[removeDashboardGadgetAction]", error);
    return { error: error?.message || "Failed to remove gadget" };
  }
}

/**
 * Persist drag-and-drop gadget ordering on a dashboard.
 */
export async function reorderDashboardGadgetsAction(input: {
  dashboardId: string;
  orderedGadgetIds: string[];
}) {
  try {
    const parsed = reorderDashboardGadgetsSchema.safeParse(input);
    if (!parsed.success) {
      return {
        error: parsed.error.errors[0]?.message || "Invalid gadget order data",
      };
    }

    const { dashboardId, orderedGadgetIds } = parsed.data;

    const dashboard = await db.dashboard.findUnique({
      where: { id: dashboardId },
    });

    if (!dashboard) {
      return { error: "Dashboard not found" };
    }

    const { organization } = await requireOrgPermission(
      dashboard.organizationId,
      "dashboard:manage"
    );

    for (let index = 0; index < orderedGadgetIds.length; index++) {
      await db.dashboardGadget.update({
        where: { id: orderedGadgetIds[index] },
        data: { position: index },
      });
    }

    revalidatePath(`/${organization.slug}/reports`);
    return { success: true };
  } catch (error: any) {
    console.error("[reorderDashboardGadgetsAction]", error);
    return { error: error?.message || "Failed to reorder dashboard gadgets" };
  }
}

