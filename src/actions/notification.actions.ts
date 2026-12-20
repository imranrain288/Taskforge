"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAuthUser } from "@/lib/permissions";
import {
  markNotificationReadSchema,
  updateNotificationSettingsSchema,
} from "@/lib/validators";
import { getOrCreateNotificationSetting } from "@/lib/notifications";

export async function getNotificationsAction(limit = 25) {
  try {
    const user = await requireAuthUser();

    const [notifications, unreadCount] = await Promise.all([
      db.notification.findMany({
        where: { userId: user.id },
        include: {
          actor: {
            select: { id: true, name: true, email: true, image: true },
          },
        },
        orderBy: { createdAt: "desc" },
        take: limit,
      }),
      db.notification.count({
        where: { userId: user.id, isRead: false },
      }),
    ]);

    return {
      success: true,
      data: {
        notifications: notifications.map((n) => ({
          id: n.id,
          type: n.type,
          title: n.title,
          message: n.message,
          link: n.link,
          entityType: n.entityType,
          entityId: n.entityId,
          isRead: n.isRead,
          createdAt: n.createdAt.toISOString(),
          actor: n.actor
            ? {
                id: n.actor.id,
                name: n.actor.name || n.actor.email,
                image: n.actor.image,
              }
            : null,
        })),
        unreadCount,
      },
    };
  } catch (error: any) {
    console.error("[getNotificationsAction]", error);
    return { error: error?.message || "Failed to fetch notifications" };
  }
}

export async function markNotificationReadAction(notificationId: string) {
  try {
    const parsed = markNotificationReadSchema.safeParse({ notificationId });
    if (!parsed.success) {
      return { error: "Invalid notification ID" };
    }

    const user = await requireAuthUser();

    const notification = await db.notification.findUnique({
      where: { id: notificationId },
    });

    if (!notification || notification.userId !== user.id) {
      return { error: "Notification not found" };
    }

    await db.notification.update({
      where: { id: notificationId },
      data: { isRead: true, readAt: new Date() },
    });

    return { success: true };
  } catch (error: any) {
    console.error("[markNotificationReadAction]", error);
    return { error: error?.message || "Failed to mark notification read" };
  }
}

export async function markAllNotificationsReadAction(organizationId?: string) {
  try {
    const user = await requireAuthUser();

    const where: any = {
      userId: user.id,
      isRead: false,
    };
    if (organizationId) {
      where.organizationId = organizationId;
    }

    await db.notification.updateMany({
      where,
      data: { isRead: true, readAt: new Date() },
    });

    return { success: true };
  } catch (error: any) {
    console.error("[markAllNotificationsReadAction]", error);
    return { error: error?.message || "Failed to mark all notifications read" };
  }
}

export async function deleteNotificationAction(notificationId: string) {
  try {
    const parsed = markNotificationReadSchema.safeParse({ notificationId });
    if (!parsed.success) {
      return { error: "Invalid notification ID" };
    }

    const user = await requireAuthUser();

    const notification = await db.notification.findUnique({
      where: { id: notificationId },
    });

    if (!notification || notification.userId !== user.id) {
      return { error: "Notification not found" };
    }

    await db.notification.delete({
      where: { id: notificationId },
    });

    return { success: true };
  } catch (error: any) {
    console.error("[deleteNotificationAction]", error);
    return { error: error?.message || "Failed to delete notification" };
  }
}

export async function getNotificationSettingsAction() {
  try {
    const user = await requireAuthUser();
    const setting = await getOrCreateNotificationSetting(user.id);

    return {
      success: true,
      data: {
        emailOnAssigned: setting.emailOnAssigned,
        emailOnMentioned: setting.emailOnMentioned,
        emailOnStatusChange: setting.emailOnStatusChange,
        emailOnComment: setting.emailOnComment,
        inAppOnAssigned: setting.inAppOnAssigned,
        inAppOnMentioned: setting.inAppOnMentioned,
        inAppOnStatusChange: setting.inAppOnStatusChange,
        inAppOnComment: setting.inAppOnComment,
        browserPushEnabled: setting.browserPushEnabled,
      },
    };
  } catch (error: any) {
    console.error("[getNotificationSettingsAction]", error);
    return { error: error?.message || "Failed to fetch notification settings" };
  }
}

export async function updateNotificationSettingsAction(input: {
  emailOnAssigned: boolean;
  emailOnMentioned: boolean;
  emailOnStatusChange: boolean;
  emailOnComment: boolean;
  inAppOnAssigned: boolean;
  inAppOnMentioned: boolean;
  inAppOnStatusChange: boolean;
  inAppOnComment: boolean;
  browserPushEnabled: boolean;
}) {
  try {
    const parsed = updateNotificationSettingsSchema.safeParse(input);
    if (!parsed.success) {
      return {
        error: parsed.error.errors[0]?.message || "Invalid notification preferences",
      };
    }

    const user = await requireAuthUser();

    const updated = await db.notificationSetting.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        ...parsed.data,
      },
      update: {
        ...parsed.data,
      },
    });

    return {
      success: true,
      data: updated,
    };
  } catch (error: any) {
    console.error("[updateNotificationSettingsAction]", error);
    return { error: error?.message || "Failed to update notification settings" };
  }
}

