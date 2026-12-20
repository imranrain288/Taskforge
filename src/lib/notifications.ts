import { NotificationType } from "@prisma/client";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { broadcastRealtimeEvent } from "@/lib/realtime";

export interface DispatchNotificationOptions {
  organizationId: string;
  recipientUserId: string;
  actorId?: string | null;
  type: NotificationType;
  title: string;
  message: string;
  link?: string;
  entityType?: "ISSUE" | "COMMENT" | "SPRINT" | "PROJECT";
  entityId?: string;
}

/**
 * Gets or creates default notification preferences for a user.
 */
export async function getOrCreateNotificationSetting(userId: string) {
  let setting = await db.notificationSetting.findUnique({
    where: { userId },
  });

  if (!setting) {
    setting = await db.notificationSetting.create({
      data: {
        userId,
        emailOnAssigned: true,
        emailOnMentioned: true,
        emailOnStatusChange: true,
        emailOnComment: true,
        inAppOnAssigned: true,
        inAppOnMentioned: true,
        inAppOnStatusChange: true,
        inAppOnComment: true,
        browserPushEnabled: false,
      },
    });
  }

  return setting;
}

/**
 * Dispatches an in-app and/or email notification according to the recipient's notification settings.
 * Broadcasts real-time events on the user's channel.
 */
export async function dispatchNotification({
  organizationId,
  recipientUserId,
  actorId,
  type,
  title,
  message,
  link,
  entityType,
  entityId,
}: DispatchNotificationOptions) {
  // Never notify a user of their own actions
  if (actorId && recipientUserId === actorId) {
    return null;
  }

  const [recipient, actor, setting] = await Promise.all([
    db.user.findUnique({
      where: { id: recipientUserId },
      select: { id: true, name: true, email: true },
    }),
    actorId
      ? db.user.findUnique({
          where: { id: actorId },
          select: { id: true, name: true, email: true, image: true },
        })
      : null,
    getOrCreateNotificationSetting(recipientUserId),
  ]);

  if (!recipient) {
    return null;
  }

  // Determine whether in-app notification is enabled for this type
  let shouldInApp = true;
  let shouldEmail = true;

  switch (type) {
    case "ASSIGNED":
      shouldInApp = setting.inAppOnAssigned;
      shouldEmail = setting.emailOnAssigned;
      break;
    case "MENTIONED":
      shouldInApp = setting.inAppOnMentioned;
      shouldEmail = setting.emailOnMentioned;
      break;
    case "STATUS_CHANGED":
      shouldInApp = setting.inAppOnStatusChange;
      shouldEmail = setting.emailOnStatusChange;
      break;
    case "COMMENT_ADDED":
      shouldInApp = setting.inAppOnComment;
      shouldEmail = setting.emailOnComment;
      break;
    default:
      shouldInApp = true;
      shouldEmail = false;
  }

  let createdNotification = null;

  // 1. Create In-App Notification Record & Trigger Real-Time Broadcast
  if (shouldInApp) {
    createdNotification = await db.notification.create({
      data: {
        organizationId,
        userId: recipientUserId,
        actorId: actorId || null,
        type,
        title,
        message,
        link: link || null,
        entityType: entityType || null,
        entityId: entityId || null,
        isRead: false,
      },
      include: {
        actor: {
          select: { id: true, name: true, email: true, image: true },
        },
      },
    });

    // Broadcast to user's real-time channel
    await broadcastRealtimeEvent(`user-${recipientUserId}`, "notification:new", {
      notification: {
        id: createdNotification.id,
        type: createdNotification.type,
        title: createdNotification.title,
        message: createdNotification.message,
        link: createdNotification.link,
        createdAt: createdNotification.createdAt.toISOString(),
        actorName: actor?.name || actor?.email || "System",
      },
      unreadIncrement: 1,
    });
  }

  // 2. Dispatch Email Notification if enabled
  if (shouldEmail && recipient.email) {
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    const actionUrl = link ? (link.startsWith("http") ? link : `${appUrl}${link}`) : appUrl;
    const actorDisplayName = actor?.name || actor?.email || "A team member";

    const emailHtml = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 8px;">
        <div style="display: flex; align-items: center; margin-bottom: 20px;">
          <h2 style="margin: 0; color: #0f172a; font-size: 20px; font-weight: 700;">TaskForge</h2>
          <span style="margin-left: 10px; background: #e0e7ff; color: #3730a3; padding: 2px 8px; border-radius: 4px; font-size: 11px; font-weight: 600;">${type.replace(/_/g, " ")}</span>
        </div>
        <h3 style="margin: 0 0 12px 0; color: #1e293b; font-size: 16px;">${title}</h3>
        <p style="margin: 0 0 16px 0; color: #475569; font-size: 14px; line-height: 1.5;">${message}</p>
        <p style="margin: 0 0 24px 0; font-size: 12px; color: #94a3b8;">Triggered by: <strong>${actorDisplayName}</strong></p>
        <a href="${actionUrl}" style="display: inline-block; background: #2563eb; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 6px; font-size: 14px; font-weight: 600;">
          View in TaskForge
        </a>
      </div>
    `;

    try {
      await sendEmail({
        to: recipient.email,
        subject: `[TaskForge] ${title}`,
        html: emailHtml,
      });
    } catch (err) {
      console.error("[Email notification error]", err);
    }
  }

  return createdNotification;
}

