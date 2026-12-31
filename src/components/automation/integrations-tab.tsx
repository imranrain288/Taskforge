"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  MessageSquare,
  GitBranch,
  CheckCircle2,
  Send,
  ExternalLink,
  Shield,
  Copy,
  Check,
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
  getIntegrationConfigsAction,
  saveIntegrationConfigAction,
  testSlackWebhookAction,
} from "@/actions/integration.actions";

interface IntegrationsTabProps {
  organizationId: string;
  orgSlug: string;
  canManage: boolean;
}

export function IntegrationsTab({
  organizationId,
  orgSlug,
  canManage,
}: IntegrationsTabProps) {
  const [configs, setConfigs] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);

  // Slack state
  const [slackWebhookUrl, setSlackWebhookUrl] = React.useState("");
  const [slackChannel, setSlackChannel] = React.useState("");
  const [slackNotifyCreate, setSlackNotifyCreate] = React.useState(true);
  const [slackNotifyTransition, setSlackNotifyTransition] = React.useState(true);
  const [slackNotifyUrgent, setSlackNotifyUrgent] = React.useState(false);
  const [savingSlack, setSavingSlack] = React.useState(false);
  const [testingSlack, setTestingSlack] = React.useState(false);

  // GitHub state
  const [githubSecret, setGithubSecret] = React.useState("");
  const [autoTransitionOnFix, setAutoTransitionOnFix] = React.useState(true);
  const [savingGithub, setSavingGithub] = React.useState(false);

  const [copiedGithubUrl, setCopiedGithubUrl] = React.useState(false);

  const fetchConfigs = React.useCallback(async () => {
    if (!canManage) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const res = await getIntegrationConfigsAction(orgSlug);
    if (res.success && res.data) {
      setConfigs(res.data.configs);
      const slack = res.data.configs.find((c: any) => c.provider === "SLACK");
      if (slack?.config) {
        setSlackWebhookUrl(slack.config.webhookUrl || "");
        setSlackChannel(slack.config.channelName || "");
        setSlackNotifyCreate(slack.config.notifyOnCreate ?? true);
        setSlackNotifyTransition(slack.config.notifyOnTransition ?? true);
        setSlackNotifyUrgent(slack.config.notifyOnUrgent ?? false);
      }
      const github = res.data.configs.find((c: any) => c.provider === "GITHUB");
      if (github?.config) {
        setGithubSecret(github.config.webhookSecret || "");
        setAutoTransitionOnFix(github.config.autoTransitionOnFix ?? true);
      }
    }
    setLoading(false);
  }, [orgSlug, canManage]);

  React.useEffect(() => {
    fetchConfigs();
  }, [fetchConfigs]);

  const handleSaveSlack = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSlack(true);
    const res = await saveIntegrationConfigAction({
      organizationId,
      provider: "SLACK",
      enabled: !!slackWebhookUrl,
      config: {
        webhookUrl: slackWebhookUrl,
        channelName: slackChannel,
        notifyOnCreate: slackNotifyCreate,
        notifyOnTransition: slackNotifyTransition,
        notifyOnUrgent: slackNotifyUrgent,
      },
    });
    setSavingSlack(false);

    if (!res.success) {
      toast.error(res.error || "Failed to save Slack settings.");
      return;
    }
    toast.success("Slack integration settings saved!");
  };

  const handleTestSlack = async () => {
    if (!slackWebhookUrl) {
      toast.error("Please enter a Slack Webhook URL first.");
      return;
    }
    setTestingSlack(true);
    const res = await testSlackWebhookAction(organizationId, slackWebhookUrl);
    setTestingSlack(false);

    if (!res.success) {
      toast.error(res.error || "Slack test failed.");
      return;
    }
    toast.success(res.message);
  };

  const handleSaveGithub = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingGithub(true);
    const res = await saveIntegrationConfigAction({
      organizationId,
      provider: "GITHUB",
      enabled: true,
      config: {
        webhookSecret: githubSecret,
        autoTransitionOnFix,
      },
    });
    setSavingGithub(false);

    if (!res.success) {
      toast.error(res.error || "Failed to save GitHub settings.");
      return;
    }
    toast.success("GitHub integration settings saved!");
  };

  const appUrl =
    typeof window !== "undefined"
      ? window.location.origin
      : process.env.NEXTAUTH_URL || "http://localhost:3000";

  const githubWebhookUrl = `${appUrl}/api/integrations/github/webhook`;

  const copyGithubUrl = () => {
    navigator.clipboard.writeText(githubWebhookUrl);
    setCopiedGithubUrl(true);
    toast.success("GitHub webhook URL copied!");
    setTimeout(() => setCopiedGithubUrl(false), 2000);
  };

  if (!canManage) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Admin Access Required</CardTitle>
          <CardDescription>
            Only Workspace Owners and Admins can view or manage third-party integration credentials.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* SLACK INTEGRATION */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#4A154B]/10 text-[#4A154B] dark:bg-[#4A154B]/20 dark:text-pink-400">
                <MessageSquare className="h-5 w-5" />
              </div>
              <div>
                <CardTitle className="text-base">Slack Integration</CardTitle>
                <CardDescription>
                  Broadcast issue updates and urgent bug alerts directly to a Slack channel
                </CardDescription>
              </div>
            </div>
            {slackWebhookUrl && (
              <Badge variant="default" className="bg-emerald-600">
                Connected
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveSlack} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="slack-url">Slack Incoming Webhook URL</Label>
              <Input
                id="slack-url"
                type="url"
                placeholder="https://hooks.slack.com/services/T.../B.../..."
                value={slackWebhookUrl}
                onChange={(e) => setSlackWebhookUrl(e.target.value)}
                disabled={!canManage}
              />
              <p className="text-xs text-muted-foreground">
                In Slack, create an Incoming Webhook for your target channel and paste the URL here.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="slack-channel">Channel Name (Optional)</Label>
              <Input
                id="slack-channel"
                placeholder="#engineering or #project-alerts"
                value={slackChannel}
                onChange={(e) => setSlackChannel(e.target.value)}
                disabled={!canManage}
              />
            </div>

            <div className="space-y-2 rounded-md border p-3">
              <Label className="text-xs font-semibold">Notification Triggers</Label>
              <div className="space-y-2 text-xs">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={slackNotifyCreate}
                    onChange={(e) => setSlackNotifyCreate(e.target.checked)}
                    disabled={!canManage}
                    className="rounded border-input text-primary"
                  />
                  <span>Post to Slack when an issue is created</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={slackNotifyTransition}
                    onChange={(e) => setSlackNotifyTransition(e.target.checked)}
                    disabled={!canManage}
                    className="rounded border-input text-primary"
                  />
                  <span>Post to Slack when issue status changes</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={slackNotifyUrgent}
                    onChange={(e) => setSlackNotifyUrgent(e.target.checked)}
                    disabled={!canManage}
                    className="rounded border-input text-primary"
                  />
                  <span>Only post for High / Highest priority issues</span>
                </label>
              </div>
            </div>

            {canManage && (
              <div className="flex items-center justify-between pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleTestSlack}
                  disabled={!slackWebhookUrl || testingSlack}
                >
                  <Send className="mr-1.5 h-3.5 w-3.5" />
                  {testingSlack ? "Testing..." : "Send Test Message"}
                </Button>
                <Button type="submit" size="sm" disabled={savingSlack}>
                  {savingSlack ? "Saving..." : "Save Slack Settings"}
                </Button>
              </div>
            )}
          </form>
        </CardContent>
      </Card>

      {/* GITHUB INTEGRATION */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-foreground/10 text-foreground">
                <GitBranch className="h-5 w-5" />
              </div>
              <div>
                <CardTitle className="text-base">GitHub Integration</CardTitle>
                <CardDescription>
                  Link commits, branches, and PRs via issue keys (e.g. PROJ-42) and auto-resolve issues
                </CardDescription>
              </div>
            </div>
            <Badge variant="outline">Webhooks</Badge>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveGithub} className="space-y-4">
            <div className="space-y-1.5">
              <Label>TaskForge Webhook Endpoint for GitHub</Label>
              <div className="flex items-center gap-2">
                <Input value={githubWebhookUrl} readOnly className="font-mono text-xs" />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={copyGithubUrl}
                >
                  {copiedGithubUrl ? (
                    <Check className="h-4 w-4 text-emerald-500" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                In your GitHub repository settings &rarr; <strong>Webhooks</strong> &rarr; Add webhook, set Payload URL to this address and Content type to <code>application/json</code>.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="gh-secret">GitHub Webhook Secret (Optional)</Label>
              <Input
                id="gh-secret"
                type="password"
                placeholder="Optional HMAC secret for X-Hub-Signature verification"
                value={githubSecret}
                onChange={(e) => setGithubSecret(e.target.value)}
                disabled={!canManage}
              />
            </div>

            <div className="rounded-md border p-3 text-xs space-y-2">
              <label className="flex items-center gap-2 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={autoTransitionOnFix}
                  onChange={(e) => setAutoTransitionOnFix(e.target.checked)}
                  disabled={!canManage}
                  className="rounded border-input text-primary"
                />
                <span>Auto-resolve issues on commit fix keywords</span>
              </label>
              <p className="text-muted-foreground pl-5">
                When a commit message includes <code>fixes PROJ-12</code>, <code>closes PROJ-12</code>, or <code>resolves PROJ-12</code>, automatically transition the issue to <strong>Done</strong>.
              </p>
            </div>

            {canManage && (
              <div className="flex justify-end pt-2">
                <Button type="submit" size="sm" disabled={savingGithub}>
                  {savingGithub ? "Saving..." : "Save GitHub Settings"}
                </Button>
              </div>
            )}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
