import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authenticateApiToken } from "@/lib/api-tokens";
import { evaluateAutomationRules } from "@/lib/automation";
import { dispatchWebhooks } from "@/lib/webhooks";
import { broadcastRealtimeEvent } from "@/lib/realtime";
import { IssuePriority, IssueType } from "@prisma/client";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: { key: string } }
) {
  const auth = await authenticateApiToken(req.headers.get("authorization"));
  if (!auth.success || !auth.organization) {
    return NextResponse.json({ error: auth.error }, { status: 401 });
  }

  if (
    auth.scopes &&
    !auth.scopes.includes("read:issues") &&
    !auth.scopes.includes("admin")
  ) {
    return NextResponse.json(
      { error: "Insufficient scope: requires 'read:issues'" },
      { status: 403 }
    );
  }

  const project = await db.project.findFirst({
    where: {
      key: params.key.toUpperCase(),
      organizationId: auth.organization.id,
    },
    select: { id: true, key: true, name: true },
  });

  if (!project) {
    return NextResponse.json(
      { error: `Project '${params.key}' not found.` },
      { status: 404 }
    );
  }

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status");
  const type = searchParams.get("type");
  const priority = searchParams.get("priority");
  const limit = Math.min(Math.max(parseInt(searchParams.get("limit") || "50", 10), 1), 100);
  const offset = Math.max(parseInt(searchParams.get("offset") || "0", 10), 0);

  const where: any = {
    projectId: project.id,
    ...(status ? { status } : {}),
    ...(type ? { type: type as IssueType } : {}),
    ...(priority ? { priority: priority as IssuePriority } : {}),
  };

  const [issues, total] = await Promise.all([
    db.issue.findMany({
      where,
      orderBy: { number: "desc" },
      take: limit,
      skip: offset,
      select: {
        id: true,
        key: true,
        number: true,
        summary: true,
        description: true,
        type: true,
        status: true,
        priority: true,
        resolution: true,
        storyPoints: true,
        dueDate: true,
        labels: true,
        components: true,
        createdAt: true,
        updatedAt: true,
        assignee: {
          select: { id: true, name: true, email: true },
        },
        reporter: {
          select: { id: true, name: true, email: true },
        },
      },
    }),
    db.issue.count({ where }),
  ]);

  return NextResponse.json({
    data: issues,
    pagination: {
      total,
      limit,
      offset,
      hasMore: offset + issues.length < total,
    },
  });
}

export async function POST(
  req: NextRequest,
  { params }: { params: { key: string } }
) {
  const auth = await authenticateApiToken(req.headers.get("authorization"));
  if (!auth.success || !auth.organization || !auth.user) {
    return NextResponse.json({ error: auth.error }, { status: 401 });
  }

  if (
    auth.scopes &&
    !auth.scopes.includes("write:issues") &&
    !auth.scopes.includes("admin")
  ) {
    return NextResponse.json(
      { error: "Insufficient scope: requires 'write:issues'" },
      { status: 403 }
    );
  }

  const project = await db.project.findFirst({
    where: {
      key: params.key.toUpperCase(),
      organizationId: auth.organization.id,
    },
  });

  if (!project) {
    return NextResponse.json(
      { error: `Project '${params.key}' not found.` },
      { status: 404 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const summary = body.summary;
  if (!summary || typeof summary !== "string") {
    return NextResponse.json(
      { error: "Missing required field: 'summary'." },
      { status: 400 }
    );
  }

  // Increment atomic issue counter
  const updatedProject = await db.project.update({
    where: { id: project.id },
    data: { issueCounter: { increment: 1 } },
  });

  const issueKey = `${updatedProject.key}-${updatedProject.issueCounter}`;

  const issue = await db.issue.create({
    data: {
      organizationId: project.organizationId,
      projectId: project.id,
      number: updatedProject.issueCounter,
      key: issueKey,
      summary: summary.slice(0, 200),
      description: body.description ? String(body.description).slice(0, 10000) : null,
      type: body.type && Object.values(IssueType).includes(body.type) ? body.type : IssueType.TASK,
      priority: body.priority && Object.values(IssuePriority).includes(body.priority) ? body.priority : IssuePriority.MEDIUM,
      status: body.status || "TODO",
      reporterId: auth.user.id,
      assigneeId: body.assigneeId || null,
      labels: Array.isArray(body.labels) ? body.labels : [],
      components: Array.isArray(body.components) ? body.components : [],
      storyPoints: typeof body.storyPoints === "number" ? body.storyPoints : null,
      dueDate: body.dueDate ? new Date(body.dueDate) : null,
    },
    include: {
      assignee: { select: { id: true, name: true, email: true } },
      reporter: { select: { id: true, name: true, email: true } },
    },
  });

  await db.issueActivity.create({
    data: {
      issueId: issue.id,
      actorId: auth.user.id,
      action: "CREATED",
      field: "Issue",
      newValue: `Created via REST API v1 (Token: ${auth.user.email})`,
    },
  });

  // Real-time broadcast
  broadcastRealtimeEvent(`org-${project.organizationId}`, "issue:created", {
    issueId: issue.id,
    key: issue.key,
    projectId: project.id,
    status: issue.status,
  }).catch((e) => console.error(e));

  // Automation rules
  evaluateAutomationRules({
    organizationId: project.organizationId,
    projectId: project.id,
    trigger: "ISSUE_CREATED",
    issueId: issue.id,
    actorId: auth.user.id,
  }).catch((e) => console.error(e));

  // Webhooks
  dispatchWebhooks({
    organizationId: project.organizationId,
    projectId: project.id,
    event: "issue:created",
    payload: {
      issueId: issue.id,
      key: issue.key,
      summary: issue.summary,
      type: issue.type,
      priority: issue.priority,
      status: issue.status,
      source: "REST API v1",
    },
  }).catch((e) => console.error(e));

  return NextResponse.json({ data: issue }, { status: 201 });
}

