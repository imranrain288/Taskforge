import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasRolePermission } from "@/lib/permissions";
import { JqlIssueRecord } from "@/lib/jql";
import { SearchClient } from "./search-client";

interface SearchPageProps {
  params: {
    orgSlug: string;
  };
  searchParams?: {
    jql?: string;
    filterId?: string;
  };
}

export default async function SearchPage({
  params,
  searchParams,
}: SearchPageProps) {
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

  const [projects, members, rawIssues, rawFilters] = await Promise.all([
    db.project.findMany({
      where: { organizationId: org.id, status: "ACTIVE" },
      orderBy: { name: "asc" },
      select: {
        id: true,
        key: true,
        name: true,
      },
    }),
    db.organizationMember.findMany({
      where: { organizationId: org.id },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            image: true,
          },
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
          select: { id: true, name: true, email: true, image: true },
        },
        reporter: {
          select: { id: true, name: true, email: true, image: true },
        },
        epic: {
          select: { id: true, key: true, summary: true },
        },
        sprint: {
          select: { id: true, name: true, status: true },
        },
      },
      orderBy: { updatedAt: "desc" },
    }),
    db.savedFilter.findMany({
      where: {
        organizationId: org.id,
        OR: [{ ownerId: userId }, { isShared: true }],
      },
      include: {
        owner: {
          select: { id: true, name: true, email: true },
        },
        project: {
          select: { id: true, key: true, name: true },
        },
        subscriptions: {
          select: {
            id: true,
            userId: true,
            frequency: true,
            isActive: true,
            lastSentAt: true,
          },
        },
      },
      orderBy: [{ isStarred: "desc" }, { updatedAt: "desc" }],
    }),
  ]);

  const issues: JqlIssueRecord[] = rawIssues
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

  const savedFilters = rawFilters.map((f) => {
    const mySub = f.subscriptions.find((s) => s.userId === userId);
    return {
      id: f.id,
      name: f.name,
      description: f.description,
      jql: f.jql,
      isShared: f.isShared,
      isStarred: f.isStarred,
      ownerId: f.ownerId,
      ownerName: f.owner.name || f.owner.email,
      projectId: f.projectId,
      projectKey: f.project?.key || null,
      updatedAt: f.updatedAt.toISOString(),
      subscriberCount: f.subscriptions.filter((s) => s.isActive).length,
      mySubscription: mySub
        ? {
            id: mySub.id,
            frequency: mySub.frequency,
            isActive: mySub.isActive,
            lastSentAt: mySub.lastSentAt
              ? mySub.lastSentAt.toISOString()
              : null,
          }
        : null,
    };
  });

  const canCreateFilter = hasRolePermission(membership.role, "filter:create");
  const canShareFilter = hasRolePermission(membership.role, "filter:share");
  const isAdmin = membership.role === "OWNER" || membership.role === "ADMIN";

  return (
    <SearchClient
      organization={{
        id: org.id,
        name: org.name,
        slug: org.slug,
      }}
      currentUser={{
        id: userId,
        name: session.user?.name || "User",
        email: session.user?.email || "",
      }}
      projects={projects}
      members={members.map((m) => ({
        id: m.user.id,
        name: m.user.name || m.user.email,
        email: m.user.email,
        image: m.user.image,
        role: m.role,
      }))}
      issues={issues}
      initialSavedFilters={savedFilters}
      initialJql={searchParams?.jql || ""}
      initialFilterId={searchParams?.filterId || ""}
      permissions={{
        canCreateFilter,
        canShareFilter,
        isAdmin,
      }}
    />
  );
}
