import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { IssueType } from "@prisma/client";
import { db } from "@/lib/db";
import { requireOrgPermission } from "@/lib/permissions";
import { ensureProjectWorkflow } from "@/lib/workflow-defaults";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { IssueForm } from "@/components/issues/issue-form";

export default async function NewIssueFullPage({
  params,
  searchParams,
}: {
  params: { orgSlug: string; projectKey: string };
  searchParams?: { type?: string; parentId?: string; epicId?: string };
}) {
  const org = await db.organization.findUnique({
    where: { slug: params.orgSlug },
  });

  if (!org) notFound();

  await requireOrgPermission(org.id, "issue:create");

  const project = await db.project.findUnique({
    where: { key: params.projectKey.toUpperCase() },
    include: {
      customFields: { orderBy: { createdAt: "asc" } },
    },
  });

  if (!project || project.organizationId !== org.id) {
    notFound();
  }

  await ensureProjectWorkflow(project.id);

  const [issues, members, workflowStatuses, sprints] = await Promise.all([
    db.issue.findMany({
      where: { projectId: project.id },
      select: { id: true, key: true, summary: true, type: true },
      orderBy: { number: "desc" },
    }),
    db.organizationMember.findMany({
      where: { organizationId: org.id },
      include: { user: { select: { id: true, name: true, email: true } } },
    }),
    db.workflowStatus.findMany({
      where: { projectId: project.id },
      orderBy: { order: "asc" },
    }),
    db.sprint.findMany({
      where: { projectId: project.id },
      orderBy: { order: "asc" },
    }),
  ]);

  const epics = issues
    .filter((i) => i.type === IssueType.EPIC)
    .map((e) => ({ id: e.id, key: e.key, summary: e.summary }));

  const parentCandidates = issues
    .filter((i) => i.type !== IssueType.SUBTASK)
    .map((i) => ({ id: i.id, key: i.key, summary: i.summary, type: i.type }));

  const defaultType =
    searchParams?.type &&
    Object.values(IssueType).includes(searchParams.type as IssueType)
      ? (searchParams.type as IssueType)
      : IssueType.TASK;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" asChild className="-ml-2">
          <Link href={`/${org.slug}/projects/${project.key}`}>
            <ArrowLeft className="mr-1.5 h-4 w-4" />
            Back to {project.key}
          </Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-xl">
            Create New Issue in {project.name} ({project.key})
          </CardTitle>
          <CardDescription>
            Full-page issue creation with rich-text description, epic/sub-task
            hierarchy, estimates, and custom fields.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <IssueForm
            projectId={project.id}
            orgSlug={org.slug}
            projectKey={project.key}
            members={members.map((m) => ({
              userId: m.user.id,
              name: m.user.name || m.user.email,
              email: m.user.email,
            }))}
            epics={epics}
            parentCandidates={parentCandidates}
            sprints={sprints
              .filter((s) => s.status !== "COMPLETED")
              .map((s) => ({ id: s.id, name: s.name, status: s.status }))}
            availableComponents={project.availableComponents}
            availableVersions={project.availableVersions}
            customFields={project.customFields.map((cf) => ({
              id: cf.id,
              name: cf.name,
              fieldKey: cf.fieldKey,
              fieldType: cf.fieldType,
              options: cf.options,
              required: cf.required,
            }))}
            workflowStatuses={workflowStatuses.map((s) => ({
              key: s.key,
              name: s.name,
            }))}
            initialData={{
              type: defaultType,
              parentId: searchParams?.parentId || "",
              epicId: searchParams?.epicId || "",
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
