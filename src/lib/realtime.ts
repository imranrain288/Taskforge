import PusherServer from "pusher";

// Real-time Event Payload Interface
export interface RealtimeEventPayload {
  channel: string;
  event: string;
  data: any;
}

// In-memory EventEmitter / subscriber map for local SSE fallback
type SSEListener = (payload: RealtimeEventPayload) => void;
const sseListeners = new Set<SSEListener>();

let pusherServerInstance: PusherServer | null = null;

function getPusherServer(): PusherServer | null {
  const appId = process.env.PUSHER_APP_ID;
  const key = process.env.PUSHER_KEY || process.env.NEXT_PUBLIC_PUSHER_KEY;
  const secret = process.env.PUSHER_SECRET;
  const cluster = process.env.PUSHER_CLUSTER || process.env.NEXT_PUBLIC_PUSHER_CLUSTER || "mt1";

  if (!appId || !key || !secret) {
    return null;
  }

  if (!pusherServerInstance) {
    pusherServerInstance = new PusherServer({
      appId,
      key,
      secret,
      cluster,
      useTLS: true,
    });
  }

  return pusherServerInstance;
}

/**
 * Broadcast an event across Pusher (if configured) and through the local SSE stream.
 * Channels:
 * - `org-${organizationId}`: Board updates, issue creations, sprint changes
 * - `user-${userId}`: Personal in-app notifications
 * - `issue-${issueId}`: Live comments and detail changes
 */
export async function broadcastRealtimeEvent(
  channel: string,
  event: string,
  data: any
) {
  const payload: RealtimeEventPayload = { channel, event, data };

  // 1. Dispatch to SSE subscribers (zero-config local & fallback streaming)
  for (const listener of Array.from(sseListeners)) {
    try {
      listener(payload);
    } catch (err) {
      console.error("[SSE Listener error]", err);
    }
  }

  // 2. Dispatch to Pusher (if environment variables configured)
  const pusher = getPusherServer();
  if (pusher) {
    try {
      await pusher.trigger(channel, event, data);
    } catch (err) {
      console.error("[Pusher trigger error]", err);
    }
  }
}

/**
 * Register a listener for local Server-Sent Events (SSE) route handler.
 */
export function registerSSEListener(listener: SSEListener): () => void {
  sseListeners.add(listener);
  return () => {
    sseListeners.delete(listener);
  };
}

