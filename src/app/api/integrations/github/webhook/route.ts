import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { processGitHubWebhookPayload } from "@/lib/integrations";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const event = req.headers.get("x-github-event") || "push";
    const signature = req.headers.get("x-hub-signature-256");

    // Optional secret check if configured in environment
    const webhookSecret = process.env.GITHUB_WEBHOOK_SECRET;
    if (webhookSecret && signature) {
      const hmac = crypto.createHmac("sha256", webhookSecret);
      const digest = `sha256=${hmac.update(rawBody).digest("hex")}`;
      if (signature !== digest) {
        return NextResponse.json(
          { error: "Invalid GitHub webhook signature." },
          { status: 401 }
        );
      }
    }

    if (event === "ping") {
      return NextResponse.json({ message: "PONG! GitHub integration connected." });
    }

    const payload = JSON.parse(rawBody || "{}");
    const result = await processGitHubWebhookPayload(payload);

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

