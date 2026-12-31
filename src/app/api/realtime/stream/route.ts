import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { registerSSEListener, RealtimeEventPayload } from "@/lib/realtime";

export const dynamic = "force-dynamic";

const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return new Response("Unauthorized", { status: 401 });
  }

  const userId = session.user.id;
  const { searchParams } = new URL(req.url);
  const orgId = searchParams.get("orgId");

  const allowedChannels = new Set<string>();
  allowedChannels.add(`user-${userId}`);
  if (orgId) {
    if (!OBJECT_ID_REGEX.test(orgId)) {
      return new Response("Invalid organization ID", { status: 400 });
    }

    const membership = await db.organizationMember.findUnique({
      where: {
        organizationId_userId: {
          organizationId: orgId,
          userId,
        },
      },
      select: { id: true },
    });

    if (!membership) {
      return new Response("Forbidden", { status: 403 });
    }

    allowedChannels.add(`org-${orgId}`);
  }

  const stream = new ReadableStream({
    start(controller) {
      const encoder = new TextEncoder();

      // Send initial connection event
      controller.enqueue(
        encoder.encode(`event: connected\ndata: ${JSON.stringify({ status: "connected", userId })}\n\n`)
      );

      // Heartbeat ping interval to keep connection alive
      const pingInterval = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`event: ping\ndata: {}\n\n`));
        } catch {
          clearInterval(pingInterval);
        }
      }, 25000);

      // Event listener
      const unsubscribe = registerSSEListener((payload: RealtimeEventPayload) => {
        if (allowedChannels.has(payload.channel)) {
          try {
            const chunk = `event: ${payload.event}\ndata: ${JSON.stringify(payload.data)}\n\n`;
            controller.enqueue(encoder.encode(chunk));
          } catch {
            // Stream closed
          }
        }
      });

      req.signal.addEventListener("abort", () => {
        clearInterval(pingInterval);
        unsubscribe();
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}

