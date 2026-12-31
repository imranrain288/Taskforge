import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { db } from "@/lib/db";
import { processGitHubWebhookPayload } from "@/lib/integrations";

export const dynamic = "force-dynamic";

function verifyGitHubSignature(
  rawBody: string,
  signature: string,
  secret: string
): boolean {
  if (!signature.startsWith("sha256=")) {
    return false;
  }

  const expected = `sha256=${crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("hex")}`;

  const sigBuf = Buffer.from(signature, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const event = req.headers.get("x-github-event") || "push";
    const signature = req.headers.get("x-hub-signature-256");

    if (!signature) {
      return NextResponse.json(
        { error: "Missing GitHub webhook signature." },
        { status: 401 }
      );
    }

    const envSecret = process.env.GITHUB_WEBHOOK_SECRET;
    const verifiedByEnvSecret =
      !!envSecret && verifyGitHubSignature(rawBody, signature, envSecret);

    const githubConfigs = await db.integrationConfig.findMany({
      where: {
        provider: "GITHUB",
        enabled: true,
      },
      select: {
        organizationId: true,
        config: true,
      },
    });

    const verifiedOrgIds = new Set<string>();
    const autoTransitionByOrg = new Map<string, boolean>();

    for (const conf of githubConfigs) {
      const cfg = (conf.config as Record<string, unknown>) || {};
      const orgSecret =
        typeof cfg.webhookSecret === "string" ? cfg.webhookSecret.trim() : "";
      const autoTransition = cfg.autoTransitionOnFix !== false;

      if (orgSecret && verifyGitHubSignature(rawBody, signature, orgSecret)) {
        verifiedOrgIds.add(conf.organizationId);
        autoTransitionByOrg.set(conf.organizationId, autoTransition);
      } else if (verifiedByEnvSecret) {
        verifiedOrgIds.add(conf.organizationId);
        autoTransitionByOrg.set(conf.organizationId, autoTransition);
      }
    }

    if (!verifiedByEnvSecret && verifiedOrgIds.size === 0) {
      return NextResponse.json(
        { error: "Invalid GitHub webhook signature." },
        { status: 401 }
      );
    }

    if (event === "ping") {
      return NextResponse.json({ message: "PONG! GitHub integration connected." });
    }

    const payload = JSON.parse(rawBody || "{}");
    const result = await processGitHubWebhookPayload(payload, {
      allowedOrganizationIds:
        verifiedOrgIds.size > 0 ? Array.from(verifiedOrgIds) : undefined,
      autoTransitionByOrg,
    });

    return NextResponse.json({
      success: true,
      message: `Processed ${result.processedIssues.length} issues.`,
      issues: result.processedIssues,
    });
  } catch (error) {
    console.error("[GitHub webhook error]", error);
    return NextResponse.json(
      { error: "Failed to process GitHub webhook." },
      { status: 500 }
    );
  }
}

