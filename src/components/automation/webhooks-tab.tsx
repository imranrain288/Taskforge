"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  Webhook,
  Plus,
  Send,
  Trash2,
  Copy,
  Check,
  Activity,
  X,
  ExternalLink,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  getWebhooksAction,
  createWebhookAction,
  deleteWebhookAction,
  testWebhookDeliveryAction,
  getWebhookDeliveriesAction,
  getIncomingWebhooksAction,
  createIncomingWebhookAction,
  deleteIncomingWebhookAction,
} from "@/actions/webhook.actions";

interface WebhooksTabProps {
  organizationId: string;
  orgSlug: string;
  projects: Array<{ id: string; name: string; key: string }>;
  canManage: boolean;
}

export function WebhooksTab({
  organizationId,
  orgSlug,
  projects,
  canManage,
}: WebhooksTabProps) {
  const [outgoingWebhooks, setOutgoingWebhooks] = React.useState<any[]>([]);
  const [incomingWebhooks, setIncomingWebhooks] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);

  // Modals
  const [createOutgoingOpen, setCreateOutgoingOpen] = React.useState(false);
  const [createIncomingOpen, setCreateIncomingOpen] = React.useState(false);
  const [deliveriesOpen, setDeliveriesOpen] = React.useState(false);
  const [selectedWebhook, setSelectedWebhook] = React.useState<any>(null);
  const [deliveries, setDeliveries] = React.useState<any[]>([]);
  const [loadingDeliveries, setLoadingDeliveries] = React.useState(false);

  // Form states
  const [outName, setOutName] = React.useState("");
  const [outUrl, setOutUrl] = React.useState("");
  const [outEvents, setOutEvents] = React.useState<string[]>([
    "issue:created",
    "issue:updated",
    "issue:transitioned",
  ]);
  const [outProjectId, setOutProjectId] = React.useState("");
  const [submittingOut, setSubmittingOut] = React.useState(false);

  const [inName, setInName] = React.useState("");
  const [inProjectId, setInProjectId] = React.useState(
    projects[0]?.id || ""
  );
  const [inType, setInType] = React.useState("TASK");
  const [inPriority, setInPriority] = React.useState("MEDIUM");
  const [submittingIn, setSubmittingIn] = React.useState(false);

  const [copiedId, setCopiedId] = React.useState<string | null>(null);

  const outgoingDialogRef = React.useRef<HTMLDialogElement>(null);
  const incomingDialogRef = React.useRef<HTMLDialogElement>(null);
  const deliveriesDialogRef = React.useRef<HTMLDialogElement>(null);

  const fetchData = React.useCallback(async () => {
    if (!canManage) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const [outRes, inRes] = await Promise.all([
      getWebhooksAction(orgSlug),
      getIncomingWebhooksAction(orgSlug),
    ]);
    if (outRes.success && outRes.data) {
      setOutgoingWebhooks(outRes.data.webhooks);
    }
    if (inRes.success && inRes.data) {
      setIncomingWebhooks(inRes.data.incomingWebhooks);
    }
    setLoading(false);
  }, [orgSlug, canManage]);

  React.useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Handle dialogs
  React.useEffect(() => {
    const dialog = outgoingDialogRef.current;
    if (!dialog) return;
    if (createOutgoingOpen) {
      if (!dialog.open) dialog.showModal();
    } else {
      if (dialog.open) dialog.close();
    }
  }, [createOutgoingOpen]);

  React.useEffect(() => {
    const dialog = incomingDialogRef.current;
    if (!dialog) return;
    if (createIncomingOpen) {
      if (!dialog.open) dialog.showModal();
    } else {
      if (dialog.open) dialog.close();
    }
  }, [createIncomingOpen]);

  React.useEffect(() => {
    const dialog = deliveriesDialogRef.current;
    if (!dialog) return;
    if (deliveriesOpen) {
      if (!dialog.open) dialog.showModal();
    } else {
      if (dialog.open) dialog.close();
    }
  }, [deliveriesOpen]);

  const handleCreateOutgoing = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingOut(true);
    const res = await createWebhookAction({
      organizationId,
      projectId: outProjectId || undefined,
      name: outName,
      url: outUrl,
      events: outEvents,
      isActive: true,
    });
    setSubmittingOut(false);

    if (!res.success) {
      toast.error(res.error || "Failed to create webhook.");
      return;
    }

    toast.success("Outgoing webhook created!");
    setCreateOutgoingOpen(false);
    setOutName("");
    setOutUrl("");
    fetchData();
  };

  const handleCreateIncoming = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inProjectId) {
      toast.error("Please select a target project.");
      return;
    }

    setSubmittingIn(true);
    const res = await createIncomingWebhookAction({
      organizationId,
      projectId: inProjectId,
      name: inName,
      defaultIssueType: inType,
      defaultPriority: inPriority,
    });
    setSubmittingIn(false);

    if (!res.success) {
      toast.error(res.error || "Failed to create incoming webhook.");
      return;
    }

    toast.success("Incoming webhook created!");
    setCreateIncomingOpen(false);
    setInName("");
    fetchData();
  };

  const handleTestDelivery = async (webhookId: string) => {
    const res = await testWebhookDeliveryAction(webhookId);
    if (!res.success) {
      toast.error(res.error || "Failed to send test webhook.");
      return;
    }
    toast.success(res.message);
    fetchData();
  };

  const handleViewDeliveries = async (webhook: any) => {
    setSelectedWebhook(webhook);
    setDeliveriesOpen(true);
    setLoadingDeliveries(true);
    const res = await getWebhookDeliveriesAction(webhook.id, 20);
    if (res.success && res.data) {
      setDeliveries(res.data.deliveries);
    }
    setLoadingDeliveries(false);
  };

  const handleDeleteWebhook = async (id: string) => {
    if (!confirm("Are you sure you want to delete this webhook?")) return;
    const res = await deleteWebhookAction(id);
    if (!res.success) {
      toast.error(res.error || "Failed to delete webhook.");
      return;
    }
    toast.success("Webhook deleted.");
    setOutgoingWebhooks((prev) => prev.filter((w) => w.id !== id));
  };

  const handleDeleteIncoming = async (id: string) => {
    if (!confirm("Are you sure you want to delete this incoming webhook?")) return;
    const res = await deleteIncomingWebhookAction(id);
    if (!res.success) {
      toast.error(res.error || "Failed to delete incoming webhook.");
      return;
    }
    toast.success("Incoming webhook deleted.");
    setIncomingWebhooks((prev) => prev.filter((w) => w.id !== id));
  };

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    toast.success("Copied to clipboard!");
    setTimeout(() => setCopiedId(null), 2000);
  };

  const appUrl =
    typeof window !== "undefined"
      ? window.location.origin
      : process.env.NEXTAUTH_URL || "http://localhost:3000";

  if (!canManage) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Admin Access Required</CardTitle>
          <CardDescription>
            Only Workspace Owners and Admins can view or manage webhooks and webhook endpoints.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="space-y-8">
      {/* OUTGOING WEBHOOKS SECTION */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">Outgoing Webhooks</h2>
            <p className="text-sm text-muted-foreground">
              Send signed HTTP POST payloads to external URLs on TaskForge events.
            </p>
          </div>
          {canManage && (
            <Button size="sm" onClick={() => setCreateOutgoingOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" />
              Add Outgoing Webhook
            </Button>
          )}
        </div>

        {loading ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Loading webhooks...
          </p>
        ) : outgoingWebhooks.length === 0 ? (
          <Card className="border-dashed py-8 text-center">
            <CardContent className="space-y-2">
              <Webhook className="mx-auto h-8 w-8 text-muted-foreground" />
              <p className="text-sm font-medium">No outgoing webhooks configured</p>
              <p className="text-xs text-muted-foreground">
                Subscribe external tools to issue creation, transitions, and comments.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-3">
            {outgoingWebhooks.map((w) => (
              <Card key={w.id} className="p-4">
                <div className="flex items-start justify-between">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Webhook className="h-4 w-4 text-primary" />
                      <span className="font-medium text-sm">{w.name}</span>
                      <Badge variant={w.isActive ? "default" : "secondary"}>
                        {w.isActive ? "Active" : "Inactive"}
                      </Badge>
                      {w.project && (
                        <Badge variant="outline">{w.project.key}</Badge>
                      )}
                    </div>
                    <p className="font-mono text-xs text-muted-foreground">
                      {w.url}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-xs text-muted-foreground">Events:</span>
                      {w.events.map((ev: string) => (
                        <Badge key={ev} variant="secondary" className="text-[10px]">
                          {ev}
                        </Badge>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleTestDelivery(w.id)}
                    >
                      <Send className="mr-1 h-3.5 w-3.5" /> Test
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleViewDeliveries(w)}
                    >
                      <Activity className="mr-1 h-3.5 w-3.5" />
                      Logs ({w._count.deliveries})
                    </Button>
                    {canManage && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-destructive hover:bg-destructive/10"
                        onClick={() => handleDeleteWebhook(w.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* INCOMING WEBHOOKS SECTION */}
      <div className="space-y-4 border-t pt-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">Incoming Webhooks</h2>
            <p className="text-sm text-muted-foreground">
              Create issues automatically by POSTing JSON from external systems or CI/CD pipelines.
            </p>
          </div>
          {canManage && (
            <Button size="sm" onClick={() => setCreateIncomingOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" />
              Add Incoming Webhook
            </Button>
          )}
        </div>

        {incomingWebhooks.length === 0 ? (
          <Card className="border-dashed py-8 text-center">
            <CardContent className="space-y-2">
              <ExternalLink className="mx-auto h-8 w-8 text-muted-foreground" />
              <p className="text-sm font-medium">No incoming webhooks yet</p>
              <p className="text-xs text-muted-foreground">
                Generate dedicated endpoint URLs to submit bugs from Sentry, GitHub Actions, or alert systems.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-3">
            {incomingWebhooks.map((iw) => {
              const url = `${appUrl}/api/webhooks/incoming/${iw.secret}`;
              return (
                <Card key={iw.id} className="p-4">
                  <div className="flex items-start justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-sm">{iw.name}</span>
                        <Badge variant="outline">{iw.project.name} ({iw.project.key})</Badge>
                        <Badge variant="secondary">{iw.defaultIssueType}</Badge>
                      </div>
                      <div className="flex items-center gap-2 pt-1">
                        <code className="rounded bg-muted px-2 py-0.5 font-mono text-xs">
                          {url}
                        </code>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6"
                          onClick={() => copyToClipboard(url, iw.id)}
                        >
                          {copiedId === iw.id ? (
                            <Check className="h-3.5 w-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </Button>
                      </div>
                    </div>
                    {canManage && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-destructive hover:bg-destructive/10"
                        onClick={() => handleDeleteIncoming(iw.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* CREATE OUTGOING WEBHOOK MODAL */}
      <dialog
        ref={outgoingDialogRef}
        closedby="any"
        aria-labelledby="out-webhook-title"
        className="w-full max-w-lg rounded-lg border bg-background p-0 shadow-xl backdrop:bg-black/50"
      >
        <div className="p-6">
          <div className="flex items-center justify-between border-b pb-3">
            <h3 id="out-webhook-title" className="text-lg font-semibold">
              New Outgoing Webhook
            </h3>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setCreateOutgoingOpen(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          <form onSubmit={handleCreateOutgoing} className="space-y-4 pt-4">
            <div className="space-y-1.5">
              <Label htmlFor="out-name">Webhook Name</Label>
              <Input
                id="out-name"
                placeholder="e.g. CI/CD Notification Webhook"
                value={outName}
                onChange={(e) => setOutName(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="out-url">Payload URL</Label>
              <Input
                id="out-url"
                type="url"
                placeholder="https://api.example.com/webhook"
                value={outUrl}
                onChange={(e) => setOutUrl(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="out-project">Project Scope</Label>
              <select
                id="out-project"
                value={outProjectId}
                onChange={(e) => setOutProjectId(e.target.value)}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
              >
                <option value="">All Projects (Workspace-wide)</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.key})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">Subscribed Events</Label>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {[
                  { id: "issue:created", label: "Issue Created" },
                  { id: "issue:updated", label: "Issue Updated" },
                  { id: "issue:transitioned", label: "Status Transitioned" },
                  { id: "comment:added", label: "Comment Added" },
                  { id: "sprint:started", label: "Sprint Started" },
                ].map((ev) => (
                  <label key={ev.id} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={outEvents.includes(ev.id)}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setOutEvents((prev) => [...prev, ev.id]);
                        } else {
                          setOutEvents((prev) => prev.filter((x) => x !== ev.id));
                        }
                      }}
                      className="rounded border-input text-primary"
                    />
                    <span>{ev.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCreateOutgoingOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={submittingOut}>
                {submittingOut ? "Creating..." : "Create Webhook"}
              </Button>
            </div>
          </form>
        </div>
      </dialog>

      {/* CREATE INCOMING WEBHOOK MODAL */}
      <dialog
        ref={incomingDialogRef}
        closedby="any"
        aria-labelledby="in-webhook-title"
        className="w-full max-w-lg rounded-lg border bg-background p-0 shadow-xl backdrop:bg-black/50"
      >
        <div className="p-6">
          <div className="flex items-center justify-between border-b pb-3">
            <h3 id="in-webhook-title" className="text-lg font-semibold">
              New Incoming Webhook
            </h3>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setCreateIncomingOpen(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          <form onSubmit={handleCreateIncoming} className="space-y-4 pt-4">
            <div className="space-y-1.5">
              <Label htmlFor="in-name">Webhook Name</Label>
              <Input
                id="in-name"
                placeholder="e.g. Sentry Crash Reporter"
                value={inName}
                onChange={(e) => setInName(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="in-project">Target Project</Label>
              <select
                id="in-project"
                value={inProjectId}
                onChange={(e) => setInProjectId(e.target.value)}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
                required
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.key})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="in-type">Default Issue Type</Label>
                <select
                  id="in-type"
                  value={inType}
                  onChange={(e) => setInType(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
                >
                  <option value="TASK">Task</option>
                  <option value="BUG">Bug</option>
                  <option value="STORY">Story</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="in-priority">Default Priority</Label>
                <select
                  id="in-priority"
                  value={inPriority}
                  onChange={(e) => setInPriority(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
                >
                  <option value="HIGHEST">HIGHEST</option>
                  <option value="HIGH">HIGH</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="LOW">LOW</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCreateIncomingOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={submittingIn}>
                {submittingIn ? "Creating..." : "Generate Webhook URL"}
              </Button>
            </div>
          </form>
        </div>
      </dialog>

      {/* DELIVERY LOGS DIALOG */}
      <dialog
        ref={deliveriesDialogRef}
        closedby="any"
        aria-labelledby="deliveries-title"
        className="w-full max-w-lg rounded-lg border bg-background p-0 shadow-xl backdrop:bg-black/50"
      >
        <div className="p-6">
          <div className="flex items-center justify-between border-b pb-3">
            <div>
              <h3 id="deliveries-title" className="text-base font-semibold">
                Delivery Logs: {selectedWebhook?.name}
              </h3>
              <p className="text-xs text-muted-foreground">
                HTTP response codes and execution latency
              </p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setDeliveriesOpen(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          <div className="mt-4 max-h-80 space-y-2 overflow-y-auto">
            {loadingDeliveries ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                Loading deliveries...
              </p>
            ) : deliveries.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No delivery logs recorded yet.
              </p>
            ) : (
              deliveries.map((d) => (
                <div
                  key={d.id}
                  className="flex items-start justify-between rounded border p-2.5 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 font-medium">
                      <Badge variant={d.success ? "default" : "destructive"}>
                        {d.statusCode || "ERR"}
                      </Badge>
                      <span className="font-mono text-xs">{d.event}</span>
                    </div>
                    {d.responseBody && (
                      <p className="font-mono text-[10px] text-muted-foreground line-clamp-2">
                        {d.responseBody}
                      </p>
                    )}
                  </div>
                  <div className="text-right text-muted-foreground">
                    <p>{d.durationMs}ms</p>
                    <p className="text-[10px]">
                      {new Date(d.createdAt).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </dialog>
    </div>
  );
}

