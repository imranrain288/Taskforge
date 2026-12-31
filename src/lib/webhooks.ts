import crypto from "crypto";
import { db } from "@/lib/db";
import { assertSafeOutboundUrl } from "@/lib/url-security";

export interface WebhookDispatchParams {
  organizationId: string;
  projectId?: string | null;
  event: string;
  payload: Record<string, unknown>;
}

/**
 * Dispatches an event to all active outgoing webhooks registered for the organization (or project).
 * Calculates HMAC-SHA256 signature for payload verification and logs the delivery.
 */
export async function dispatchWebhooks({
  organizationId,
  projectId,
  event,
  payload,
}: WebhookDispatchParams): Promise<void> {
  try {
    const webhooks = await db.webhook.findMany({
      where: {
        organizationId,
        isActive: true,
        OR: [
          { projectId: null },
          ...(projectId ? [{ projectId }] : []),
        ],
      },
    });

    if (webhooks.length === 0) return;

    const payloadJson = JSON.stringify({
      event,
      timestamp: new Date().toISOString(),
      data: payload,
    });

    await Promise.allSettled(
      webhooks.map(async (webhook) => {
        // Check if webhook is subscribed to this event or all events (*)
        if (
          !webhook.events.includes("*") &&
          !webhook.events.includes(event)
        ) {
          return;
        }

        const hmac = crypto.createHmac("sha256", webhook.secret);
        hmac.update(payloadJson);
        const signature = `sha256=${hmac.digest("hex")}`;

        const startTime = Date.now();
        let statusCode: number | null = null;
        let responseBody: string | null = null;
        let success = false;

        try {
          await assertSafeOutboundUrl(webhook.url);

          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 10000); // 10s timeout

          const res = await fetch(webhook.url, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "User-Agent": "TaskForge-Webhook-Worker/1.0",
              "X-TaskForge-Event": event,
              "X-TaskForge-Signature": signature,
            },
            redirect: "error",
            body: payloadJson,
            signal: controller.signal,
          });

          clearTimeout(timeout);
          statusCode = res.status;
          success = res.ok;
          const text = await res.text();
          responseBody = text.slice(0, 1000); // Record up to 1KB response
        } catch (err) {
          success = false;
          responseBody = err instanceof Error ? err.message : "Network error / timeout";
        } finally {
          const durationMs = Date.now() - startTime;
          await db.webhookDelivery.create({
            data: {
              webhookId: webhook.id,
              event,
              statusCode,
              success,
              requestPayload: payload as any,
              responseBody,
              durationMs,
            },
          }).catch((logErr) => console.error("[Webhook delivery log error]", logErr));
        }
      })
    );
  } catch (error) {
    console.error("[dispatchWebhooks error]", error);
  }
}
