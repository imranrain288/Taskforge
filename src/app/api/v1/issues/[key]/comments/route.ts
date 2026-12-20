import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authenticateApiToken } from "@/lib/api-tokens";
import { evaluateAutomationRules } from "@/lib/automation";
import { dispatchWebhooks } from "@/lib/webhooks";
import { broadcastRealtimeEvent } from "@/lib/realtime";

export const dynamic = "force-dynamic";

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

  const issue = await db.issue.findFirst({
    where: {
      key: params.key.toUpperCase(),
      organizationId: auth.organization.id,
    },
    include: { project: true },
  });

  if (!issue) {
    return NextResponse.json(
      { error: `Issue '${params.key}' not found.` },
      { status: 404 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const content = body.content || body.body || body.text;
  if (!content || typeof content !== "string" || !content.trim()) {
    return NextResponse.json(
      { error: "Missing required field: 'content'." },
      { status: 400 }
    );
  }

  const comment = await db.issueComment.create({
    data: {
      issueId: issue.id,
      authorId: auth.user.id,
      body: content.trim(),
    },
    include: {
      author: {
        select: { id: true, name: true, email: true, image: true },
      },
    },
  });

  await db.issueActivity.create({
    data: {
      issueId: issue.id,
      actorId: auth.user.id,
      action: "COMMENTED",
      field: "Comment",
      newValue: `${content.slice(0, 80)} (via REST API v1)`,
    },
  });

  // Real-time broadcast
  broadcastRealtimeEvent(`org-${issue.organizationId}`, "comment:added", {
    issueId: issue.id,
    key: issue.key,
    authorId: auth.user.id,
  }).catch((e) => console.error(e));

  // Automation rules
  evaluateAutomationRules({
    organizationId: issue.organizationId,
    projectId: issue.projectId,
    trigger: "COMMENT_ADDED",
    issueId: issue.id,
    actorId: auth.user.id,
  }).catch((e) => console.error(e));

  // Webhooks
  dispatchWebhooks({
    organizationId: issue.organizationId,
    projectId: issue.projectId,
    event: "comment:added",
    payload: {
      issueId: issue.id,
      key: issue.key,
      commentId: comment.id,
      author: auth.user.name || auth.user.email,
      content: comment.body,
      source: "REST API v1",
    },
  }).catch((e) => console.error(e));

  return NextResponse.json({ data: comment }, { status: 201 });
}

