import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { evaluateAutomationRules } from "@/lib/automation";
import { dispatchWebhooks } from "@/lib/webhooks";
import { broadcastRealtimeEvent } from "@/lib/realtime";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: { secret: string } }
) {
  try {
    const { secret } = params;

    const webhook = await db.incomingWebhook.findUnique({
      where: { secret },
      include: {
        project: {
          include: { organization: true },
        },
      },
    });

    if (!webhook || !webhook.isActive) {
      return NextResponse.json(
        { error: "Invalid or inactive incoming webhook." },
        { status: 404 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const summary = body.summary || body.title || body.text;
    if (!summary || typeof summary !== "string") {
      return NextResponse.json(
        { error: "Missing required field: 'summary' or 'title'." },
        { status: 400 }
      );
    }

    const description = body.description || body.details || body.message || null;
    const type = body.type || webhook.defaultIssueType;
    const priority = body.priority || webhook.defaultPriority;
    const labels = Array.isArray(body.labels) ? body.labels : [];

    // Increment project issue counter
    const updatedProject = await db.project.update({
      where: { id: webhook.projectId },
      data: { issueCounter: { increment: 1 } },
      select: {
        id: true,
        key: true,
        issueCounter: true,
        organizationId: true,
        leadId: true,
      },
    });

    const issueKey = `${updatedProject.key}-${updatedProject.issueCounter}`;

    // Use project lead or first org member as default reporter
    let reporterId: string | null = updatedProject.leadId;
    if (!reporterId) {
      const firstMember = await db.organizationMember.findFirst({
        where: { organizationId: updatedProject.organizationId },
        select: { userId: true },
      });
      reporterId = firstMember ? firstMember.userId : null;
    }

    if (!reporterId) {
      return NextResponse.json(
        { error: "No user found in organization to assign as reporter." },
        { status: 500 }
      );
    }

    const issue = await db.issue.create({
      data: {
        organizationId: updatedProject.organizationId,
        projectId: updatedProject.id,
        number: updatedProject.issueCounter,
        key: issueKey,
        summary: summary.slice(0, 200),
        description: description ? String(description).slice(0, 5000) : null,
        type,
        priority,
        status: "TODO",
        reporterId,
        labels,
      },
    });

    await db.issueActivity.create({
      data: {
        issueId: issue.id,
        actorId: reporterId,
        action: "CREATED",
        field: "Issue",
        oldValue: null,
        newValue: `Created via Incoming Webhook: ${webhook.name}`,
      },
    });

    // Real-time broadcast
    broadcastRealtimeEvent(`org-${updatedProject.organizationId}`, "issue:created", {
      issueId: issue.id,
      key: issue.key,
      projectId: updatedProject.id,
      status: issue.status,
    }).catch((e) => console.error(e));

    // Automation rules
    evaluateAutomationRules({
      organizationId: updatedProject.organizationId,
      projectId: updatedProject.id,
      trigger: "ISSUE_CREATED",
      issueId: issue.id,
    }).catch((e) => console.error(e));

    // Webhooks
    dispatchWebhooks({
      organizationId: updatedProject.organizationId,
      projectId: updatedProject.id,
      event: "issue:created",
      payload: {
        issueId: issue.id,
        key: issue.key,
        summary: issue.summary,
        type: issue.type,
        priority: issue.priority,
        status: issue.status,
        source: `Incoming Webhook: ${webhook.name}`,
      },
    }).catch((e) => console.error(e));

    const appUrl = process.env.NEXTAUTH_URL || "http://localhost:3000";
    const link = `${appUrl}/${webhook.project.organization.slug}/projects/${updatedProject.key}/issues/${issue.key}`;

    return NextResponse.json(
      {
        success: true,
        message: `Issue ${issue.key} created.`,
        issue: {
          id: issue.id,
          key: issue.key,
          summary: issue.summary,
          status: issue.status,
          link,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[Incoming webhook error]", error);
    return NextResponse.json(
      { error: "Failed to process incoming webhook." },
      { status: 500 }
    );
  }
}
