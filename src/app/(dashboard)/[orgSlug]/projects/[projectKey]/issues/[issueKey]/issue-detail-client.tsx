"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  ThumbsUp,
  Pencil,
  Trash2,
  Plus,
  Link2,
  Paperclip,
  Clock,
  MessageSquare,
  History,
  GitBranch,
  GitMerge,
  Zap,
  AtSign,
  Download,
  X,
} from "lucide-react";
import {
  Role,
  IssueType,
  IssuePriority,
  IssueLinkType,
  IssueResolution,
  StatusCategory,
} from "@prisma/client";
import { useRealtime } from "@/hooks/use-realtime";
import { toast } from "sonner";
import { formatDurationMinutes, ISSUE_RESOLUTION_OPTIONS } from "@/lib/utils";
import {
  updateIssueAction,
  deleteIssueAction,
  createIssueAction,
  createIssueLinkAction,
  deleteIssueLinkAction,
  createCommentAction,
  updateCommentAction,
  deleteCommentAction,
  toggleIssueWatcherAction,
  toggleIssueVoteAction,
  logWorkAction,
  addAttachmentAction,
  deleteAttachmentAction,
} from "@/actions/issue.actions";
import { AiAssistModal } from "@/components/issues/ai-assist-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  IssueTypeBadge,
  IssuePriorityBadge,
  IssueStatusBadge,
  IssueResolutionBadge,
} from "@/components/issues/issue-badges";
import { RichTextRenderer } from "@/components/issues/rich-text-editor";
import { IssueForm } from "@/components/issues/issue-form";
import type { CustomFieldDefItem } from "@/components/issues/custom-fields-dialog";
import {
  TransitionModal,
  type WorkflowTransitionItem,
} from "@/components/workflows/transition-modal";

interface IssueDetailClientProps {
  orgSlug: string;
  currentUserId: string;
  userRole: Role;
  canUpdate: boolean;
  canComment: boolean;
  project: {
    id: string;
    organizationId: string;
    key: string;
    name: string;
    availableComponents: string[];
    availableVersions: string[];
  };
  workflowStatuses: {
    id: string;
    name: string;
    key: string;
    category: StatusCategory;
    color: string;
    order: number;
  }[];
  workflowTransitions: WorkflowTransitionItem[];
  customFields: CustomFieldDefItem[];
  members: { userId: string; name: string; email: string }[];
  projectIssues: { id: string; key: string; summary: string; type: IssueType }[];
  issue: {
    id: string;
    key: string;
    summary: string;
    description: string;
    type: IssueType;
    status: string;
    priority: IssuePriority;
    resolution: IssueResolution | null;
    resolvedAt: string;
    reporterId: string;
    reporterName: string;
    reporterEmail: string;
    assigneeId: string;
    assigneeName: string;
    epicId: string;
    epic: { id: string; key: string; summary: string; status: string } | null;
    epicIssues: {
      id: string;
      key: string;
      summary: string;
      type: IssueType;
      status: string;
      priority: IssuePriority;
      storyPoints: number | null;
    }[];
    parentId: string;
    parent: {
      id: string;
      key: string;
      summary: string;
      type: IssueType;
    } | null;
    subtasks: {
      id: string;
      key: string;
      summary: string;
      status: string;
      priority: IssuePriority;
      assigneeName: string;
    }[];
    labels: string[];
    components: string[];
    fixVersion: string;
    dueDate: string;
    storyPoints: number | null;
    originalEstimateMinutes: number | null;
    remainingEstimateMinutes: number | null;
    timeSpentMinutes: number;
    customFieldValues: Record<string, unknown>;
    outgoingLinks: {
      id: string;
      linkType: IssueLinkType;
      target: {
        id: string;
        key: string;
        summary: string;
        type: IssueType;
        status: string;
        priority: IssuePriority;
      };
    }[];
    incomingLinks: {
      id: string;
      linkType: IssueLinkType;
      source: {
        id: string;
        key: string;
        summary: string;
        type: IssueType;
        status: string;
        priority: IssuePriority;
      };
    }[];
    comments: {
      id: string;
      authorId: string;
      authorName: string;
      authorEmail: string;
      body: string;
      mentions: string[];
      createdAt: string;
      updatedAt: string;
    }[];
    attachments: {
      id: string;
      fileName: string;
      fileUrl: string;
      fileSize: number;
      mimeType: string;
      uploadedByName: string;
      createdAt: string;
    }[];
    watchers: { userId: string; name: string }[];
    votes: { userId: string; name: string }[];
    workLogs: {
      id: string;
      authorName: string;
      timeSpentMinutes: number;
      startedAt: string;
      description: string;
    }[];
    activities: {
      id: string;
      actorName: string;
      action: string;
      field: string;
      oldValue: string;
      newValue: string;
      createdAt: string;
    }[];
    createdAt: string;
    updatedAt: string;
  };
}

export function IssueDetailClient({
  orgSlug,
  currentUserId,
  userRole,
  canUpdate,
  canComment,
  project,
  workflowStatuses,
  workflowTransitions,
  customFields,
  members,
  projectIssues,
  issue,
}: IssueDetailClientProps) {
  const router = useRouter();

  // Phase 7: Real-time live comments & issue detail updates
  useRealtime({
    orgId: project.organizationId,
    userId: currentUserId,
    onCommentAdded: () => router.refresh(),
    onIssueUpdated: (data) => {
      if (data?.issueId === issue.id) {
        router.refresh();
      }
    },
    onIssueTransitioned: (data) => {
      if (data?.issueId === issue.id) {
        router.refresh();
      }
    },
  });

  const [fullEditMode, setFullEditMode] = React.useState(false);

  // Selected Workflow Transition for TransitionModal
  const [activeTransition, setActiveTransition] =
    React.useState<WorkflowTransitionItem | null>(null);

  // Sub-task quick creation state
  const [subtaskSummary, setSubtaskSummary] = React.useState("");
  const [creatingSubtask, setCreatingSubtask] = React.useState(false);

  // Linked issue state
  const [linkType, setLinkType] = React.useState<IssueLinkType>(
    IssueLinkType.BLOCKS
  );
  const [targetIssueId, setTargetIssueId] = React.useState("");
  const [linking, setLinking] = React.useState(false);

  // Attachment state
  const [attName, setAttName] = React.useState("");
  const [attUrl, setAttUrl] = React.useState("");
  const [addingAtt, setAddingAtt] = React.useState(false);

  // Time Tracking / Work Log state
  const [workMinutes, setWorkMinutes] = React.useState("");
  const [workRemMinutes, setWorkRemMinutes] = React.useState("");
  const [workDesc, setWorkDesc] = React.useState("");
  const [loggingWork, setLoggingWork] = React.useState(false);

  // Comments & Activity tabs state
  const [bottomTab, setBottomTab] = React.useState<"comments" | "history">(
    "comments"
  );
  const [commentBody, setCommentBody] = React.useState("");
  const [postingComment, setPostingComment] = React.useState(false);
  const [editingCommentId, setEditingCommentId] = React.useState<string | null>(
    null
  );
  const [editingCommentBody, setEditingCommentBody] = React.useState("");

  const statusMap = React.useMemo(() => {
    const map: Record<string, { name: string; color: string }> = {};
    for (const s of workflowStatuses) {
      map[s.key] = { name: s.name, color: s.color };
    }
    return map;
  }, [workflowStatuses]);

  // Valid transitions from the issue's current status
  const availableTransitions = React.useMemo(() => {
    return workflowTransitions.filter(
      (tr) =>
        (tr.fromStatusKey === issue.status || tr.fromStatusKey === "*") &&
        tr.toStatusKey !== issue.status
    );
  }, [workflowTransitions, issue.status]);

  const isWatching = issue.watchers.some((w) => w.userId === currentUserId);
  const hasVoted = issue.votes.some((v) => v.userId === currentUserId);
  const canDeleteIssue =
    userRole === Role.OWNER ||
    userRole === Role.ADMIN ||
    issue.reporterId === currentUserId;

  const epics = projectIssues
    .filter((i) => i.type === IssueType.EPIC)
    .map((e) => ({ id: e.id, key: e.key, summary: e.summary }));

  const parentCandidates = projectIssues.filter(
    (i) => i.type !== IssueType.SUBTASK && i.id !== issue.id
  );

  // Quick priority / assignee / resolution inline handlers
  const handleQuickFieldUpdate = async (
    payload: Record<string, unknown>
  ) => {
    const res = await updateIssueAction({
      issueId: issue.id,
      ...payload,
    });
    if (!res.success) {
      toast.error(res.error || "Update failed.");
      return;
    }
    toast.success("Updated issue");
    router.refresh();
  };

  const handleToggleWatch = async () => {
    const res = await toggleIssueWatcherAction(issue.id);
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    toast.success(res.message);
    router.refresh();
  };

  const handleToggleVote = async () => {
    const res = await toggleIssueVoteAction(issue.id);
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    toast.success(res.message);
    router.refresh();
  };

  const handleDeleteIssue = async () => {
    const res = await deleteIssueAction(issue.id);
    if (!res.success) {
      toast.error(res.error || "Failed to delete issue.");
      return;
    }
    toast.success(res.message);
    router.push(`/${orgSlug}/projects/${project.key}`);
  };

  const handleCreateSubtask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subtaskSummary.trim()) return;
    setCreatingSubtask(true);
    const res = await createIssueAction({
      projectId: project.id,
      summary: subtaskSummary,
      type: IssueType.SUBTASK,
      parentId: issue.id,
      priority: IssuePriority.MEDIUM,
      status: workflowStatuses[0]?.key || "TODO",
    });
    setCreatingSubtask(false);

    if (!res.success) {
      toast.error(res.error || "Failed to create sub-task.");
      return;
    }
    toast.success(res.message);
    setSubtaskSummary("");
    router.refresh();
  };

  const handleCreateLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetIssueId) return;
    setLinking(true);
    const res = await createIssueLinkAction({
      sourceIssueId: issue.id,
      targetIssueId,
      linkType,
    });
    setLinking(false);

    if (!res.success) {
      toast.error(res.error || "Failed to link issue.");
      return;
    }
    toast.success(res.message);
    setTargetIssueId("");
    router.refresh();
  };

  const handleDeleteLink = async (linkId: string) => {
    const res = await deleteIssueLinkAction(linkId);
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    toast.success(res.message);
    router.refresh();
  };

  const handleLocalFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error("For local demo storage, max file size is 2 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || "");
      const res = await addAttachmentAction({
        issueId: issue.id,
        fileName: file.name,
        fileUrl: dataUrl,
        fileSize: file.size,
        mimeType: file.type || "application/octet-stream",
      });
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message);
      router.refresh();
    };
    reader.readAsDataURL(file);
  };

  const handleAddExternalAttachment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!attName.trim() || !attUrl.trim()) return;
    setAddingAtt(true);
    const res = await addAttachmentAction({
      issueId: issue.id,
      fileName: attName,
      fileUrl: attUrl,
      fileSize: 0,
      mimeType: "text/uri-list",
    });
    setAddingAtt(false);

    if (!res.success) {
      toast.error(res.error);
      return;
    }
    toast.success(res.message);
    setAttName("");
    setAttUrl("");
    router.refresh();
  };

  const handleLogWork = async (e: React.FormEvent) => {
    e.preventDefault();
    const mins = Number(workMinutes);
    if (!mins || mins <= 0) return;
    setLoggingWork(true);
    const res = await logWorkAction({
      issueId: issue.id,
      timeSpentMinutes: mins,
      remainingEstimateMinutes:
        workRemMinutes !== "" ? Number(workRemMinutes) : undefined,
      description: workDesc,
    });
    setLoggingWork(false);

    if (!res.success) {
      toast.error(res.error || "Could not log work.");
      return;
    }
    toast.success(res.message);
    setWorkMinutes("");
    setWorkRemMinutes("");
    setWorkDesc("");
    router.refresh();
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentBody.trim()) return;
    setPostingComment(true);
    const res = await createCommentAction({
      issueId: issue.id,
      body: commentBody,
    });
    setPostingComment(false);

    if (!res.success) {
      toast.error(res.error);
      return;
    }
    toast.success(res.message);
    setCommentBody("");
    router.refresh();
  };

  const handleUpdateComment = async (commentId: string) => {
    const res = await updateCommentAction({
      commentId,
      body: editingCommentBody,
    });
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    toast.success(res.message);
    setEditingCommentId(null);
    router.refresh();
  };

  const handleDeleteComment = async (commentId: string) => {
    const res = await deleteCommentAction(commentId);
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    toast.success(res.message);
    router.refresh();
  };

  const totalEstimate =
    issue.originalEstimateMinutes ||
    issue.timeSpentMinutes + (issue.remainingEstimateMinutes || 0);
  const progressPct =
    totalEstimate > 0
      ? Math.min(100, Math.round((issue.timeSpentMinutes / totalEstimate) * 100))
      : 0;

  const currentStatusMeta = statusMap[issue.status];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Top Breadcrumb & Actions Bar */}
      <div className="flex flex-col justify-between gap-4 border-b pb-4 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" size="sm" asChild className="-ml-2">
            <Link href={`/${orgSlug}/projects/${project.key}`}>
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              {project.key}
            </Link>
          </Button>
          {issue.parent && (
            <>
              <span className="text-muted-foreground">/</span>
              <Link
                href={`/${orgSlug}/projects/${project.key}/issues/${issue.parent.key}`}
                className="font-mono text-xs text-primary hover:underline"
              >
                {issue.parent.key}
              </Link>
            </>
          )}
          <span className="text-muted-foreground">/</span>
          <IssueTypeBadge type={issue.type} />
          <Badge variant="outline" className="font-mono text-sm font-bold">
            {issue.key}
          </Badge>
          <IssueStatusBadge
            status={issue.status}
            customLabel={currentStatusMeta?.name}
            customColor={currentStatusMeta?.color}
          />
          {issue.resolution && (
            <IssueResolutionBadge resolution={issue.resolution} />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <AiAssistModal
            issueKey={issue.key}
            summary={issue.summary}
            description={issue.description}
            onApplyAssignee={(userId) => {
              handleQuickFieldUpdate({ assigneeId: userId });
            }}
          />

          <Button
            variant={isWatching ? "default" : "outline"}
            size="sm"
            onClick={handleToggleWatch}
          >
            <Eye className="mr-1.5 h-3.5 w-3.5" />
            {isWatching ? "Watching" : "Watch"} ({issue.watchers.length})
          </Button>

          <Button
            variant={hasVoted ? "default" : "outline"}
            size="sm"
            onClick={handleToggleVote}
          >
            <ThumbsUp className="mr-1.5 h-3.5 w-3.5" />
            {hasVoted ? "Voted" : "Vote"} ({issue.votes.length})
          </Button>

          {canUpdate && (
            <Button
              variant={fullEditMode ? "secondary" : "outline"}
              size="sm"
              onClick={() => setFullEditMode((prev) => !prev)}
            >
              <Pencil className="mr-1.5 h-3.5 w-3.5" />
              {fullEditMode ? "Close Full Editor" : "Full Edit"}
            </Button>
          )}

          {canDeleteIssue && (
            <Button
              variant="destructive"
              size="sm"
              onClick={handleDeleteIssue}
            >
              <Trash2 className="mr-1.5 h-3.5 w-3.5" />
              Delete
            </Button>
          )}
        </div>
      </div>

      {/* PHASE 3: WORKFLOW TRANSITIONS BAR */}
      <div className="flex flex-col justify-between gap-3 rounded-xl border bg-muted/30 p-3.5 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <GitMerge className="h-3.5 w-3.5 text-primary" />
            Workflow Transitions:
          </span>
          {availableTransitions.length === 0 ? (
            <span className="text-xs italic text-muted-foreground">
              No outgoing transitions configured from {issue.status}.
            </span>
          ) : (
            availableTransitions.map((tr) => {
              const targetMeta = statusMap[tr.toStatusKey];
              return (
                <Button
                  key={tr.id}
                  size="sm"
                  variant="outline"
                  className="bg-background shadow-sm"
                  onClick={() => setActiveTransition(tr)}
                >
                  <span>{tr.name}</span>
                  <ArrowRight className="mx-1 h-3 w-3 text-muted-foreground" />
                  <span className="font-semibold text-primary">
                    {targetMeta?.name || tr.toStatusKey}
                  </span>
                </Button>
              );
            })
          )}
        </div>

        <Button variant="ghost" size="sm" asChild className="text-xs">
          <Link href={`/${orgSlug}/projects/${project.key}/workflows`}>
            Configure Workflow Rules →
          </Link>
        </Button>
      </div>

      {/* Full-Page Edit Mode */}
      {fullEditMode ? (
        <Card>
          <CardHeader>
            <CardTitle>Edit Issue {issue.key}</CardTitle>
            <CardDescription>
              Modify any core or custom field for {issue.key}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <IssueForm
              projectId={project.id}
              orgSlug={orgSlug}
              projectKey={project.key}
              members={members}
              epics={epics}
              parentCandidates={parentCandidates}
              availableComponents={project.availableComponents}
              availableVersions={project.availableVersions}
              customFields={customFields}
              workflowStatuses={workflowStatuses}
              initialData={{
                id: issue.id,
                summary: issue.summary,
                description: issue.description,
                type: issue.type,
                status: issue.status,
                priority: issue.priority,
                resolution: issue.resolution,
                assigneeId: issue.assigneeId,
                epicId: issue.epicId,
                parentId: issue.parentId,
                labels: issue.labels,
                components: issue.components,
                fixVersion: issue.fixVersion,
                dueDate: issue.dueDate,
                storyPoints: issue.storyPoints,
                originalEstimateMinutes: issue.originalEstimateMinutes,
                remainingEstimateMinutes: issue.remainingEstimateMinutes,
                customFieldValues: issue.customFieldValues,
              }}
              onSuccess={() => setFullEditMode(false)}
              onCancel={() => setFullEditMode(false)}
            />
          </CardContent>
        </Card>
      ) : (
        /* 2-Column Jira Issue Layout */
        <div className="grid gap-6 lg:grid-cols-3">
          {/* LEFT COLUMN (2/3 width) */}
          <div className="space-y-6 lg:col-span-2">
            {/* Summary & Rich-Text Description */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-xl leading-snug">
                  {issue.summary}
                </CardTitle>
                <CardDescription>
                  Reported by <strong>{issue.reporterName}</strong> on{" "}
                  {new Date(issue.createdAt).toLocaleDateString()}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-lg border bg-muted/20 p-4">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Description
                  </p>
                  <RichTextRenderer content={issue.description} />
                </div>
              </CardContent>
            </Card>

            {/* EPIC CHILDREN (if this issue is an EPIC) */}
            {issue.type === IssueType.EPIC && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Zap className="h-4 w-4 text-purple-500" />
                    <span>
                      Issues in this Epic ({issue.epicIssues.length})
                    </span>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {issue.epicIssues.length === 0 ? (
                    <p className="text-xs italic text-muted-foreground">
                      No issues assigned to this Epic yet.
                    </p>
                  ) : (
                    <div className="divide-y rounded-lg border">
                      {issue.epicIssues.map((ch) => (
                        <div
                          key={ch.id}
                          className="flex items-center justify-between px-3.5 py-2.5 text-sm"
                        >
                          <div className="flex items-center gap-2 truncate">
                            <IssueTypeBadge type={ch.type} showLabel={false} />
                            <Link
                              href={`/${orgSlug}/projects/${project.key}/issues/${ch.key}`}
                              className="font-mono text-xs font-bold text-primary hover:underline"
                            >
                              {ch.key}
                            </Link>
                            <span className="truncate">{ch.summary}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <IssueStatusBadge
                              status={ch.status}
                              customLabel={statusMap[ch.status]?.name}
                              customColor={statusMap[ch.status]?.color}
                            />
                            <IssuePriorityBadge priority={ch.priority} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {/* SUB-TASKS SECTION */}
            {issue.type !== IssueType.SUBTASK && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <GitBranch className="h-4 w-4 text-cyan-500" />
                    <span>Sub-tasks ({issue.subtasks.length})</span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  {issue.subtasks.length > 0 && (
                    <div className="divide-y rounded-lg border">
                      {issue.subtasks.map((st) => (
                        <div
                          key={st.id}
                          className="flex items-center justify-between px-3.5 py-2.5 text-sm"
                        >
                          <div className="flex items-center gap-2 truncate">
                            <Link
                              href={`/${orgSlug}/projects/${project.key}/issues/${st.key}`}
                              className="font-mono text-xs font-bold text-primary hover:underline"
                            >
                              {st.key}
                            </Link>
                            <span className="truncate">{st.summary}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-muted-foreground">
                              {st.assigneeName}
                            </span>
                            <IssueStatusBadge
                              status={st.status}
                              customLabel={statusMap[st.status]?.name}
                              customColor={statusMap[st.status]?.color}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {canUpdate && (
                    <form
                      onSubmit={handleCreateSubtask}
                      className="flex gap-2"
                    >
                      <Input
                        placeholder="Add a sub-task under this issue..."
                        value={subtaskSummary}
                        onChange={(e) => setSubtaskSummary(e.target.value)}
                        required
                      />
                      <Button
                        type="submit"
                        size="sm"
                        disabled={creatingSubtask}
                      >
                        <Plus className="mr-1.5 h-4 w-4" />
                        Add Sub-task
                      </Button>
                    </form>
                  )}
                </CardContent>
              </Card>
            )}

            {/* LINKED ISSUES SECTION */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Link2 className="h-4 w-4 text-primary" />
                  <span>
                    Linked Issues (
                    {issue.outgoingLinks.length + issue.incomingLinks.length})
                  </span>
                </CardTitle>
                <CardDescription>
                  Relationships: blocks, is blocked by, relates to, duplicates
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {issue.outgoingLinks.length + issue.incomingLinks.length > 0 && (
                  <div className="divide-y rounded-lg border">
                    {issue.outgoingLinks.map((l) => (
                      <div
                        key={l.id}
                        className="flex items-center justify-between px-3.5 py-2.5 text-sm"
                      >
                        <div className="flex items-center gap-2 truncate">
                          <Badge variant="secondary" className="text-[10px]">
                            {l.linkType.replace(/_/g, " ")}
                          </Badge>
                          <Link
                            href={`/${orgSlug}/projects/${project.key}/issues/${l.target.key}`}
                            className="font-mono text-xs font-bold text-primary hover:underline"
                          >
                            {l.target.key}
                          </Link>
                          <span className="truncate">{l.target.summary}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <IssueStatusBadge
                            status={l.target.status}
                            customLabel={statusMap[l.target.status]?.name}
                            customColor={statusMap[l.target.status]?.color}
                          />
                          {canUpdate && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-destructive"
                              onClick={() => handleDeleteLink(l.id)}
                            >
                              <X className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                    {issue.incomingLinks.map((l) => (
                      <div
                        key={l.id}
                        className="flex items-center justify-between px-3.5 py-2.5 text-sm"
                      >
                        <div className="flex items-center gap-2 truncate">
                          <Badge variant="outline" className="text-[10px]">
                            Linked from ({l.linkType.replace(/_/g, " ")})
                          </Badge>
                          <Link
                            href={`/${orgSlug}/projects/${project.key}/issues/${l.source.key}`}
                            className="font-mono text-xs font-bold text-primary hover:underline"
                          >
                            {l.source.key}
                          </Link>
                          <span className="truncate">{l.source.summary}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <IssueStatusBadge
                            status={l.source.status}
                            customLabel={statusMap[l.source.status]?.name}
                            customColor={statusMap[l.source.status]?.color}
                          />
                          {canUpdate && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-destructive"
                              onClick={() => handleDeleteLink(l.id)}
                            >
                              <X className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {canUpdate && (
                  <form
                    onSubmit={handleCreateLink}
                    className="grid gap-2 sm:grid-cols-3"
                  >
                    <select
                      aria-label="Link relationship type"
                      value={linkType}
                      onChange={(e) =>
                        setLinkType(e.target.value as IssueLinkType)
                      }
                      className="h-9 rounded-md border border-input bg-background px-3 text-xs font-medium"
                    >
                      <option value={IssueLinkType.BLOCKS}>blocks</option>
                      <option value={IssueLinkType.IS_BLOCKED_BY}>
                        is blocked by
                      </option>
                      <option value={IssueLinkType.RELATES_TO}>
                        relates to
                      </option>
                      <option value={IssueLinkType.DUPLICATES}>
                        duplicates
                      </option>
                    </select>

                    <select
                      aria-label="Target issue to link"
                      value={targetIssueId}
                      onChange={(e) => setTargetIssueId(e.target.value)}
                      className="h-9 rounded-md border border-input bg-background px-3 text-xs font-medium"
                      required
                    >
                      <option value="">Select target issue...</option>
                      {projectIssues
                        .filter((pi) => pi.id !== issue.id)
                        .map((pi) => (
                          <option key={pi.id} value={pi.id}>
                            {pi.key} — {pi.summary}
                          </option>
                        ))}
                    </select>

                    <Button type="submit" size="sm" disabled={linking}>
                      <Link2 className="mr-1.5 h-3.5 w-3.5" />
                      Link Issue
                    </Button>
                  </form>
                )}
              </CardContent>
            </Card>

            {/* ATTACHMENTS SECTION */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Paperclip className="h-4 w-4 text-primary" />
                  <span>Attachments ({issue.attachments.length})</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {issue.attachments.length > 0 && (
                  <div className="divide-y rounded-lg border">
                    {issue.attachments.map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between px-3.5 py-2.5 text-sm"
                      >
                        <div className="truncate">
                          <p className="truncate font-medium">{att.fileName}</p>
                          <p className="text-xs text-muted-foreground">
                            Uploaded by {att.uploadedByName} •{" "}
                            {att.fileSize > 0
                              ? `${Math.round(att.fileSize / 1024)} KB`
                              : "External link"}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Button variant="outline" size="sm" asChild>
                            <a
                              href={att.fileUrl}
                              download={att.fileName}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <Download className="mr-1 h-3.5 w-3.5" />
                              Open
                            </a>
                          </Button>
                          {canUpdate && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-destructive"
                              onClick={async () => {
                                const res = await deleteAttachmentAction(
                                  att.id
                                );
                                if (res.success) {
                                  toast.success(res.message);
                                  router.refresh();
                                } else {
                                  toast.error(res.error);
                                }
                              }}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {canUpdate && (
                  <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <Label
                        htmlFor="file-upload"
                        className="text-xs font-medium"
                      >
                        Upload local file (up to 2 MB):
                      </Label>
                      <Input
                        id="file-upload"
                        type="file"
                        onChange={handleLocalFileUpload}
                        className="max-w-xs text-xs"
                      />
                    </div>
                    <form
                      onSubmit={handleAddExternalAttachment}
                      className="grid gap-2 sm:grid-cols-3"
                    >
                      <Input
                        placeholder="Attachment Name (e.g. Spec.pdf)"
                        value={attName}
                        onChange={(e) => setAttName(e.target.value)}
                        required
                      />
                      <Input
                        placeholder="https://..."
                        type="url"
                        value={attUrl}
                        onChange={(e) => setAttUrl(e.target.value)}
                        required
                      />
                      <Button type="submit" size="sm" disabled={addingAtt}>
                        Attach Link
                      </Button>
                    </form>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* COMMENTS & ACTIVITY LOG TABS */}
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2 border-b pb-3">
                  <Button
                    size="sm"
                    variant={bottomTab === "comments" ? "default" : "ghost"}
                    onClick={() => setBottomTab("comments")}
                  >
                    <MessageSquare className="mr-1.5 h-4 w-4" />
                    Comments ({issue.comments.length})
                  </Button>
                  <Button
                    size="sm"
                    variant={bottomTab === "history" ? "default" : "ghost"}
                    onClick={() => setBottomTab("history")}
                  >
                    <History className="mr-1.5 h-4 w-4" />
                    Activity History ({issue.activities.length})
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {bottomTab === "comments" ? (
                  <>
                    {canComment && (
                      <form onSubmit={handlePostComment} className="space-y-2.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="inline-flex items-center gap-1 font-medium text-muted-foreground">
                            <AtSign className="h-3.5 w-3.5" />
                            Mention teammate:
                          </span>
                          {members.map((m) => (
                            <button
                              key={m.userId}
                              type="button"
                              onClick={() =>
                                setCommentBody(
                                  (prev) => `${prev} @${m.email} `
                                )
                              }
                              className="rounded border bg-muted/50 px-2 py-0.5 text-[11px] hover:bg-primary/10 hover:text-primary"
                            >
                              @{m.name}
                            </button>
                          ))}
                        </div>
                        <Textarea
                          placeholder="Write a comment... Use @email to mention teammates"
                          value={commentBody}
                          onChange={(e) => setCommentBody(e.target.value)}
                          rows={3}
                          required
                        />
                        <div className="flex justify-end">
                          <Button
                            type="submit"
                            size="sm"
                            disabled={postingComment}
                          >
                            {postingComment ? "Posting..." : "Post Comment"}
                          </Button>
                        </div>
                      </form>
                    )}

                    <div className="space-y-3 pt-2">
                      {issue.comments.length === 0 ? (
                        <p className="text-center text-xs text-muted-foreground">
                          No comments yet. Start the conversation above!
                        </p>
                      ) : (
                        issue.comments.map((c) => {
                          const canModifyComment =
                            c.authorId === currentUserId ||
                            userRole === Role.OWNER ||
                            userRole === Role.ADMIN;

                          return (
                            <div
                              key={c.id}
                              className="space-y-2 rounded-lg border p-3.5"
                            >
                              <div className="flex items-center justify-between text-xs">
                                <div>
                                  <strong className="text-foreground">
                                    {c.authorName}
                                  </strong>{" "}
                                  <span className="text-muted-foreground">
                                    • {new Date(c.createdAt).toLocaleString()}
                                  </span>
                                </div>
                                {canModifyComment && (
                                  <div className="flex items-center gap-1">
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="h-6 px-2 text-xs"
                                      onClick={() => {
                                        setEditingCommentId(c.id);
                                        setEditingCommentBody(c.body);
                                      }}
                                    >
                                      Edit
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="h-6 px-2 text-xs text-destructive"
                                      onClick={() => handleDeleteComment(c.id)}
                                    >
                                      Delete
                                    </Button>
                                  </div>
                                )}
                              </div>

                              {editingCommentId === c.id ? (
                                <div className="space-y-2">
                                  <Textarea
                                    value={editingCommentBody}
                                    onChange={(e) =>
                                      setEditingCommentBody(e.target.value)
                                    }
                                    rows={2}
                                  />
                                  <div className="flex justify-end gap-2">
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => setEditingCommentId(null)}
                                    >
                                      Cancel
                                    </Button>
                                    <Button
                                      size="sm"
                                      onClick={() => handleUpdateComment(c.id)}
                                    >
                                      Save
                                    </Button>
                                  </div>
                                </div>
                              ) : (
                                <RichTextRenderer content={c.body} />
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </>
                ) : (
                  /* Activity History Log */
                  <div className="divide-y rounded-lg border">
                    {issue.activities.map((act) => (
                      <div
                        key={act.id}
                        className="flex flex-col justify-between gap-1 px-3.5 py-2.5 text-xs sm:flex-row sm:items-center"
                      >
                        <div>
                          <strong className="text-foreground">
                            {act.actorName}
                          </strong>{" "}
                          <span className="text-muted-foreground">
                            {act.action === "CREATED"
                              ? `created issue ${act.newValue}`
                              : act.action === "TRANSITIONED"
                              ? `executed workflow transition "${act.field}": ${act.oldValue} → ${act.newValue}`
                              : act.action === "UPDATED_FIELD"
                              ? `updated ${act.field}: "${
                                  act.oldValue || "None"
                                }" → "${act.newValue || "None"}"`
                              : `${act.action.replace(/_/g, " ")} (${
                                  act.field
                                }): ${act.newValue || act.oldValue}`}
                          </span>
                        </div>
                        <span className="shrink-0 text-[11px] text-muted-foreground">
                          {new Date(act.createdAt).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* RIGHT SIDEBAR (1/3 width) */}
          <div className="space-y-6">
            {/* Core Fields Sidebar */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Issue Details</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">
                    Current Status
                  </Label>
                  <div>
                    <IssueStatusBadge
                      status={issue.status}
                      customLabel={currentStatusMeta?.name}
                      customColor={currentStatusMeta?.color}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">
                    Resolution
                  </Label>
                  {canUpdate ? (
                    <select
                      aria-label="Issue Resolution"
                      value={issue.resolution || ""}
                      onChange={(e) =>
                        handleQuickFieldUpdate({
                          resolution: e.target.value
                            ? (e.target.value as IssueResolution)
                            : null,
                        })
                      }
                      className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm font-medium"
                    >
                      <option value="">Unresolved</option>
                      {ISSUE_RESOLUTION_OPTIONS.map((resOpt) => (
                        <option key={resOpt.value} value={resOpt.value}>
                          {resOpt.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div>
                      {issue.resolution ? (
                        <IssueResolutionBadge resolution={issue.resolution} />
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          Unresolved
                        </span>
                      )}
                    </div>
                  )}
                  {issue.resolvedAt && (
                    <p className="text-[11px] text-muted-foreground">
                      Resolved on{" "}
                      {new Date(issue.resolvedAt).toLocaleDateString()}
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">
                    Priority
                  </Label>
                  {canUpdate ? (
                    <select
                      aria-label="Issue Priority"
                      value={issue.priority}
                      onChange={(e) =>
                        handleQuickFieldUpdate({
                          priority: e.target.value as IssuePriority,
                        })
                      }
                      className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm font-medium"
                    >
                      <option value={IssuePriority.HIGHEST}>Highest</option>
                      <option value={IssuePriority.HIGH}>High</option>
                      <option value={IssuePriority.MEDIUM}>Medium</option>
                      <option value={IssuePriority.LOW}>Low</option>
                      <option value={IssuePriority.LOWEST}>Lowest</option>
                    </select>
                  ) : (
                    <div>
                      <IssuePriorityBadge priority={issue.priority} />
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">
                    Assignee
                  </Label>
                  {canUpdate ? (
                    <select
                      aria-label="Issue Assignee"
                      value={issue.assigneeId}
                      onChange={(e) =>
                        handleQuickFieldUpdate({
                          assigneeId: e.target.value || null,
                        })
                      }
                      className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                    >
                      <option value="">Unassigned</option>
                      {members.map((m) => (
                        <option key={m.userId} value={m.userId}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <p className="font-medium">{issue.assigneeName}</p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3 border-t pt-3 text-xs">
                  <div>
                    <span className="text-muted-foreground">Reporter</span>
                    <p className="font-medium text-foreground">
                      {issue.reporterName}
                    </p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Story Points</span>
                    <p className="font-medium text-foreground">
                      {issue.storyPoints !== null
                        ? `${issue.storyPoints} pts`
                        : "Unestimated"}
                    </p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Due Date</span>
                    <p className="font-medium text-foreground">
                      {issue.dueDate ? issue.dueDate.slice(0, 10) : "None"}
                    </p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Fix Version</span>
                    <p className="font-medium text-foreground">
                      {issue.fixVersion || "None"}
                    </p>
                  </div>
                </div>

                {issue.epic && (
                  <div className="border-t pt-3 text-xs">
                    <span className="text-muted-foreground">Epic Link</span>
                    <div className="mt-1">
                      <Link
                        href={`/${orgSlug}/projects/${project.key}/issues/${issue.epic.key}`}
                        className="inline-flex items-center gap-1.5 font-mono font-semibold text-primary hover:underline"
                      >
                        <Zap className="h-3.5 w-3.5 text-purple-500" />
                        {issue.epic.key} — {issue.epic.summary}
                      </Link>
                    </div>
                  </div>
                )}

                <div className="space-y-1.5 border-t pt-3 text-xs">
                  <span className="text-muted-foreground">Labels</span>
                  <div className="flex flex-wrap gap-1">
                    {issue.labels.length === 0 ? (
                      <span className="text-muted-foreground">None</span>
                    ) : (
                      issue.labels.map((l) => (
                        <Badge key={l} variant="secondary">
                          #{l}
                        </Badge>
                      ))
                    )}
                  </div>
                </div>

                <div className="space-y-1.5 border-t pt-3 text-xs">
                  <span className="text-muted-foreground">Components</span>
                  <div className="flex flex-wrap gap-1">
                    {issue.components.length === 0 ? (
                      <span className="text-muted-foreground">None</span>
                    ) : (
                      issue.components.map((c) => (
                        <Badge key={c} variant="outline">
                          {c}
                        </Badge>
                      ))
                    )}
                  </div>
                </div>

                {/* Custom Fields Display */}
                {customFields.length > 0 && (
                  <div className="space-y-2 border-t pt-3 text-xs">
                    <p className="font-semibold uppercase tracking-wider text-muted-foreground">
                      Custom Fields
                    </p>
                    {customFields.map((cf) => {
                      const val = issue.customFieldValues[cf.fieldKey];
                      return (
                        <div
                          key={cf.id}
                          className="flex items-center justify-between"
                        >
                          <span className="text-muted-foreground">
                            {cf.name}:
                          </span>
                          <span className="font-medium text-foreground">
                            {val !== undefined && val !== null && val !== ""
                              ? String(val)
                              : "—"}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* TIME TRACKING & WORK LOGS CARD */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Clock className="h-4 w-4 text-primary" />
                  <span>Time Tracking</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div className="space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Logged:</span>
                    <strong className="text-foreground">
                      {formatDurationMinutes(issue.timeSpentMinutes)}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">
                      Original Estimate:
                    </span>
                    <span>
                      {formatDurationMinutes(issue.originalEstimateMinutes)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Remaining:</span>
                    <span>
                      {formatDurationMinutes(issue.remainingEstimateMinutes)}
                    </span>
                  </div>

                  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full bg-primary transition-all"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>

                {canUpdate && (
                  <form
                    onSubmit={handleLogWork}
                    className="space-y-2.5 rounded-lg border bg-muted/20 p-3"
                  >
                    <p className="font-semibold text-foreground">Log Work</p>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label htmlFor="wl-spent" className="text-[11px]">
                          Time Spent (mins) *
                        </Label>
                        <Input
                          id="wl-spent"
                          type="number"
                          min={1}
                          placeholder="e.g. 60"
                          value={workMinutes}
                          onChange={(e) => setWorkMinutes(e.target.value)}
                          required
                          className="h-8 text-xs"
                        />
                      </div>
                      <div>
                        <Label htmlFor="wl-rem" className="text-[11px]">
                          Remaining (mins)
                        </Label>
                        <Input
                          id="wl-rem"
                          type="number"
                          min={0}
                          placeholder="Auto"
                          value={workRemMinutes}
                          onChange={(e) => setWorkRemMinutes(e.target.value)}
                          className="h-8 text-xs"
                        />
                      </div>
                    </div>
                    <Input
                      placeholder="Work description (optional)"
                      value={workDesc}
                      onChange={(e) => setWorkDesc(e.target.value)}
                      className="h-8 text-xs"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      disabled={loggingWork}
                      className="w-full"
                    >
                      {loggingWork ? "Logging..." : "Log Work"}
                    </Button>
                  </form>
                )}

                {issue.workLogs.length > 0 && (
                  <div className="space-y-2 border-t pt-2">
                    <p className="font-semibold text-muted-foreground">
                      Work Logs ({issue.workLogs.length})
                    </p>
                    <div className="max-h-40 space-y-1.5 overflow-y-auto">
                      {issue.workLogs.map((wl) => (
                        <div key={wl.id} className="rounded border p-2">
                          <div className="flex justify-between font-medium">
                            <span>{wl.authorName}</span>
                            <span className="text-primary">
                              {formatDurationMinutes(wl.timeSpentMinutes)}
                            </span>
                          </div>
                          {wl.description && (
                            <p className="text-muted-foreground">
                              {wl.description}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* Workflow Transition Execution Modal */}
      <TransitionModal
        open={Boolean(activeTransition)}
        onOpenChange={(open) => !open && setActiveTransition(null)}
        transition={activeTransition}
        issue={{
          id: issue.id,
          key: issue.key,
          status: issue.status,
          assigneeId: issue.assigneeId,
          resolution: issue.resolution,
          storyPoints: issue.storyPoints,
          dueDate: issue.dueDate,
          fixVersion: issue.fixVersion,
          description: issue.description,
        }}
        members={members}
        availableVersions={project.availableVersions}
      />
    </div>
  );
}
