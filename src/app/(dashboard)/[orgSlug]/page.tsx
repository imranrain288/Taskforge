import Link from "next/link";
import { notFound } from "next/navigation";
import {
  FolderKanban,
  Users,
  Shield,
  ArrowRight,
  Archive,
  CheckCircle2,
} from "lucide-react";
import { db } from "@/lib/db";
import { requireOrgPermission } from "@/lib/permissions";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export default async function WorkspaceOverviewPage({
  params,
}: {
  params: { orgSlug: string };
}) {
  const org = await db.organization.findUnique({
    where: { slug: params.orgSlug },
  });

  if (!org) notFound();

  const { membership } = await requireOrgPermission(org.id, "org:view");

  const [projects, membersCount, pendingInvitesCount] = await Promise.all([
    db.project.findMany({
      where: { organizationId: org.id },
      include: { lead: { select: { name: true, email: true } } },
      orderBy: { createdAt: "desc" },
    }),
    db.organizationMember.count({ where: { organizationId: org.id } }),
    db.invitation.count({
      where: { organizationId: org.id, status: "PENDING" },
    }),
  ]);

  const activeProjects = projects.filter((p) => p.status === "ACTIVE");
  const archivedProjects = projects.filter((p) => p.status === "ARCHIVED");

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{org.name}</h1>
          <p className="text-sm text-muted-foreground">
            {org.description ||
              "Workspace overview, active projects, and role permissions."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href={`/${org.slug}/members`}>
              <Users className="mr-2 h-4 w-4" />
              Manage Team
            </Link>
          </Button>
          <Button size="sm" asChild>
            <Link href={`/${org.slug}/projects`}>
              <FolderKanban className="mr-2 h-4 w-4" />
              All Projects
            </Link>
          </Button>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium uppercase text-muted-foreground">
              Active Projects
            </CardTitle>
            <FolderKanban className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{activeProjects.length}</div>
            <p className="text-xs text-muted-foreground">
              Ready for Phase 2 issue tracking
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium uppercase text-muted-foreground">
              Archived Projects
            </CardTitle>
            <Archive className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{archivedProjects.length}</div>
            <p className="text-xs text-muted-foreground">
              Read-only historical projects
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium uppercase text-muted-foreground">
              Team Members
            </CardTitle>
            <Users className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{membersCount}</div>
            <p className="text-xs text-muted-foreground">
              {pendingInvitesCount} pending invitation(s)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium uppercase text-muted-foreground">
              Your Access Level
            </CardTitle>
            <Shield className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{membership.role}</div>
            <p className="text-xs text-muted-foreground">
              Enforced on all Server Actions
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Active Projects Grid */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-lg">Active Projects</CardTitle>
            <CardDescription>
              Each project has a unique uppercase key (e.g. PROJ) used for issue
              identifiers
            </CardDescription>
          </div>
          <Button variant="ghost" size="sm" asChild>
            <Link href={`/${org.slug}/projects`}>
              Manage Projects
              <ArrowRight className="ml-1.5 h-4 w-4" />
            </Link>
          </Button>
        </CardHeader>
        <CardContent>
          {activeProjects.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-10 text-center">
              <FolderKanban className="mb-2 h-8 w-8 text-muted-foreground" />
              <p className="text-sm font-medium">No active projects yet</p>
              <p className="mb-4 text-xs text-muted-foreground">
                Create your first project to start organizing work.
              </p>
              <Button size="sm" asChild>
                <Link href={`/${org.slug}/projects`}>Create Project</Link>
              </Button>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {activeProjects.map((project) => (
                <Link
                  key={project.id}
                  href={`/${org.slug}/projects/${project.key}`}
                  className="group flex flex-col justify-between rounded-xl border p-4 transition-all hover:border-primary/50 hover:shadow-sm"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Badge variant="secondary" className="font-mono">
                        {project.key}
                      </Badge>
                      <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="h-3 w-3" />
                        Active
                      </span>
                    </div>
                    <h3 className="font-semibold group-hover:text-primary">
                      {project.name}
                    </h3>
                    <p className="line-clamp-2 text-xs text-muted-foreground">
                      {project.description || "No description provided."}
                    </p>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
                    <span>
                      Lead: {project.lead?.name || project.lead?.email || "Unassigned"}
                    </span>
                    <span className="font-medium text-primary">Open →</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

