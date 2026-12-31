"use client";

import * as React from "react";
import {
  Bell,
  Mail,
  Smartphone,
  CheckCircle2,
  AlertCircle,
  X,
  Loader2,
} from "lucide-react";
import {
  getNotificationSettingsAction,
  updateNotificationSettingsAction,
} from "@/actions/notification.actions";
import { Button } from "@/components/ui/button";

interface NotificationSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function NotificationSettingsModal({
  isOpen,
  onClose,
}: NotificationSettingsModalProps) {
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [settings, setSettings] = React.useState({
    emailOnAssigned: true,
    emailOnMentioned: true,
    emailOnStatusChange: true,
    emailOnComment: true,
    inAppOnAssigned: true,
    inAppOnMentioned: true,
    inAppOnStatusChange: true,
    inAppOnComment: true,
    browserPushEnabled: false,
  });

  const [pushPermission, setPushPermission] = React.useState<
    NotificationPermission | "unsupported"
  >("default");

  React.useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      setPushPermission(Notification.permission);
    } else {
      setPushPermission("unsupported");
    }
  }, []);

  React.useEffect(() => {
    if (!isOpen) return;

    let active = true;
    setLoading(true);
    getNotificationSettingsAction().then((res) => {
      if (active && res.success && res.data) {
        setSettings(res.data);
      }
      if (active) setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [isOpen]);

  const handleRequestPushPermission = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setFeedback({
        type: "error",
        message: "Your browser does not support web push notifications.",
      });
      return;
    }

    try {
      const permission = await Notification.requestPermission();
      setPushPermission(permission);
      if (permission === "granted") {
        setSettings((prev) => ({ ...prev, browserPushEnabled: true }));
        new Notification("TaskForge Notifications Enabled", {
          body: "You will now receive desktop notifications for task updates.",
          icon: "/favicon.ico",
        });
        setFeedback({
          type: "success",
          message: "Desktop notifications enabled!",
        });
      } else {
        setSettings((prev) => ({ ...prev, browserPushEnabled: false }));
        setFeedback({
          type: "error",
          message: "Browser notification permission was denied.",
        });
      }
    } catch (err: any) {
      setFeedback({
        type: "error",
        message: err?.message || "Failed to request notification permission.",
      });
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    const res = await updateNotificationSettingsAction(settings);
    setSaving(false);

    if (res.error) {
      setFeedback({ type: "error", message: res.error });
      return;
    }

    setFeedback({
      type: "success",
      message: "Notification preferences saved successfully.",
    });
    setTimeout(() => {
      onClose();
    }, 900);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border bg-card p-6 text-card-foreground shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b pb-3">
          <div className="flex items-center gap-2">
            <Bell className="h-5 w-5 text-primary" />
            <h2 className="text-base font-semibold">Notification Preferences</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {feedback && (
          <div
            className={`mt-4 flex items-center gap-2 rounded-lg border p-3 text-xs ${
              feedback.type === "error"
                ? "border-destructive/40 bg-destructive/10 text-destructive"
                : "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
            }`}
          >
            {feedback.type === "error" ? (
              <AlertCircle className="h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <form onSubmit={handleSave} className="mt-4 space-y-6">
            {/* Email Notifications */}
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <Mail className="h-4 w-4 text-blue-500" />
                <span>Email Notifications</span>
              </div>
              <div className="divide-y rounded-lg border bg-muted/20">
                <label className="flex items-center justify-between p-3 text-xs">
                  <div>
                    <span className="font-medium text-foreground">When assigned to an issue</span>
                    <p className="text-[11px] text-muted-foreground">Receive an email when an issue is assigned to you</p>
                  </div>
                  <input
                    type="checkbox"
                    {...({ switch: "" } as any)}
                    checked={settings.emailOnAssigned}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, emailOnAssigned: e.target.checked }))
                    }
                  />
                </label>

                <label className="flex items-center justify-between p-3 text-xs">
                  <div>
                    <span className="font-medium text-foreground">When mentioned in comments</span>
                    <p className="text-[11px] text-muted-foreground">Receive an email when someone @mentions your name</p>
                  </div>
                  <input
                    type="checkbox"
                    {...({ switch: "" } as any)}
                    checked={settings.emailOnMentioned}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, emailOnMentioned: e.target.checked }))
                    }
                  />
                </label>

                <label className="flex items-center justify-between p-3 text-xs">
                  <div>
                    <span className="font-medium text-foreground">Issue status changes</span>
                    <p className="text-[11px] text-muted-foreground">Receive an email when issues you are assigned to or reported transition</p>
                  </div>
                  <input
                    type="checkbox"
                    {...({ switch: "" } as any)}
                    checked={settings.emailOnStatusChange}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, emailOnStatusChange: e.target.checked }))
                    }
                  />
                </label>

                <label className="flex items-center justify-between p-3 text-xs">
                  <div>
                    <span className="font-medium text-foreground">New comments on participating issues</span>
                    <p className="text-[11px] text-muted-foreground">Receive an email when a comment is added to issues you work on</p>
                  </div>
                  <input
                    type="checkbox"
                    {...({ switch: "" } as any)}
                    checked={settings.emailOnComment}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, emailOnComment: e.target.checked }))
                    }
                  />
                </label>
              </div>
            </div>

            {/* In-App Notifications */}
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <Bell className="h-4 w-4 text-primary" />
                <span>In-App Notification Tray</span>
              </div>
              <div className="divide-y rounded-lg border bg-muted/20">
                <label className="flex items-center justify-between p-3 text-xs">
                  <div>
                    <span className="font-medium text-foreground">Issue assignments</span>
                    <p className="text-[11px] text-muted-foreground">Badge & tray notification when assigned to tasks</p>
                  </div>
                  <input
                    type="checkbox"
                    {...({ switch: "" } as any)}
                    checked={settings.inAppOnAssigned}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, inAppOnAssigned: e.target.checked }))
                    }
                  />
                </label>

                <label className="flex items-center justify-between p-3 text-xs">
                  <div>
                    <span className="font-medium text-foreground">@Mentions</span>
                    <p className="text-[11px] text-muted-foreground">Badge & tray notification when mentioned</p>
                  </div>
                  <input
                    type="checkbox"
                    {...({ switch: "" } as any)}
                    checked={settings.inAppOnMentioned}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, inAppOnMentioned: e.target.checked }))
                    }
                  />
                </label>

                <label className="flex items-center justify-between p-3 text-xs">
                  <div>
                    <span className="font-medium text-foreground">Status updates</span>
                    <p className="text-[11px] text-muted-foreground">Badge & tray notification when workflow states advance</p>
                  </div>
                  <input
                    type="checkbox"
                    {...({ switch: "" } as any)}
                    checked={settings.inAppOnStatusChange}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, inAppOnStatusChange: e.target.checked }))
                    }
                  />
                </label>

                <label className="flex items-center justify-between p-3 text-xs">
                  <div>
                    <span className="font-medium text-foreground">Comments</span>
                    <p className="text-[11px] text-muted-foreground">Badge & tray notification on discussions</p>
                  </div>
                  <input
                    type="checkbox"
                    {...({ switch: "" } as any)}
                    checked={settings.inAppOnComment}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, inAppOnComment: e.target.checked }))
                    }
                  />
                </label>
              </div>
            </div>

            {/* Browser Desktop Push */}
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <Smartphone className="h-4 w-4 text-emerald-500" />
                <span>Browser Push Notifications (Optional)</span>
              </div>
              <div className="rounded-lg border bg-muted/20 p-3 text-xs">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-medium text-foreground">Desktop Push Alerts</span>
                    <p className="text-[11px] text-muted-foreground">
                      Display native OS push banners when task updates occur even in background tabs
                    </p>
                  </div>
                  {pushPermission === "granted" ? (
                    <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                      Permission Granted
                    </span>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleRequestPushPermission}
                      className="h-7 text-xs"
                    >
                      Enable in Browser
                    </Button>
                  )}
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="flex justify-end gap-2 border-t pt-4">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : "Save Preferences"}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

