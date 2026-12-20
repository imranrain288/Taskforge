"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  Search,
  SlidersHorizontal,
  ExternalLink,
  Pencil,
  Trash2,
  MessageSquare,
  GitBranch,
  ThumbsUp,
  Paperclip,
  Clock,
  ArrowLeft,
  ListFilter,
  GitMerge,
  Kanban,
  ListTodo,
  GanttChart,
  Calendar as CalendarIcon,
  LayoutDashboard,
} from "lucide-react";
import {
  Role,
  ProjectStatus,
  IssueType,
  IssuePriority,
  IssueResolution,
  StatusCategory,
} from "@prisma/client";
import { useRealtime } from "@/hooks/use-realtime";
import { toast } from "sonner";
import { formatDurationMinutes } from "@/lib/utils";
import { deleteIssueAction } from "@/actions/issue.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  IssueTypeBadge,
  IssuePriorityBadge,
  IssueStatusBadge,
  IssueResolutionBadge,
} from "@/components/issues/issue-badges";
import { IssueForm } from "@/components/issues/issue-form";
import {
  CustomFieldsDialog,
  type CustomFieldDefItem,
} from "@/components/issues/custom-fields-dialog";
import {
  KanbanBoardView,
  type KanbanStatusColumn,
  type ProjectSprintItem,
} from "@/components/boards/kanban-board-view";
import { BacklogScrumView } from "@/components/boards/backlog-scrum-view";
import { RoadmapGanttView } from "@/components/boards/roadmap-gantt-view";
import { CalendarView } from "@/components/boards/calendar-view";
import {
  ProjectSummaryView,
  type ProjectActivitySummaryItem,
} from "@/components/boards/project-summary-view";
import type { WorkflowTransitionItem } from "@/components/workflows/transition-modal";

export interface ProjectIssueListItem {
  id: string;
  number: number;
  key: string;
  summary: string;
  description: string;
  type: IssueType;
  status: string;
  priority: IssuePriority;
  resolution: IssueResolution | null;
  reporterId: string;
  reporterName: string;
  assigneeId: string;
  assigneeName: string;
  epicId: string;
  epicKey: string;
  epicSummary: string;
  parentId: string;
  parentKey: string;
  sprintId: string;
  sprintName: string;
  boardOrder: number;
  backlogOrder: number;
  labels: string[];
  components: string[];
  fixVersion: string;
  startDate: string;
  dueDate: string;
  storyPoints: number | null;
  originalEstimateMinutes: number | null;
  remainingEstimateMinutes: number | null;
  timeSpentMinutes: number;
  customFieldValues: Record<string, unknown>;
  commentsCount: number;
  subtasksCount: number;
  votesCount: number;
  watchersCount: number;
  attachmentsCount: number;
  createdAt: string;
}

type AgileProjectView =
  | "board"
  | "backlog"
  | "roadmap"
  | "list"
  | "calendar"
  | "summary";

interface ProjectIssuesClientProps {
  orgSlug: string;
  currentUserId: string;
  userRole: Role;
  canCreateIssue: boolean;
  canUpdateIssue: boolean;
  canManageSprints: boolean;
  canManageBoard: boolean;
  canManageCustomFields: boolean;
  project: {
    id: string;
    organizationId: string;
    name: string;
    key: string;
    description: string;
    status: ProjectStatus;
    leadName: string;
    availableComponents: string[];
    availableVersions: string[];
  };
  workflowStatuses: KanbanStatusColumn[];
  workflowTransitions: WorkflowTransitionItem[];
  sprints: ProjectSprintItem[];
  recentActivities: ProjectActivitySummaryItem[];
  customFields: CustomFieldDefItem[];
  members: { userId: string; name: string; email: string }[];
  issues: ProjectIssueListItem[];
}

export function ProjectIssuesClient({
  orgSlug,
  currentUserId,
  userRole,
  canCreateIssue,
  canUpdateIssue,
  canManageSprints,
  canManageBoard,
  canManageCustomFields,
  project,
  workflowStatuses,
  workflowTransitions,
  sprints,
  recentActivities,
  customFields,
  members,
  issues,
}: ProjectIssuesClientProps) {
  const router = useRouter();

  // Phase 7: Real-time board & issue sync across all viewers
  useRealtime({
    orgId: project.organizationId,
    userId: currentUserId,
    onIssueCreated: () => router.refresh(),
    onIssueUpdated: () => router.refresh(),
    onIssueTransitioned: () => router.refresh(),
    onBoardCardMoved: () => router.refresh(),
    onCommentAdded: () => router.refresh(),
  });

  // Active Agile View
  const [activeView, setActiveView] =
    React.useState<AgileProjectView>("board");

  // List view filter states
  const [search, setSearch] = React.useState("");
  const [typeFilter, setTypeFilter] = React.useState<string>("ALL");
  const [statusFilter, setStatusFilter] = React.useState<string>("ALL");
  const [priorityFilter, setPriorityFilter] = React.useState<string>("ALL");
  const [assigneeFilter, setAssigneeFilter] = React.useState<string>("ALL");

  // Modal states
  const [createModalOpen, setCreateModalOpen] = React.useState(false);
  const [createDefaults, setCreateDefaults] = React.useState<{
    status?: string;
    sprintId?: string;
    dueDate?: string;
    type?: IssueType;
  }>({});
  const [editingIssue, setEditingIssue] =
    React.useState<ProjectIssueListItem | null>(null);
  const [customFieldsOpen, setCustomFieldsOpen] = React.useState(false);

  const statusMap = React.useMemo(() => {
    const map: Record<
      string,
      { name: string; color: string; category: StatusCategory }
    > = {};
    for (const s of workflowStatuses) {
      map[s.key] = { name: s.name, color: s.color, category: s.category };
    }
    return map;
  }, [workflowStatuses]);

  const epics = issues
    .filter((i) => i.type === IssueType.EPIC)
    .map((e) => ({ id: e.id, key: e.key, summary: e.summary }));

  const parentCandidates = issues
    .filter((i) => i.type !== IssueType.SUBTASK)
    .map((i) => ({
      id: i.id,
      key: i.key,
      summary: i.summary,
      type: i.type,
    }));

  const filteredListIssues = issues.filter((issue) => {
    const matchesSearch =
      issue.key.toLowerCase().includes(search.toLowerCase()) ||
      issue.summary.toLowerCase().includes(search.toLowerCase()) ||
      issue.labels.some((l) => l.toLowerCase().includes(search.toLowerCase()));
    const matchesType = typeFilter === "ALL" || issue.type === typeFilter;
    const matchesStatus =
      statusFilter === "ALL" || issue.status === statusFilter;
    const matchesPriority =
      priorityFilter === "ALL" || issue.priority === priorityFilter;
    const matchesAssignee =
      assigneeFilter === "ALL" ||
      (assigneeFilter === "UNASSIGNED"
        ? !issue.assigneeId
        : issue.assigneeId === assigneeFilter);

    return (
      matchesSearch &&
      matchesType &&
      matchesStatus &&
      matchesPriority &&
      matchesAssignee
    );
  });

  const handleDeleteIssue = async (issue: ProjectIssueListItem) => {
    const res = await deleteIssueAction(issue.id);
    if (!res.success) {
      toast.error(res.error || "Could not delete issue.");
      return;
    }
    toast.success(res.message);
    router.refresh();
  };

  const openCreateModalWithDefaults = (defaults?: {
    status?: string;
    sprintId?: string;
    dueDate?: string;
    type?: IssueType;
  }) => {
    setCreateDefaults(defaults || {});
    setCreateModalOpen(true);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* Project Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" asChild className="-ml-2">
              <Link href={`/${orgSlug}/projects`}>
                <ArrowLeft className="mr-1.5 h-4 w-4" />
                Projects
              </Link>
            </Button>
            <Badge variant="outline" className="font-mono font-bold">
              {project.key}
            </Badge>
            <Badge
              variant={project.status === "ACTIVE" ? "default" : "secondary"}
            >
              {project.status}
            </Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">{project.name}</h1>
          <p className="text-sm text-muted-foreground">
            {project.description || "Agile Project Workspace"} • Lead:{" "}
            <strong className="text-foreground">{project.leadName}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href={`/${orgSlug}/projects/${project.key}/workflows`}>
              <GitMerge className="mr-1.5 h-4 w-4" />
              Workflows & Rules ({workflowStatuses.length})
            </Link>
          </Button>

          {canManageCustomFields && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCustomFieldsOpen(true)}
            >
              <SlidersHorizontal className="mr-1.5 h-4 w-4" />
              Custom Fields ({customFields.length})
            </Button>
          )}

          {canCreateIssue && project.status === "ACTIVE" && (
            <>
              <Button variant="outline" size="sm" asChild>
                <Link href={`/${orgSlug}/projects/${project.key}/issues/new`}>
                  <ExternalLink className="mr-1.5 h-4 w-4" />
                  Full-Page Create
                </Link>
              </Button>
              <Button
                size="sm"
                onClick={() => openCreateModalWithDefaults()}
              >
                <Plus className="mr-1.5 h-4 w-4" />
                Create Issue
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Agile Views Navigation Bar */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border bg-card p-1.5 shadow-sm">
        <Button
          type="button"
          size="sm"
          variant={activeView === "board" ? "default" : "ghost"}
          onClick={() => setActiveView("board")}
          className="h-8 text-xs"
        >
          <Kanban className="mr-1.5 h-3.5 w-3.5" />
          Kanban Board
        </Button>

        <Button
          type="button"
          size="sm"
          variant={activeView === "backlog" ? "default" : "ghost"}
          onClick={() => setActiveView("backlog")}
          className="h-8 text-xs"
        >
          <ListTodo className="mr-1.5 h-3.5 w-3.5" />
          Backlog & Sprints ({sprints.filter((s) => s.status !== "COMPLETED").length})
        </Button>

        <Button
          type="button"
          size="sm"
          variant={activeView === "roadmap" ? "default" : "ghost"}
          onClick={() => setActiveView("roadmap")}
          className="h-8 text-xs"
        >
          <GanttChart className="mr-1.5 h-3.5 w-3.5" />
          Roadmap / Gantt ({epics.length})
        </Button>

        <Button
          type="button"
          size="sm"
          variant={activeView === "list" ? "default" : "ghost"}
          onClick={() => setActiveView("list")}
          className="h-8 text-xs"
        >
          <ListFilter className="mr-1.5 h-3.5 w-3.5" />
          List View ({issues.length})
        </Button>

        <Button
          type="button"
          size="sm"
          variant={activeView === "calendar" ? "default" : "ghost"}
          onClick={() => setActiveView("calendar")}
          className="h-8 text-xs"
        >
          <CalendarIcon className="mr-1.5 h-3.5 w-3.5" />
          Calendar
        </Button>

        <Button
          type="button"
          size="sm"
          variant={activeView === "summary" ? "default" : "ghost"}
          onClick={() => setActiveView("summary")}
          className="h-8 text-xs"
        >
          <LayoutDashboard className="mr-1.5 h-3.5 w-3.5" />
          Project Summary
        </Button>
      </div>

      {/* VIEW 1: KANBAN BOARD */}
      {activeView === "board" && (
        <KanbanBoardView
          orgSlug={orgSlug}
          projectKey={project.key}
          currentUserId={currentUserId}
          canUpdateIssue={canUpdateIssue}
          canManageBoard={canManageBoard}
          canCreateIssue={canCreateIssue}
          workflowStatuses={workflowStatuses}
          workflowTransitions={workflowTransitions}
          sprints={sprints}
          members={members}
          issues={issues}
          onOpenCreateModal={(statusKey) =>
            openCreateModalWithDefaults({ status: statusKey })
          }
        />
      )}

      {/* VIEW 2: BACKLOG & SCRUM SPRINTS */}
      {activeView === "backlog" && (
        <BacklogScrumView
          orgSlug={orgSlug}
          projectId={project.id}
          projectKey={project.key}
          canManageSprints={canManageSprints}
          canUpdateIssue={canUpdateIssue}
          canCreateIssue={canCreateIssue}
          workflowStatuses={workflowStatuses}
          sprints={sprints}
          issues={issues}
          onOpenCreateModal={(statusKey, sprintId) =>
            openCreateModalWithDefaults({ status: statusKey, sprintId })
          }
        />
      )}

      {/* VIEW 3: ROADMAP / GANTT TIMELINE FOR EPICS */}
      {activeView === "roadmap" && (
        <RoadmapGanttView
          orgSlug={orgSlug}
          projectKey={project.key}
          canUpdateIssue={canUpdateIssue}
          canCreateIssue={canCreateIssue}
          workflowStatuses={workflowStatuses}
          issues={issues}
          onOpenCreateEpic={() =>
            openCreateModalWithDefaults({ type: IssueType.EPIC })
          }
        />
      )}

      {/* VIEW 4: RESPONSIVE LIST VIEW */}
      {activeView === "list" && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-sm">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <p className="text-xs font-medium text-muted-foreground">
                Showing {filteredListIssues.length} of {issues.length} issue(s)
              </p>

              <div className="relative w-full sm:max-w-xs">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search key, summary, or label..."
                  className="pl-9"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>

            <div className="grid gap-2.5 pt-1 sm:grid-cols-4">
              <select
                aria-label="Filter by Issue Type"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="h-9 rounded-md border border-input bg-background px-3 text-xs font-medium"
              >
                <option value="ALL">All Types</option>
                <option value={IssueType.EPIC}>Epic</option>
                <option value={IssueType.STORY}>Story</option>
                <option value={IssueType.TASK}>Task</option>
                <option value={IssueType.BUG}>Bug</option>
                <option value={IssueType.SUBTASK}>Sub-task</option>
              </select>

              <select
                aria-label="Filter by Status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-9 rounded-md border border-input bg-background px-3 text-xs font-medium"
              >
                <option value="ALL">All Statuses</option>
                {workflowStatuses.map((st) => (
                  <option key={st.key} value={st.key}>
                    {st.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by Priority"
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                className="h-9 rounded-md border border-input bg-background px-3 text-xs font-medium"
              >
                <option value="ALL">All Priorities</option>
                <option value={IssuePriority.HIGHEST}>Highest</option>
                <option value={IssuePriority.HIGH}>High</option>
                <option value={IssuePriority.MEDIUM}>Medium</option>
                <option value={IssuePriority.LOW}>Low</option>
                <option value={IssuePriority.LOWEST}>Lowest</option>
              </select>

              <select
                aria-label="Filter by Assignee"
                value={assigneeFilter}
                onChange={(e) => setAssigneeFilter(e.target.value)}
                className="h-9 rounded-md border border-input bg-background px-3 text-xs font-medium"
              >
                <option value="ALL">All Assignees</option>
                <option value="UNASSIGNED">Unassigned</option>
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <Card>
            <CardContent className="p-0">
              {filteredListIssues.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <p className="text-sm font-medium">No issues found</p>
                  <p className="mb-4 text-xs text-muted-foreground">
                    Create your first issue via the modal or full-page form.
                  </p>
                  {canCreateIssue && (
                    <Button
                      size="sm"
                      onClick={() => openCreateModalWithDefaults()}
                    >
                      <Plus className="mr-1.5 h-4 w-4" />
                      Create First Issue
                    </Button>
                  )}
                </div>
              ) : (
                <div
                  tabIndex={0}
                  role="region"
                  aria-labelledby="issues-table-caption"
                  className="table-wrapper rounded-xl"
                >
                  <table className="responsive-issues-table text-left text-sm">
                    <caption id="issues-table-caption" className="sr-only">
                      Issues in project {project.name} ({project.key})
                    </caption>
                    <thead>
                      <tr className="border-b text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        <th className="px-4 py-3">Key</th>
                        <th className="px-3 py-3">Type</th>
                        <th className="px-3 py-3">Summary & Metadata</th>
                        <th className="px-3 py-3">Status / Resolution</th>
                        <th className="px-3 py-3">Priority</th>
                        <th className="px-3 py-3">Assignee</th>
                        <th className="px-3 py-3">Points / Time</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {filteredListIssues.map((issue) => {
                        const canDelete =
                          userRole === Role.OWNER ||
                          userRole === Role.ADMIN ||
                          issue.reporterId === currentUserId;
                        const stMeta = statusMap[issue.status];

                        return (
                          <tr
                            key={issue.id}
                            className="transition-colors hover:bg-muted/30"
                          >
                            <th
                              scope="row"
                              className="whitespace-nowrap px-4 py-3 font-mono text-xs font-bold text-primary"
                            >
                              <Link
                                href={`/${orgSlug}/projects/${project.key}/issues/${issue.key}`}
                                className="hover:underline"
                              >
                                {issue.key}
                              </Link>
                            </th>

                            <td className="whitespace-nowrap px-3 py-3">
                              <IssueTypeBadge type={issue.type} />
                            </td>

                            <td className="px-3 py-3">
                              <div className="space-y-1">
                                <Link
                                  href={`/${orgSlug}/projects/${project.key}/issues/${issue.key}`}
                                  className="font-medium text-foreground hover:text-primary hover:underline"
                                >
                                  {issue.summary}
                                </Link>

                                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                                  {issue.sprintName && (
                                    <Badge
                                      variant="outline"
                                      className="px-1.5 py-0 text-[10px]"
                                    >
                                      Sprint: {issue.sprintName}
                                    </Badge>
                                  )}
                                  {issue.epicKey && (
                                    <Badge
                                      variant="secondary"
                                      className="px-1.5 py-0 text-[10px]"
                                    >
                                      Epic: {issue.epicKey}
                                    </Badge>
                                  )}
                                  {issue.parentKey && (
                                    <Badge
                                      variant="outline"
                                      className="px-1.5 py-0 text-[10px]"
                                    >
                                      Parent: {issue.parentKey}
                                    </Badge>
                                  )}
                                  {issue.fixVersion && (
                                    <Badge
                                      variant="outline"
                                      className="px-1.5 py-0 text-[10px]"
                                    >
                                      {issue.fixVersion}
                                    </Badge>
                                  )}
                                  {issue.labels.map((lbl) => (
                                    <span
                                      key={lbl}
                                      className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary"
                                    >
                                      #{lbl}
                                    </span>
                                  ))}
                                  {issue.subtasksCount > 0 && (
                                    <span className="inline-flex items-center gap-0.5">
                                      <GitBranch className="h-3 w-3" />
                                      {issue.subtasksCount}
                                    </span>
                                  )}
                                  {issue.commentsCount > 0 && (
                                    <span className="inline-flex items-center gap-0.5">
                                      <MessageSquare className="h-3 w-3" />
                                      {issue.commentsCount}
                                    </span>
                                  )}
                                  {issue.attachmentsCount > 0 && (
                                    <span className="inline-flex items-center gap-0.5">
                                      <Paperclip className="h-3 w-3" />
                                      {issue.attachmentsCount}
                                    </span>
                                  )}
                                  {issue.votesCount > 0 && (
                                    <span className="inline-flex items-center gap-0.5">
                                      <ThumbsUp className="h-3 w-3" />
                                      {issue.votesCount}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>

                            <td className="whitespace-nowrap px-3 py-3">
                              <div className="flex flex-col items-start gap-1">
                                <IssueStatusBadge
                                  status={issue.status}
                                  customLabel={stMeta?.name}
                                  customColor={stMeta?.color}
                                />
                                {issue.resolution && (
                                  <IssueResolutionBadge
                                    resolution={issue.resolution}
                                  />
                                )}
                              </div>
                            </td>

                            <td className="whitespace-nowrap px-3 py-3">
                              <IssuePriorityBadge priority={issue.priority} />
                            </td>

                            <td className="whitespace-nowrap px-3 py-3 text-xs">
                              {issue.assigneeName}
                            </td>

                            <td className="whitespace-nowrap px-3 py-3 text-xs text-muted-foreground">
                              <div className="flex flex-col gap-0.5">
                                {issue.storyPoints !== null && (
                                  <span className="font-semibold text-foreground">
                                    {issue.storyPoints} pts
                                  </span>
                                )}
                                {(issue.timeSpentMinutes > 0 ||
                                  issue.originalEstimateMinutes) && (
                                  <span className="inline-flex items-center gap-1 text-[11px]">
                                    <Clock className="h-3 w-3" />
                                    {formatDurationMinutes(
                                      issue.timeSpentMinutes
                                    )}
                                    {issue.originalEstimateMinutes
                                      ? ` / ${formatDurationMinutes(
                                          issue.originalEstimateMinutes
                                        )}`
                                      : ""}
                                  </span>
                                )}
                                {issue.dueDate && (
                                  <span className="text-[11px]">
                                    Due {issue.dueDate.slice(0, 10)}
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="whitespace-nowrap px-4 py-3 text-right">
                              <div className="flex items-center justify-end gap-1">
                                <Button variant="ghost" size="sm" asChild>
                                  <Link
                                    href={`/${orgSlug}/projects/${project.key}/issues/${issue.key}`}
                                  >
                                    Open
                                  </Link>
                                </Button>
                                {canUpdateIssue && (
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8"
                                    title="Edit in Modal"
                                    onClick={() => setEditingIssue(issue)}
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </Button>
                                )}
                                {canDelete && (
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8 text-destructive hover:text-destructive"
                                    title="Delete Issue"
                                    onClick={() => handleDeleteIssue(issue)}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* VIEW 5: CALENDAR VIEW */}
      {activeView === "calendar" && (
        <CalendarView
          orgSlug={orgSlug}
          projectKey={project.key}
          canCreateIssue={canCreateIssue}
          workflowStatuses={workflowStatuses}
          sprints={sprints}
          members={members}
          issues={issues}
          onCreateIssueOnDate={(isoDate) =>
            openCreateModalWithDefaults({ dueDate: isoDate })
          }
        />
      )}

      {/* VIEW 6: PROJECT SUMMARY PAGE */}
      {activeView === "summary" && (
        <ProjectSummaryView
          orgSlug={orgSlug}
          projectKey={project.key}
          workflowStatuses={workflowStatuses}
          sprints={sprints}
          members={members}
          issues={issues}
          recentActivities={recentActivities}
          onSwitchView={setActiveView}
        />
      )}

      {/* Create Issue Modal */}
      <Dialog open={createModalOpen} onOpenChange={setCreateModalOpen}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create Issue in {project.key}</DialogTitle>
            <DialogDescription>
              Create a new Epic, Story, Task, Bug, or Sub-task. An issue key (
              {project.key}-N) will be generated automatically.
            </DialogDescription>
          </DialogHeader>
          <IssueForm
            projectId={project.id}
            orgSlug={orgSlug}
            projectKey={project.key}
            members={members}
            epics={epics}
            parentCandidates={parentCandidates}
            sprints={sprints
              .filter((s) => s.status !== "COMPLETED")
              .map((s) => ({ id: s.id, name: s.name, status: s.status }))}
            availableComponents={project.availableComponents}
            availableVersions={project.availableVersions}
            customFields={customFields}
            workflowStatuses={workflowStatuses}
            initialData={{
              status: createDefaults.status,
              sprintId: createDefaults.sprintId,
              dueDate: createDefaults.dueDate,
              type: createDefaults.type,
            }}
            onSuccess={() => setCreateModalOpen(false)}
            onCancel={() => setCreateModalOpen(false)}
          />
        </DialogContent>
      </Dialog>

      {/* Edit Issue Modal */}
      <Dialog
        open={Boolean(editingIssue)}
        onOpenChange={(open) => {
          if (!open) setEditingIssue(null);
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit {editingIssue?.key}</DialogTitle>
            <DialogDescription>
              All modifications are logged in the issue activity history.
            </DialogDescription>
          </DialogHeader>
          {editingIssue && (
            <IssueForm
              projectId={project.id}
              orgSlug={orgSlug}
              projectKey={project.key}
              members={members}
              epics={epics}
              parentCandidates={parentCandidates}
              sprints={sprints
                .filter((s) => s.status !== "COMPLETED")
                .map((s) => ({ id: s.id, name: s.name, status: s.status }))}
              availableComponents={project.availableComponents}
              availableVersions={project.availableVersions}
              customFields={customFields}
              workflowStatuses={workflowStatuses}
              initialData={{
                id: editingIssue.id,
                summary: editingIssue.summary,
                description: editingIssue.description,
                type: editingIssue.type,
                status: editingIssue.status,
                priority: editingIssue.priority,
                resolution: editingIssue.resolution,
                assigneeId: editingIssue.assigneeId,
                epicId: editingIssue.epicId,
                parentId: editingIssue.parentId,
                sprintId: editingIssue.sprintId,
                labels: editingIssue.labels,
                components: editingIssue.components,
                fixVersion: editingIssue.fixVersion,
                startDate: editingIssue.startDate,
                dueDate: editingIssue.dueDate,
                storyPoints: editingIssue.storyPoints,
                originalEstimateMinutes: editingIssue.originalEstimateMinutes,
                remainingEstimateMinutes: editingIssue.remainingEstimateMinutes,
                customFieldValues: editingIssue.customFieldValues,
              }}
              onSuccess={() => setEditingIssue(null)}
              onCancel={() => setEditingIssue(null)}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Custom Fields Management Dialog */}
      <CustomFieldsDialog
        open={customFieldsOpen}
        onOpenChange={setCustomFieldsOpen}
        projectId={project.id}
        projectKey={project.key}
        customFields={customFields}
      />
    </div>
  );
}
