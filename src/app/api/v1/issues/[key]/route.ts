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

  const issue = await db.issue.findFirst({
    where: {
      key: params.key.toUpperCase(),
      organizationId: auth.organization.id,
    },
    include: {
      project: { select: { id: true, key: true, name: true } },
      assignee: { select: { id: true, name: true, email: true, image: true } },
      reporter: { select: { id: true, name: true, email: true, image: true } },
      subtasks: {
        select: {
          id: true,
          key: true,
          summary: true,
          status: true,
          priority: true,
          assignee: { select: { id: true, name: true } },
        },
      },
      comments: {
        orderBy: { createdAt: "asc" },
        include: {
          author: { select: { id: true, name: true, email: true, image: true } },
        },
      },
      githubCommits: {
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!issue) {
    return NextResponse.json(
      { error: `Issue '${params.key}' not found.` },
      { status: 404 }
    );
  }

  return NextResponse.json({ data: issue });
}

export async function PATCH(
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

  const existing = await db.issue.findFirst({
    where: {
      key: params.key.toUpperCase(),
      organizationId: auth.organization.id,
    },
    include: { project: true },
  });

  if (!existing) {
    return NextResponse.json(
      { error: `Issue '${params.key}' not found.` },
      { status: 404 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const updateData: any = {};
  const diffs: any[] = [];

  if (typeof body.summary === "string" && body.summary.trim()) {
    updateData.summary = body.summary.trim().slice(0, 200);
    diffs.push({ field: "Summary", oldValue: existing.summary, newValue: updateData.summary });
  }

  if (body.description !== undefined) {
    updateData.description = body.description ? String(body.description).slice(0, 10000) : null;
    diffs.push({ field: "Description", oldValue: "Updated", newValue: "Updated" });
  }

  if (body.type && Object.values(IssueType).includes(body.type)) {
    updateData.type = body.type;
    diffs.push({ field: "Type", oldValue: existing.type, newValue: body.type });
  }

  if (body.priority && Object.values(IssuePriority).includes(body.priority)) {
    updateData.priority = body.priority;
    diffs.push({ field: "Priority", oldValue: existing.priority, newValue: body.priority });
  }

  if (typeof body.status === "string" && body.status.trim()) {
    updateData.status = body.status.trim();
    diffs.push({ field: "Status", oldValue: existing.status, newValue: updateData.status });
  }

  if (body.assigneeId !== undefined) {
    updateData.assigneeId = body.assigneeId || null;
    diffs.push({ field: "Assignee", oldValue: existing.assigneeId, newValue: body.assigneeId });
  }

  if (Array.isArray(body.labels)) {
    updateData.labels = body.labels;
    diffs.push({ field: "Labels", oldValue: existing.labels.join(","), newValue: body.labels.join(",") });
  }

  if (body.storyPoints !== undefined) {
    updateData.storyPoints = typeof body.storyPoints === "number" ? body.storyPoints : null;
  }

  if (body.dueDate !== undefined) {
    updateData.dueDate = body.dueDate ? new Date(body.dueDate) : null;
  }

  if (Object.keys(updateData).length === 0) {
    return NextResponse.json({ data: existing });
  }

  const updated = await db.issue.update({
    where: { id: existing.id },
    data: updateData,
    include: {
      assignee: { select: { id: true, name: true, email: true } },
      reporter: { select: { id: true, name: true, email: true } },
    },
  });

  for (const diff of diffs) {
    await db.issueActivity.create({
      data: {
        issueId: existing.id,
        actorId: auth.user.id,
        action: "UPDATED_FIELD",
        field: diff.field,
        oldValue: String(diff.oldValue || "None"),
        newValue: `${String(diff.newValue || "None")} (via REST API v1)`,
      },
    });
  }

  // Real-time broadcast
  broadcastRealtimeEvent(`org-${existing.organizationId}`, "issue:updated", {
    issueId: existing.id,
    key: existing.key,
    projectId: existing.projectId,
    changes: updateData,
  }).catch((e) => console.error(e));

  // Automation rules
  evaluateAutomationRules({
    organizationId: existing.organizationId,
    projectId: existing.projectId,
    trigger: "ISSUE_UPDATED",
    issueId: existing.id,
    actorId: auth.user.id,
  }).catch((e) => console.error(e));

  // Webhooks
  dispatchWebhooks({
    organizationId: existing.organizationId,
    projectId: existing.projectId,
    event: "issue:updated",
    payload: {
      issueId: existing.id,
      key: existing.key,
      summary: updated.summary,
      changes: updateData,
      source: "REST API v1",
    },
  }).catch((e) => console.error(e));

  return NextResponse.json({ data: updated });
}

