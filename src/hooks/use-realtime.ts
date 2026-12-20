"use client";

import * as React from "react";
import PusherClient from "pusher-js";
import { toast } from "sonner";

interface RealtimeOptions {
  orgId?: string;
  userId?: string;
  onNotification?: (notification: any) => void;
  onIssueCreated?: (data: any) => void;
  onIssueUpdated?: (data: any) => void;
  onIssueTransitioned?: (data: any) => void;
  onBoardCardMoved?: (data: any) => void;
  onCommentAdded?: (data: any) => void;
}

export function useRealtime({
  orgId,
  userId,
  onNotification,
  onIssueCreated,
  onIssueUpdated,
  onIssueTransitioned,
  onBoardCardMoved,
  onCommentAdded,
}: RealtimeOptions) {
  const pusherKey = process.env.NEXT_PUBLIC_PUSHER_KEY;
  const pusherCluster = process.env.NEXT_PUBLIC_PUSHER_CLUSTER || "mt1";

  // Use Pusher if configured, otherwise zero-config native Server-Sent Events (SSE)
  React.useEffect(() => {
    if (!orgId && !userId) return;

    if (pusherKey) {
      // 1. Pusher Channels Client Engine
      const pusher = new PusherClient(pusherKey, {
        cluster: pusherCluster,
      });

      if (userId) {
        const userChannel = pusher.subscribe(`user-${userId}`);
        userChannel.bind("notification:new", (data: any) => {
          onNotification?.(data);
          // Show toast for real-time notification
          if (data?.notification?.title) {
            toast.info(data.notification.title, {
              description: data.notification.message,
            });
          }
        });
      }

      if (orgId) {
        const orgChannel = pusher.subscribe(`org-${orgId}`);
        orgChannel.bind("issue:created", (data: any) => onIssueCreated?.(data));
        orgChannel.bind("issue:updated", (data: any) => onIssueUpdated?.(data));
        orgChannel.bind("issue:transitioned", (data: any) => onIssueTransitioned?.(data));
        orgChannel.bind("board:card-moved", (data: any) => onBoardCardMoved?.(data));
        orgChannel.bind("comment:added", (data: any) => onCommentAdded?.(data));
      }

      return () => {
        if (userId) pusher.unsubscribe(`user-${userId}`);
        if (orgId) pusher.unsubscribe(`org-${orgId}`);
        pusher.disconnect();
      };
    } else {
      // 2. Native SSE (Server-Sent Events) Engine (Local Dev & Zero-Config fallback)
      const url = `/api/realtime/stream?orgId=${encodeURIComponent(orgId || "")}`;
      const eventSource = new EventSource(url);

      eventSource.addEventListener("notification:new", (e: MessageEvent) => {
        try {
          const data = JSON.parse(e.data);
          onNotification?.(data);
          if (data?.notification?.title) {
            toast.info(data.notification.title, {
              description: data.notification.message,
            });
          }
        } catch (err) {
          console.error("SSE notification parse error", err);
        }
      });

      eventSource.addEventListener("issue:created", (e: MessageEvent) => {
        try {
          onIssueCreated?.(JSON.parse(e.data));
        } catch {}
      });

      eventSource.addEventListener("issue:updated", (e: MessageEvent) => {
        try {
          onIssueUpdated?.(JSON.parse(e.data));
        } catch {}
      });

      eventSource.addEventListener("issue:transitioned", (e: MessageEvent) => {
        try {
          onIssueTransitioned?.(JSON.parse(e.data));
        } catch {}
      });

      eventSource.addEventListener("board:card-moved", (e: MessageEvent) => {
        try {
          onBoardCardMoved?.(JSON.parse(e.data));
        } catch {}
      });

      eventSource.addEventListener("comment:added", (e: MessageEvent) => {
        try {
          onCommentAdded?.(JSON.parse(e.data));
        } catch {}
      });

      return () => {
        eventSource.close();
      };
    }
  }, [
    orgId,
    userId,
    pusherKey,
    pusherCluster,
    onNotification,
    onIssueCreated,
    onIssueUpdated,
    onIssueTransitioned,
    onBoardCardMoved,
    onCommentAdded,
  ]);
}

