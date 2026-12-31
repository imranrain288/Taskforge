import { db } from "@/lib/db";
import { broadcastRealtimeEvent } from "@/lib/realtime";
import { isValidSlackWebhookUrl } from "@/lib/url-security";

export interface SlackNotificationPayload {
  organizationId: string;
  projectId?: string | null;
  issueKey: string;
  summary: string;
  type: string;
  priority: string;
  status: string;
  assigneeName?: string | null;
  actionText: string;
  linkUrl: string;
}

/**
 * Posts an issue event to configured Slack channels via incoming webhooks.
 */
export async function notifySlack({
  organizationId,
  projectId,
  issueKey,
  summary,
  type,
  priority,
  status,
  assigneeName,
  actionText,
  linkUrl,
}: SlackNotificationPayload): Promise<void> {
  try {
    const configs = await db.integrationConfig.findMany({
      where: {
        organizationId,
        provider: "SLACK",
        enabled: true,
        OR: [
          { projectId: null },
          ...(projectId ? [{ projectId }] : []),
        ],
      },
    });

    for (const conf of configs) {
      const cfg = (conf.config as Record<string, any>) || {};
      const webhookUrl = cfg.webhookUrl;
      if (!webhookUrl || typeof webhookUrl !== "string" || !isValidSlackWebhookUrl(webhookUrl)) {
        continue;
      }

      // Filter by settings if configured
      if (actionText.includes("created") && cfg.notifyOnCreate === false) continue;
      if (actionText.includes("transitioned") && cfg.notifyOnTransition === false) continue;
      if (cfg.notifyOnUrgent && priority !== "HIGHEST" && priority !== "HIGH") continue;

      const priorityEmoji: Record<string, string> = {
        HIGHEST: "🔴",
        HIGH: "🟠",
        MEDIUM: "🟡",
        LOW: "🟢",
        LOWEST: "⚪",
      };

      const blocks = [
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `*${actionText}:* <${linkUrl}|*${issueKey} — ${summary}*>`,
          },
        },
        {
          type: "context",
          elements: [
            {
              type: "mrkdwn",
              text: `*Type:* ${type}  |  *Priority:* ${priorityEmoji[priority] || "🟡"} ${priority}  |  *Status:* \`${status}\`  |  *Assignee:* ${assigneeName || "Unassigned"}`,
            },
          ],
        },
      ];

      fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        redirect: "error",
        body: JSON.stringify({
          text: `${actionText}: [${issueKey}] ${summary}`,
          blocks,
        }),
      }).catch((err) => console.error("[Slack fetch error]", err));
    }
  } catch (err) {
    console.error("[notifySlack error]", err);
  }
}

export interface GitHubWebhookOptions {
  allowedOrganizationIds?: string[];
  autoTransitionByOrg?: Map<string, boolean>;
}

/**
 * Parses GitHub push and pull request webhooks, extracts issue keys,
 * logs commit links, and triggers auto-resolution if commit specifies "fixes PROJ-123".
 */
export async function processGitHubWebhookPayload(
  payload: Record<string, any>,
  options: GitHubWebhookOptions = {}
): Promise<{ processedIssues: string[] }> {
  const { allowedOrganizationIds, autoTransitionByOrg } = options;
  const allowedOrgSet = allowedOrganizationIds
    ? new Set(allowedOrganizationIds)
    : null;
  const processedIssues = new Set<string>();

  // Extract commits from GitHub push event
  const commits = (payload.commits as Array<any>) || [];
  const pullRequest = payload.pull_request;
  const repository = payload.repository;
  const repoFullName = repository?.full_name || "GitHub";

  // 1. Process Git Commits
  for (const commit of commits) {
    const message = commit.message || "";
    const commitSha = commit.id || commit.sha || "";
    const commitUrl = commit.url || "";
    const authorName = commit.author?.name || "GitHub User";
    const authorEmail = commit.author?.email || null;
    const branch = payload.ref ? payload.ref.replace("refs/heads/", "") : null;

    // Match issue keys e.g. PROJ-1, ENG-42
    const keyMatches = message.match(/\b([A-Z0-9]+-\d+)\b/g);
    if (!keyMatches) continue;

    for (const issueKey of keyMatches) {
      const issue = await db.issue.findUnique({
        where: { key: issueKey },
        include: { project: true },
      });

      if (!issue) continue;
      if (allowedOrgSet && !allowedOrgSet.has(issue.organizationId)) continue;
      processedIssues.add(issue.key);

      // Save commit link
      await db.gitHubCommitLink.create({
        data: {
          issueId: issue.id,
          commitSha: commitSha.slice(0, 10),
          message: message.slice(0, 500),
          authorName,
          authorEmail,
          url: commitUrl,
          branch,
        },
      });

      // Add issue activity log
      await db.issueActivity.create({
        data: {
          issueId: issue.id,
          actorId: issue.reporterId,
          action: "LINKED_ISSUE",
          field: "GitHub Commit",
          oldValue: null,
          newValue: `${commitSha.slice(0, 7)}: ${message.split("\n")[0]} (${repoFullName})`,
        },
      });

      // Check for closing keywords e.g. "fixes PROJ-12", "closes PROJ-12"
      const autoTransitionEnabled =
        autoTransitionByOrg?.get(issue.organizationId) ?? true;
      const closingPattern = new RegExp(`(?:fixes|closes|resolves|close|fix|resolve)\\s+${issueKey}\\b`, "i");
      if (autoTransitionEnabled && closingPattern.test(message)) {
        // Auto transition to DONE if project allows
        await db.issue.update({
          where: { id: issue.id },
          data: {
            status: "DONE",
            resolution: "DONE",
            resolvedAt: new Date(),
          },
        });

        await db.issueActivity.create({
          data: {
            issueId: issue.id,
            actorId: issue.reporterId,
            action: "TRANSITIONED",
            field: "Status",
            oldValue: issue.status,
            newValue: `DONE (via GitHub commit ${commitSha.slice(0, 7)})`,
          },
        });

        broadcastRealtimeEvent(`org-${issue.organizationId}`, "issue:transitioned", {
          issueId: issue.id,
          key: issue.key,
          targetStatus: "DONE",
        }).catch((e) => console.error(e));
      }
    }
  }

  // 2. Process Pull Request
  if (pullRequest) {
    const title = pullRequest.title || "";
    const body = pullRequest.body || "";
    const prUrl = pullRequest.html_url || "";
    const prNumber = pullRequest.number;
    const authorName = pullRequest.user?.login || "GitHub User";
    const combinedText = `${title}\n${body}`;

    const keyMatches = combinedText.match(/\b([A-Z0-9]+-\d+)\b/g);
    if (keyMatches) {
      for (const issueKey of keyMatches) {
        const issue = await db.issue.findUnique({
          where: { key: issueKey },
        });
        if (!issue) continue;
        if (allowedOrgSet && !allowedOrgSet.has(issue.organizationId)) continue;
        processedIssues.add(issue.key);

        await db.issueActivity.create({
          data: {
            issueId: issue.id,
            actorId: issue.reporterId,
            action: "LINKED_ISSUE",
            field: "GitHub Pull Request",
            oldValue: null,
            newValue: `PR #${prNumber}: ${title} (${prUrl})`,
          },
        });
      }
    }
  }

  return { processedIssues: Array.from(processedIssues) };
}
