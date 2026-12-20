import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasRolePermission } from "@/lib/permissions";
import { ensureDefaultDashboardForOrg } from "@/actions/dashboard.actions";
import {
  AnalyticsIssue,
  AnalyticsMember,
  AnalyticsSprint,
} from "@/lib/analytics";
import { ReportsDashboardClient } from "./reports-client";

interface ReportsPageProps {
  params: {
    orgSlug: string;
  };
  searchParams?: {
    dashboardId?: string;
    projectId?: string;
  };
}

export default async function ReportsPage({
  params,
  searchParams,
}: ReportsPageProps) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    redirect("/login");
  }

  const org = await db.organization.findUnique({
    where: { slug: params.orgSlug },
  });

  if (!org) {
    notFound();
  }

  const membership = await db.organizationMember.findUnique({
    where: {
      organizationId_userId: {
        organizationId: org.id,
        userId,
      },
    },
  });

  if (!membership) {
    redirect("/dashboard");
  }

  // Ensure the workspace has a default dashboard with all 7 Phase 6 Recharts gadgets
  await ensureDefaultDashboardForOrg(org.id, userId);

  const [rawDashboards, projects, rawSprints, rawMembers, rawIssues] =
    await Promise.all([
      db.dashboard.findMany({
        where: {
          organizationId: org.id,
          OR: [{ isShared: true }, { ownerId: userId }],
        },
        include: {
          owner: {
            select: { id: true, name: true, email: true },
          },
          gadgets: {
            include: {
              project: {
                select: { id: true, key: true, name: true },
              },
              sprint: {
                select: { id: true, name: true },
              },
            },
            orderBy: { position: "asc" },
          },
        },
        orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
      }),
      db.project.findMany({
        where: { organizationId: org.id, status: "ACTIVE" },
        orderBy: { name: "asc" },
        select: {
          id: true,
          key: true,
          name: true,
        },
      }),
      db.sprint.findMany({
        where: { organizationId: org.id },
        include: {
          project: {
            select: { id: true, key: true, name: true, status: true },
          },
        },
        orderBy: [{ status: "asc" }, { order: "asc" }],
      }),
      db.organizationMember.findMany({
        where: { organizationId: org.id },
        include: {
          user: {
            select: { id: true, name: true, email: true },
          },
        },
        orderBy: { joinedAt: "asc" },
      }),
      db.issue.findMany({
        where: { organizationId: org.id },
        include: {
          project: {
            select: { id: true, key: true, name: true, status: true },
          },
          assignee: {
            select: { id: true, name: true, email: true },
          },
          sprint: {
            select: { id: true, name: true },
          },
        },
        orderBy: { createdAt: "asc" },
      }),
    ]);

  const dashboards = rawDashboards.map((d) => ({
    id: d.id,
    name: d.name,
    description: d.description,
    isDefault: d.isDefault,
    isShared: d.isShared,
    ownerId: d.ownerId,
    ownerName: d.owner.name || d.owner.email,
    gadgets: d.gadgets.map((g) => ({
      id: g.id,
      dashboardId: g.dashboardId,
      title: g.title,
      gadgetType: g.gadgetType,
      size: g.size,
      projectId: g.projectId,
      projectKey: g.project?.key || null,
      projectName: g.project?.name || null,
      sprintId: g.sprintId,
      sprintName: g.sprint?.name || null,
      daysRange: g.daysRange,
      position: g.position,
    })),
  }));

  const sprints: AnalyticsSprint[] = rawSprints
    .filter((s) => s.project.status === "ACTIVE")
    .map((s) => ({
      id: s.id,
      name: s.name,
      goal: s.goal,
      status: s.status,
      projectId: s.projectId,
      projectKey: s.project.key,
      projectName: s.project.name,
      startDate: s.startDate ? s.startDate.toISOString() : null,
      endDate: s.endDate ? s.endDate.toISOString() : null,
      completedAt: s.completedAt ? s.completedAt.toISOString() : null,
    }));

  const members: AnalyticsMember[] = rawMembers.map((m) => ({
    id: m.user.id,
    name: m.user.name || m.user.email,
    email: m.user.email,
    role: m.role,
  }));

  const issues: AnalyticsIssue[] = rawIssues
    .filter((i) => i.project.status === "ACTIVE")
    .map((i) => ({
      id: i.id,
      key: i.key,
      summary: i.summary,
      type: i.type,
      status: i.status,
      priority: i.priority,
      storyPoints: i.storyPoints,
      projectId: i.projectId,
      projectKey: i.project.key,
      projectName: i.project.name,
      sprintId: i.sprintId,
      sprintName: i.sprint?.name || null,
      assigneeId: i.assigneeId,
      assigneeName: i.assignee
        ? i.assignee.name || i.assignee.email
        : null,
      createdAt: i.createdAt.toISOString(),
      updatedAt: i.updatedAt.toISOString(),
      resolvedAt: i.resolvedAt ? i.resolvedAt.toISOString() : null,
    }));

  const canManage = hasRolePermission(membership.role, "dashboard:manage");

  return (
    <ReportsDashboardClient
      organization={{
        id: org.id,
        name: org.name,
        slug: org.slug,
      }}
      currentUserId={userId}
      dashboards={dashboards}
      initialDashboardId={
        searchParams?.dashboardId || dashboards[0]?.id || ""
      }
      initialGlobalProjectId={searchParams?.projectId || ""}
      projects={projects}
      sprints={sprints}
      members={members}
      issues={issues}
      canManage={canManage}
    />
  );
}

