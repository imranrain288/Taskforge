"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireOrgPermission } from "@/lib/permissions";
import {
  globalSearchSchema,
  createSavedFilterSchema,
  updateSavedFilterSchema,
  upsertFilterSubscriptionSchema,
} from "@/lib/validators";
import { parseJqlQuery, evaluateJqlOnIssues, JqlIssueRecord } from "@/lib/jql";
import { sendEmail } from "@/lib/email";

export interface GlobalSearchResult {
  issues: Array<{
    id: string;
    key: string;
    summary: string;
    type: string;
    status: string;
    priority: string;
    projectKey: string;
    projectName: string;
    assigneeName: string | null;
  }>;
  projects: Array<{
    id: string;
    key: string;
    name: string;
    description: string | null;
    issueCount: number;
  }>;
  people: Array<{
    id: string;
    userId: string;
    name: string;
    email: string;
    image: string | null;
    role: string;
  }>;
  filters: Array<{
    id: string;
    name: string;
    jql: string;
    isShared: boolean;
    isStarred: boolean;
  }>;
}

/**
 * Global search across issues, projects, people, and saved filters in an organization.
 * Used by the Command Palette (Cmd+K / Ctrl+K).
 */
export async function globalSearchAction(input: {
  organizationId: string;
  query: string;
}): Promise<{ error?: string; data?: GlobalSearchResult }> {
  try {
    const parsed = globalSearchSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.errors[0]?.message || "Invalid search input" };
    }

    const { organizationId, query } = parsed.data;
    const { user } = await requireOrgPermission(organizationId, "filter:view");

    const q = query.trim().toLowerCase();

    const [allIssues, allProjects, allMembers, allFilters] = await Promise.all([
      db.issue.findMany({
        where: { organizationId },
        include: {
          project: { select: { key: true, name: true, status: true } },
          assignee: { select: { name: true } },
        },
        orderBy: { updatedAt: "desc" },
        take: 150,
      }),
      db.project.findMany({
        where: { organizationId, status: "ACTIVE" },
        include: {
          _count: { select: { issues: true } },
        },
        orderBy: { updatedAt: "desc" },
      }),
      db.organizationMember.findMany({
        where: { organizationId },
        include: {
          user: {
            select: { id: true, name: true, email: true, image: true },
          },
        },
        orderBy: { joinedAt: "asc" },
      }),
      db.savedFilter.findMany({
        where: {
          organizationId,
          OR: [{ ownerId: user.id }, { isShared: true }],
        },
        orderBy: [{ isStarred: "desc" }, { updatedAt: "desc" }],
        take: 30,
      }),
    ]);

    const activeIssues = allIssues.filter((i) => i.project.status === "ACTIVE");

    const matchedIssues = (
      !q
        ? activeIssues.slice(0, 8)
        : activeIssues
            .filter(
              (issue) =>
                issue.key.toLowerCase().includes(q) ||
                issue.summary.toLowerCase().includes(q) ||
                (issue.description || "").toLowerCase().includes(q) ||
                issue.labels.some((lbl) => lbl.toLowerCase().includes(q)) ||
                issue.status.toLowerCase().includes(q)
            )
            .slice(0, 10)
    ).map((issue) => ({
      id: issue.id,
      key: issue.key,
      summary: issue.summary,
      type: issue.type,
      status: issue.status,
      priority: issue.priority,
      projectKey: issue.project.key,
      projectName: issue.project.name,
      assigneeName: issue.assignee?.name || null,
    }));

    const matchedProjects = (
      !q
        ? allProjects.slice(0, 5)
        : allProjects
            .filter(
              (proj) =>
                proj.key.toLowerCase().includes(q) ||
                proj.name.toLowerCase().includes(q) ||
                (proj.description || "").toLowerCase().includes(q)
            )
            .slice(0, 6)
    ).map((proj) => ({
      id: proj.id,
      key: proj.key,
      name: proj.name,
      description: proj.description,
      issueCount: proj._count.issues,
    }));

    const matchedPeople = (
      !q
        ? allMembers.slice(0, 5)
        : allMembers
            .filter(
              (m) =>
                (m.user.name || "").toLowerCase().includes(q) ||
                m.user.email.toLowerCase().includes(q) ||
                m.role.toLowerCase().includes(q)
            )
            .slice(0, 6)
    ).map((m) => ({
      id: m.id,
      userId: m.user.id,
      name: m.user.name || m.user.email,
      email: m.user.email,
      image: m.user.image,
      role: m.role,
    }));

    const matchedFilters = (
      !q
        ? allFilters.slice(0, 5)
        : allFilters
            .filter(
              (f) =>
                f.name.toLowerCase().includes(q) ||
                f.jql.toLowerCase().includes(q) ||
                (f.description || "").toLowerCase().includes(q)
            )
            .slice(0, 6)
    ).map((f) => ({
      id: f.id,
      name: f.name,
      jql: f.jql,
      isShared: f.isShared,
      isStarred: f.isStarred,
    }));

    return {
      data: {
        issues: matchedIssues,
        projects: matchedProjects,
        people: matchedPeople,
        filters: matchedFilters,
      },
    };
  } catch (error: any) {
    console.error("[globalSearchAction]", error);
    return { error: error?.message || "Failed to execute global search" };
  }
}

/**
 * Create a new Saved Filter with server-side JQL syntax validation and RBAC checks.
 */
export async function createSavedFilterAction(input: {
  organizationId: string;
  projectId?: string | null;
  name: string;
  description?: string;
  jql: string;
  isShared?: boolean;
  isStarred?: boolean;
}) {
  try {
    const parsed = createSavedFilterSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.errors[0]?.message || "Invalid filter data" };
    }

    const { organizationId, projectId, name, description, jql, isShared, isStarred } =
      parsed.data;

    const { user, organization } = await requireOrgPermission(
      organizationId,
      isShared ? "filter:share" : "filter:create"
    );

    const parsedJql = parseJqlQuery(jql);
    if (!parsedJql.valid) {
      return { error: `Invalid JQL query: ${parsedJql.error}` };
    }

    const filter = await db.savedFilter.create({
      data: {
        organizationId,
        projectId: projectId || null,
        ownerId: user.id,
        name,
        description: description || null,
        jql,
        isShared,
        isStarred,
      },
    });

    revalidatePath(`/${organization.slug}/search`);

    return { success: true, filter };
  } catch (error: any) {
    console.error("[createSavedFilterAction]", error);
    return { error: error?.message || "Failed to save filter" };
  }
}

/**
 * Update an existing Saved Filter.
 */
export async function updateSavedFilterAction(input: {
  filterId: string;
  name: string;
  description?: string;
  jql: string;
  isShared?: boolean;
  isStarred?: boolean;
}) {
  try {
    const parsed = updateSavedFilterSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.errors[0]?.message || "Invalid filter update data" };
    }

    const { filterId, name, description, jql, isShared, isStarred } = parsed.data;

    const existing = await db.savedFilter.findUnique({
      where: { id: filterId },
    });

    if (!existing) {
      return { error: "Saved filter not found" };
    }

    const { user, membership, organization } = await requireOrgPermission(
      existing.organizationId,
      isShared ? "filter:share" : "filter:create"
    );

    if (
      existing.ownerId !== user.id &&
      membership.role !== "OWNER" &&
      membership.role !== "ADMIN"
    ) {
      return {
        error: "Only the filter owner or a workspace admin can update this filter",
      };
    }

    const parsedJql = parseJqlQuery(jql);
    if (!parsedJql.valid) {
      return { error: `Invalid JQL query: ${parsedJql.error}` };
    }

    const updated = await db.savedFilter.update({
      where: { id: filterId },
      data: {
        name,
        description: description || null,
        jql,
        isShared,
        isStarred,
      },
    });

    revalidatePath(`/${organization.slug}/search`);
    return { success: true, filter: updated };
  } catch (error: any) {
    console.error("[updateSavedFilterAction]", error);
    return { error: error?.message || "Failed to update saved filter" };
  }
}

/**
 * Toggle star status on a Saved Filter.
 */
export async function toggleStarSavedFilterAction(filterId: string) {
  try {
    const existing = await db.savedFilter.findUnique({
      where: { id: filterId },
    });

    if (!existing) {
      return { error: "Saved filter not found" };
    }

    const { organization } = await requireOrgPermission(
      existing.organizationId,
      "filter:view"
    );

    const updated = await db.savedFilter.update({
      where: { id: filterId },
      data: { isStarred: !existing.isStarred },
    });

    revalidatePath(`/${organization.slug}/search`);
    return { success: true, isStarred: updated.isStarred };
  } catch (error: any) {
    console.error("[toggleStarSavedFilterAction]", error);
    return { error: error?.message || "Failed to toggle star on filter" };
  }
}

/**
 * Delete a Saved Filter.
 */
export async function deleteSavedFilterAction(filterId: string) {
  try {
    const existing = await db.savedFilter.findUnique({
      where: { id: filterId },
    });

    if (!existing) {
      return { error: "Saved filter not found" };
    }

    const { user, membership, organization } = await requireOrgPermission(
      existing.organizationId,
      "filter:create"
    );

    if (
      existing.ownerId !== user.id &&
      membership.role !== "OWNER" &&
      membership.role !== "ADMIN"
    ) {
      return {
        error: "Only the filter owner or a workspace admin can delete this filter",
      };
    }

    await db.savedFilter.delete({
      where: { id: filterId },
    });

    revalidatePath(`/${organization.slug}/search`);
    return { success: true };
  } catch (error: any) {
    console.error("[deleteSavedFilterAction]", error);
    return { error: error?.message || "Failed to delete saved filter" };
  }
}

/**
 * Subscribe (or update subscription frequency) to a Saved Filter for email digests.
 */
export async function upsertFilterSubscriptionAction(input: {
  filterId: string;
  frequency: "DAILY" | "WEEKLY" | "INSTANT";
}) {
  try {
    const parsed = upsertFilterSubscriptionSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.errors[0]?.message || "Invalid subscription input" };
    }

    const { filterId, frequency } = parsed.data;

    const filter = await db.savedFilter.findUnique({
      where: { id: filterId },
    });

    if (!filter) {
      return { error: "Saved filter not found" };
    }

    const { user, organization } = await requireOrgPermission(
      filter.organizationId,
      "filter:view"
    );

    if (filter.ownerId !== user.id && !filter.isShared) {
      return { error: "You do not have access to subscribe to this private filter" };
    }

    const existingSub = await db.filterSubscription.findUnique({
      where: {
        filterId_userId: {
          filterId,
          userId: user.id,
        },
      },
    });

    const subscription = existingSub
      ? await db.filterSubscription.update({
          where: { id: existingSub.id },
          data: { frequency, isActive: true },
        })
      : await db.filterSubscription.create({
          data: {
            filterId,
            userId: user.id,
            frequency,
            isActive: true,
          },
        });

    revalidatePath(`/${organization.slug}/search`);
    return { success: true, subscription };
  } catch (error: any) {
    console.error("[upsertFilterSubscriptionAction]", error);
    return { error: error?.message || "Failed to update filter subscription" };
  }
}

/**
 * Unsubscribe the current user from a Saved Filter.
 */
export async function unsubscribeFilterAction(filterId: string) {
  try {
    const filter = await db.savedFilter.findUnique({
      where: { id: filterId },
    });

    if (!filter) {
      return { error: "Saved filter not found" };
    }

    const { user, organization } = await requireOrgPermission(
      filter.organizationId,
      "filter:view"
    );

    const existingSub = await db.filterSubscription.findUnique({
      where: {
        filterId_userId: {
          filterId,
          userId: user.id,
        },
      },
    });

    if (existingSub) {
      await db.filterSubscription.delete({
        where: { id: existingSub.id },
      });
    }

    revalidatePath(`/${organization.slug}/search`);
    return { success: true };
  } catch (error: any) {
    console.error("[unsubscribeFilterAction]", error);
    return { error: error?.message || "Failed to unsubscribe from filter" };
  }
}

/**
 * Evaluate a Saved Filter's JQL right now and send an email digest of matching issues
 * to the current user (via Nodemailer / Dev Console fallback).
 */
export async function sendFilterDigestEmailNowAction(filterId: string) {
  try {
    const filter = await db.savedFilter.findUnique({
      where: { id: filterId },
    });

    if (!filter) {
      return { error: "Saved filter not found" };
    }

    const { user, organization } = await requireOrgPermission(
      filter.organizationId,
      "filter:view"
    );

    const rawIssues = await db.issue.findMany({
      where: { organizationId: filter.organizationId },
      include: {
        project: { select: { id: true, key: true, name: true, status: true } },
        assignee: { select: { id: true, name: true, email: true } },
        reporter: { select: { id: true, name: true, email: true } },
        epic: { select: { id: true, key: true } },
        sprint: { select: { id: true, name: true } },
      },
      orderBy: { updatedAt: "desc" },
    });

    const activeIssues: JqlIssueRecord[] = rawIssues
      .filter((i) => i.project.status === "ACTIVE")
      .map((i) => ({
        id: i.id,
        number: i.number,
        key: i.key,
        summary: i.summary,
        description: i.description || "",
        type: i.type,
        status: i.status,
        priority: i.priority,
        resolution: i.resolution,
        projectId: i.projectId,
        projectKey: i.project.key,
        projectName: i.project.name,
        reporterId: i.reporterId,
        reporterName: i.reporter.name || i.reporter.email,
        reporterEmail: i.reporter.email,
        assigneeId: i.assigneeId || "",
        assigneeName: i.assignee?.name || i.assignee?.email || "",
        assigneeEmail: i.assignee?.email || "",
        epicId: i.epicId || "",
        epicKey: i.epic?.key || "",
        sprintId: i.sprintId || "",
        sprintName: i.sprint?.name || "",
        labels: i.labels,
        components: i.components,
        fixVersion: i.fixVersion || "",
        storyPoints: i.storyPoints,
        dueDate: i.dueDate ? i.dueDate.toISOString() : "",
        createdAt: i.createdAt.toISOString(),
        updatedAt: i.updatedAt.toISOString(),
      }));

    const evaluation = evaluateJqlOnIssues(activeIssues, filter.jql, {
      currentUserId: user.id,
      currentUserName: user.name || user.email,
      currentUserEmail: user.email,
    });
    const matchedIssues = evaluation.results;

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    const filterUrl = `${appUrl}/${organization.slug}/search?filterId=${filter.id}`;

    const rowsHtml =
      matchedIssues.length === 0
        ? `<tr><td colspan="5" style="padding:12px;text-align:center;color:#64748b;">No matching issues found for this filter.</td></tr>`
        : matchedIssues
            .slice(0, 25)
            .map(
              (issue) => `
          <tr>
            <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-family:monospace;font-weight:600;">${issue.key}</td>
            <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;">${issue.summary}</td>
            <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;">${issue.status}</td>
            <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;">${issue.priority}</td>
            <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;">${issue.assigneeName || "Unassigned"}</td>
          </tr>`
            )
            .join("");

    const html = `
      <div style="font-family:sans-serif;max-width:680px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:8px;">
        <h2 style="margin:0 0 8px 0;color:#0f172a;">TaskForge Filter Subscription Digest</h2>
        <p style="margin:0 0 16px 0;color:#475569;font-size:14px;">
          Workspace: <strong>${organization.name}</strong> &bull; Filter: <strong>${filter.name}</strong>
        </p>
        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:10px 14px;margin-bottom:16px;font-family:monospace;font-size:13px;color:#334155;">
          ${filter.jql}
        </div>
        <p style="margin:0 0 12px 0;font-size:14px;color:#334155;">
          Found <strong>${matchedIssues.length}</strong> matching issue${matchedIssues.length === 1 ? "" : "s"}:
        </p>
        <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:20px;">
          <thead>
            <tr style="background:#f1f5f9;text-align:left;">
              <th style="padding:8px 12px;border-bottom:2px solid #cbd5e1;">Key</th>
              <th style="padding:8px 12px;border-bottom:2px solid #cbd5e1;">Summary</th>
              <th style="padding:8px 12px;border-bottom:2px solid #cbd5e1;">Status</th>
              <th style="padding:8px 12px;border-bottom:2px solid #cbd5e1;">Priority</th>
              <th style="padding:8px 12px;border-bottom:2px solid #cbd5e1;">Assignee</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
        <a href="${filterUrl}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:6px;font-size:14px;font-weight:600;">
          Open Filter in TaskForge
        </a>
      </div>
    `;

    const emailResult = await sendEmail({
      to: user.email,
      subject: `[TaskForge Digest] ${filter.name} (${matchedIssues.length} issues)`,
      html,
    });

    const existingSub = await db.filterSubscription.findUnique({
      where: {
        filterId_userId: {
          filterId: filter.id,
          userId: user.id,
        },
      },
    });

    if (existingSub) {
      await db.filterSubscription.update({
        where: { id: existingSub.id },
        data: { lastSentAt: new Date() },
      });
    }

    revalidatePath(`/${organization.slug}/search`);
    return {
      success: true,
      matchCount: matchedIssues.length,
      recipient: user.email,
      simulated: emailResult.simulated,
    };
  } catch (error: any) {
    console.error("[sendFilterDigestEmailNowAction]", error);
    return { error: error?.message || "Failed to send filter digest email" };
  }
}
