"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  closestCorners,
  useDroppable,
  type DragStartEvent,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  sortableKeyboardCoordinates,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Plus,
  Play,
  CheckCircle2,
  Pencil,
  Trash2,
  GripVertical,
  ChevronDown,
  ChevronRight,
  Calendar,
  Target,
  Search,
  Sparkles,
  History,
} from "lucide-react";
import {
  SprintStatus,
  StatusCategory,
  IssueType,
} from "@prisma/client";
import { toast } from "sonner";
import {
  createSprintAction,
  updateSprintAction,
  deleteSprintAction,
  startSprintAction,
  completeSprintAction,
  reorderBacklogIssuesAction,
  assignIssueToSprintAction,
} from "@/actions/sprint.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  IssueTypeBadge,
  IssuePriorityBadge,
  IssueStatusBadge,
} from "@/components/issues/issue-badges";
import type {
  KanbanStatusColumn,
  ProjectSprintItem,
} from "./kanban-board-view";
import type { ProjectIssueListItem } from "@/app/(dashboard)/[orgSlug]/projects/[projectKey]/project-issues-client";

interface BacklogScrumViewProps {
  orgSlug: string;
  projectId: string;
  projectKey: string;
  canManageSprints: boolean;
  canUpdateIssue: boolean;
  canCreateIssue: boolean;
  workflowStatuses: KanbanStatusColumn[];
  sprints: ProjectSprintItem[];
  issues: ProjectIssueListItem[];
  onOpenCreateModal: (defaultStatusKey?: string, defaultSprintId?: string) => void;
}

interface SortableBacklogRowProps {
  issue: ProjectIssueListItem;
  index: number;
  orgSlug: string;
  projectKey: string;
  canDrag: boolean;
  statusMeta?: { name: string; color: string; category: StatusCategory };
  availableSprints: ProjectSprintItem[];
  onMoveSprint: (issueId: string, sprintId: string | null) => void;
}

function SortableBacklogRow({
  issue,
  index,
  orgSlug,
  projectKey,
  canDrag,
  statusMeta,
  availableSprints,
  onMoveSprint,
}: SortableBacklogRowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: issue.id,
    disabled: !canDrag,
    data: {
      type: "BACKLOG_ITEM",
      issue,
      sprintId: issue.sprintId || null,
    },
  });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.35 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="flex flex-wrap items-center justify-between gap-2 border-b bg-card px-3 py-2.5 text-sm transition-colors last:border-b-0 hover:bg-muted/30"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        {canDrag && (
          <button
            type="button"
            {...attributes}
            {...listeners}
            aria-label={`Drag ${issue.key} to prioritize`}
            className="cursor-grab rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground active:cursor-grabbing"
          >
            <GripVertical className="h-4 w-4" />
          </button>
        )}

        <span className="w-5 text-center font-mono text-[11px] text-muted-foreground">
          #{index + 1}
        </span>

        <IssueTypeBadge type={issue.type} showLabel={false} />

        <Link
          href={`/${orgSlug}/projects/${projectKey}/issues/${issue.key}`}
          className="shrink-0 font-mono text-xs font-bold text-primary hover:underline"
        >
          {issue.key}
        </Link>

        <Link
          href={`/${orgSlug}/projects/${projectKey}/issues/${issue.key}`}
          className="truncate font-medium text-foreground hover:text-primary"
        >
          {issue.summary}
        </Link>

        {issue.epicKey && (
          <span className="hidden rounded bg-purple-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-purple-700 dark:text-purple-300 sm:inline-block">
            {issue.epicKey}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {canDrag && (
          <select
            aria-label={`Assign ${issue.key} to sprint`}
            value={issue.sprintId || "BACKLOG"}
            onChange={(e) =>
              onMoveSprint(
                issue.id,
                e.target.value === "BACKLOG" ? null : e.target.value
              )
            }
            className="h-7 rounded border border-input bg-background px-2 text-[11px] font-medium text-muted-foreground hover:text-foreground"
          >
            <option value="BACKLOG">Backlog</option>
            {availableSprints.map((sp) => (
              <option key={sp.id} value={sp.id}>
                {sp.name} ({sp.status === SprintStatus.ACTIVE ? "Active" : "Planned"})
              </option>
            ))}
          </select>
        )}

        <IssueStatusBadge
          status={issue.status}
          customLabel={statusMeta?.name}
          customColor={statusMeta?.color}
        />

        <IssuePriorityBadge priority={issue.priority} />

        <span className="min-w-[2.25rem] rounded-full bg-muted px-2 py-0.5 text-center font-mono text-[11px] font-bold">
          {issue.storyPoints !== null ? `${issue.storyPoints}p` : "—"}
        </span>

        <span
          title={issue.assigneeName}
          className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/15 text-[10px] font-bold text-primary"
        >
          {issue.assigneeId
            ? issue.assigneeName.slice(0, 2).toUpperCase()
            : "?"}
        </span>
      </div>
    </div>
  );
}

interface DroppableSprintListProps {
  droppableId: string;
  children: React.ReactNode;
}

function DroppableSprintList({
  droppableId,
  children,
}: DroppableSprintListProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: droppableId,
  });

  return (
    <div
      ref={setNodeRef}
      className={`rounded-b-xl transition-colors ${
        isOver ? "bg-primary/5 ring-2 ring-primary/30" : ""
      }`}
    >
      {children}
    </div>
  );
}

export function BacklogScrumView({
  orgSlug,
  projectId,
  projectKey,
  canManageSprints,
  canUpdateIssue,
  canCreateIssue,
  workflowStatuses,
  sprints,
  issues,
  onOpenCreateModal,
}: BacklogScrumViewProps) {
  const router = useRouter();

  // Exclude Epics from Backlog/Sprint rows or allow stories/tasks/bugs/subtasks
  const [localIssues, setLocalIssues] = React.useState<ProjectIssueListItem[]>(
    () =>
      issues
        .filter((i) => i.type !== IssueType.EPIC)
        .sort((a, b) => a.backlogOrder - b.backlogOrder || a.number - b.number)
  );

  React.useEffect(() => {
    setLocalIssues(
      issues
        .filter((i) => i.type !== IssueType.EPIC)
        .sort((a, b) => a.backlogOrder - b.backlogOrder || a.number - b.number)
    );
  }, [issues]);

  const [searchQuery, setSearchQuery] = React.useState("");
  const [collapsedContainers, setCollapsedContainers] = React.useState<
    Record<string, boolean>
  >({});
  const [showCompletedSprints, setShowCompletedSprints] = React.useState(false);

  // Active dragged item
  const [activeDragIssue, setActiveDragIssue] =
    React.useState<ProjectIssueListItem | null>(null);

  // Create / Edit Sprint Dialog
  const [createSprintOpen, setCreateSprintOpen] = React.useState(false);
  const [editingSprint, setEditingSprint] =
    React.useState<ProjectSprintItem | null>(null);
  const [sprintName, setSprintName] = React.useState("");
  const [sprintGoal, setSprintGoal] = React.useState("");
  const [sprintStartDate, setSprintStartDate] = React.useState("");
  const [sprintEndDate, setSprintEndDate] = React.useState("");
  const [savingSprint, setSavingSprint] = React.useState(false);

  // Start Sprint Dialog
  const [startingSprint, setStartingSprint] =
    React.useState<ProjectSprintItem | null>(null);
  const [startName, setStartName] = React.useState("");
  const [startGoal, setStartGoal] = React.useState("");
  const [startFromDate, setStartFromDate] = React.useState("");
  const [startToDate, setStartToDate] = React.useState("");

  // Complete Sprint Dialog
  const [completingSprint, setCompletingSprint] =
    React.useState<ProjectSprintItem | null>(null);
  const [moveUnfinishedTo, setMoveUnfinishedTo] =
    React.useState<string>("BACKLOG");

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

  const activeAndPlannedSprints = React.useMemo(
    () =>
      sprints
        .filter((s) => s.status !== SprintStatus.COMPLETED)
        .sort((a, b) => {
          if (a.status === SprintStatus.ACTIVE) return -1;
          if (b.status === SprintStatus.ACTIVE) return 1;
          return a.order - b.order;
        }),
    [sprints]
  );

  const completedSprints = React.useMemo(
    () => sprints.filter((s) => s.status === SprintStatus.COMPLETED),
    [sprints]
  );

  const hasActiveSprint = React.useMemo(
    () => sprints.some((s) => s.status === SprintStatus.ACTIVE),
    [sprints]
  );

  const filteredIssues = React.useMemo(() => {
    if (!searchQuery.trim()) return localIssues;
    const q = searchQuery.toLowerCase();
    return localIssues.filter(
      (i) =>
        i.key.toLowerCase().includes(q) ||
        i.summary.toLowerCase().includes(q) ||
        i.assigneeName.toLowerCase().includes(q)
    );
  }, [localIssues, searchQuery]);

  const backlogIssues = React.useMemo(
    () => filteredIssues.filter((i) => !i.sprintId),
    [filteredIssues]
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const computePointsBreakdown = (items: ProjectIssueListItem[]) => {
    let todoPts = 0;
    let inProgressPts = 0;
    let donePts = 0;
    for (const item of items) {
      const pts = item.storyPoints || 0;
      const cat = statusMap[item.status]?.category || StatusCategory.TODO;
      if (cat === StatusCategory.DONE) donePts += pts;
      else if (cat === StatusCategory.IN_PROGRESS) inProgressPts += pts;
      else todoPts += pts;
    }
    return { todoPts, inProgressPts, donePts, totalPts: todoPts + inProgressPts + donePts };
  };

  const handleDragStart = (event: DragStartEvent) => {
    const issue = event.active.data.current?.issue as
      | ProjectIssueListItem
      | undefined;
    if (issue) setActiveDragIssue(issue);
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    setActiveDragIssue(null);
    const { active, over } = event;
    if (!over) return;

    const draggedIssue = localIssues.find((i) => i.id === String(active.id));
    if (!draggedIssue) return;

    // Determine target container sprintId (null for backlog)
    let targetSprintId: string | null = null;
    const overIdStr = String(over.id);

    if (overIdStr === "container::BACKLOG") {
      targetSprintId = null;
    } else if (overIdStr.startsWith("container::SPRINT::")) {
      targetSprintId = overIdStr.replace("container::SPRINT::", "");
    } else {
      const overIssue = localIssues.find((i) => i.id === overIdStr);
      if (!overIssue) return;
      targetSprintId = overIssue.sprintId || null;
    }

    const sourceSprintId = draggedIssue.sprintId || null;
    const containerItems = localIssues
      .filter((i) => (i.sprintId || null) === targetSprintId)
      .sort((a, b) => a.backlogOrder - b.backlogOrder);

    let orderedIds: string[] = [];

    if (sourceSprintId === targetSprintId) {
      const oldIdx = containerItems.findIndex((i) => i.id === draggedIssue.id);
      const newIdx = containerItems.findIndex((i) => i.id === overIdStr);
      if (oldIdx === -1 || newIdx === -1 || oldIdx === newIdx) return;

      const reordered = arrayMove(containerItems, oldIdx, newIdx);
      orderedIds = reordered.map((i) => i.id);
    } else {
      const withoutDragged = containerItems.filter(
        (i) => i.id !== draggedIssue.id
      );
      const overIdx = withoutDragged.findIndex((i) => i.id === overIdStr);
      const insertIdx = overIdx >= 0 ? overIdx : withoutDragged.length;
      const updated = [
        ...withoutDragged.slice(0, insertIdx),
        { ...draggedIssue, sprintId: targetSprintId || "" },
        ...withoutDragged.slice(insertIdx),
      ];
      orderedIds = updated.map((i) => i.id);
    }

    // Optimistic update
    const targetSprintObj = sprints.find((s) => s.id === targetSprintId);
    setLocalIssues((prev) =>
      prev
        .map((item) => {
          if (item.id === draggedIssue.id) {
            return {
              ...item,
              sprintId: targetSprintId || "",
              sprintName: targetSprintObj?.name || "",
              backlogOrder: orderedIds.indexOf(item.id),
            };
          }
          const idx = orderedIds.indexOf(item.id);
          return idx !== -1 ? { ...item, backlogOrder: idx } : item;
        })
        .sort((a, b) => a.backlogOrder - b.backlogOrder)
    );

    const res = await reorderBacklogIssuesAction({
      projectId,
      sprintId: targetSprintId,
      orderedIssueIds: orderedIds,
    });

    if (!res.success) {
      toast.error(res.error || "Failed to update priority order.");
      router.refresh();
      return;
    }

    toast.success(
      sourceSprintId === targetSprintId
        ? `Updated priority order for ${draggedIssue.key}`
        : `Moved ${draggedIssue.key} to ${targetSprintObj?.name || "Backlog"}`
    );
    router.refresh();
  };

  const handleMoveSprintSelect = async (
    issueId: string,
    sprintId: string | null
  ) => {
    const res = await assignIssueToSprintAction({ issueId, sprintId });
    if (!res.success) {
      toast.error(res.error || "Could not assign issue to sprint.");
      return;
    }
    toast.success(res.message);
    router.refresh();
  };

  const openNewSprintModal = () => {
    const nextNum = sprints.length + 1;
    setSprintName(`${projectKey} Sprint ${nextNum}`);
    setSprintGoal("");
    setSprintStartDate("");
    setSprintEndDate("");
    setEditingSprint(null);
    setCreateSprintOpen(true);
  };

  const openEditSprintModal = (sp: ProjectSprintItem) => {
    setEditingSprint(sp);
    setSprintName(sp.name);
    setSprintGoal(sp.goal);
    setSprintStartDate(sp.startDate ? sp.startDate.slice(0, 10) : "");
    setSprintEndDate(sp.endDate ? sp.endDate.slice(0, 10) : "");
    setCreateSprintOpen(true);
  };

  const handleSaveSprint = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSprint(true);

    const res = editingSprint
      ? await updateSprintAction({
          sprintId: editingSprint.id,
          name: sprintName,
          goal: sprintGoal,
          startDate: sprintStartDate || null,
          endDate: sprintEndDate || null,
        })
      : await createSprintAction({
          projectId,
          name: sprintName,
          goal: sprintGoal,
          startDate: sprintStartDate || null,
          endDate: sprintEndDate || null,
        });

    setSavingSprint(false);
    if (!res.success) {
      toast.error(res.error || "Could not save sprint.");
      return;
    }

    toast.success(res.message);
    setCreateSprintOpen(false);
    router.refresh();
  };

  const handleDeleteSprint = async (sp: ProjectSprintItem) => {
    const res = await deleteSprintAction(sp.id);
    if (!res.success) {
      toast.error(res.error || "Failed to delete sprint.");
      return;
    }
    toast.success(res.message);
    router.refresh();
  };

  const openStartSprintDialog = (sp: ProjectSprintItem) => {
    const today = new Date();
    const twoWeeksLater = new Date(today.getTime() + 14 * 24 * 60 * 60 * 1000);
    setStartingSprint(sp);
    setStartName(sp.name);
    setStartGoal(sp.goal || "");
    setStartFromDate(
      sp.startDate
        ? sp.startDate.slice(0, 10)
        : today.toISOString().slice(0, 10)
    );
    setStartToDate(
      sp.endDate
        ? sp.endDate.slice(0, 10)
        : twoWeeksLater.toISOString().slice(0, 10)
    );
  };

  const handleConfirmStartSprint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!startingSprint) return;

    setSavingSprint(true);
    const res = await startSprintAction({
      sprintId: startingSprint.id,
      name: startName,
      goal: startGoal,
      startDate: startFromDate,
      endDate: startToDate,
    });
    setSavingSprint(false);

    if (!res.success) {
      toast.error(res.error || "Could not start sprint.");
      return;
    }

    toast.success(res.message);
    setStartingSprint(null);
    router.refresh();
  };

  const openCompleteSprintDialog = (sp: ProjectSprintItem) => {
    setCompletingSprint(sp);
    setMoveUnfinishedTo("BACKLOG");
  };

  const handleConfirmCompleteSprint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completingSprint) return;

    setSavingSprint(true);
    const res = await completeSprintAction({
      sprintId: completingSprint.id,
      moveUnfinishedTo,
    });
    setSavingSprint(false);

    if (!res.success) {
      toast.error(res.error || "Could not complete sprint.");
      return;
    }

    toast.success(res.message);
    setCompletingSprint(null);
    router.refresh();
  };

  const backlogPoints = computePointsBreakdown(backlogIssues);

  // Calculate stats for completingSprint modal
  const completingSprintStats = React.useMemo(() => {
    if (!completingSprint) return { doneCount: 0, openCount: 0 };
    const spIssues = localIssues.filter(
      (i) => i.sprintId === completingSprint.id
    );
    let doneCount = 0;
    let openCount = 0;
    for (const item of spIssues) {
      const cat = statusMap[item.status]?.category || StatusCategory.TODO;
      if (cat === StatusCategory.DONE) doneCount++;
      else openCount++;
    }
    return { doneCount, openCount };
  }, [completingSprint, localIssues, statusMap]);

  return (
    <div className="space-y-5">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-64">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search backlog & sprints..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-8 pl-8 text-xs"
            />
          </div>
          <span className="text-xs text-muted-foreground">
            Drag issues using the handle to prioritize or move between Backlog
            and Sprints.
          </span>
        </div>

        <div className="flex items-center gap-2">
          {completedSprints.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowCompletedSprints((v) => !v)}
            >
              <History className="mr-1.5 h-3.5 w-3.5" />
              Completed Sprints ({completedSprints.length})
            </Button>
          )}
          {canManageSprints && (
            <Button type="button" size="sm" onClick={openNewSprintModal}>
              <Plus className="mr-1.5 h-4 w-4" />
              Create Sprint
            </Button>
          )}
        </div>
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        <div className="space-y-5">
          {/* Active & Planned Sprints */}
          {activeAndPlannedSprints.map((sp) => {
            const spIssues = filteredIssues.filter(
              (i) => i.sprintId === sp.id
            );
            const pts = computePointsBreakdown(spIssues);
            const isCollapsed = !!collapsedContainers[sp.id];
            const isActive = sp.status === SprintStatus.ACTIVE;

            return (
              <div
                key={sp.id}
                className={`rounded-xl border bg-card shadow-sm ${
                  isActive ? "border-primary/50 ring-1 ring-primary/20" : ""
                }`}
              >
                {/* Sprint Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-muted/30 px-4 py-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedContainers((prev) => ({
                            ...prev,
                            [sp.id]: !prev[sp.id],
                          }))
                        }
                        className="flex items-center gap-1.5 font-bold hover:text-primary"
                      >
                        {isCollapsed ? (
                          <ChevronRight className="h-4 w-4" />
                        ) : (
                          <ChevronDown className="h-4 w-4" />
                        )}
                        <span>{sp.name}</span>
                      </button>

                      <Badge
                        variant={isActive ? "default" : "secondary"}
                        className="text-[10px]"
                      >
                        {sp.status}
                      </Badge>

                      <span className="text-xs text-muted-foreground">
                        ({spIssues.length} issues)
                      </span>

                      {(sp.startDate || sp.endDate) && (
                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                          <Calendar className="h-3 w-3" />
                          {sp.startDate ? sp.startDate.slice(0, 10) : "—"} →{" "}
                          {sp.endDate ? sp.endDate.slice(0, 10) : "—"}
                        </span>
                      )}
                    </div>

                    {sp.goal && (
                      <p className="flex items-center gap-1.5 pl-5 text-xs text-muted-foreground">
                        <Target className="h-3 w-3 text-primary" />
                        <span>Goal: {sp.goal}</span>
                      </p>
                    )}
                  </div>

                  {/* Sprint Points Breakdown + Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1.5 text-xs">
                      <span
                        title="To Do Story Points"
                        className="rounded bg-slate-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-300"
                      >
                        {pts.todoPts}p To Do
                      </span>
                      <span
                        title="In Progress Story Points"
                        className="rounded bg-blue-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-blue-700 dark:text-blue-300"
                      >
                        {pts.inProgressPts}p In Prog
                      </span>
                      <span
                        title="Completed Story Points"
                        className="rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"
                      >
                        {pts.donePts}p Done
                      </span>
                    </div>

                    {canCreateIssue && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => onOpenCreateModal("TODO", sp.id)}
                      >
                        <Plus className="mr-1 h-3 w-3" />
                        Add Issue
                      </Button>
                    )}

                    {canManageSprints && (
                      <>
                        {sp.status === SprintStatus.PLANNED && (
                          <Button
                            type="button"
                            size="sm"
                            className="h-7 text-xs"
                            disabled={hasActiveSprint || spIssues.length === 0}
                            title={
                              hasActiveSprint
                                ? "Another sprint is already active"
                                : spIssues.length === 0
                                  ? "Add at least one issue to start the sprint"
                                  : "Start this sprint"
                            }
                            onClick={() => openStartSprintDialog(sp)}
                          >
                            <Play className="mr-1 h-3 w-3" />
                            Start Sprint
                          </Button>
                        )}

                        {sp.status === SprintStatus.ACTIVE && (
                          <Button
                            type="button"
                            size="sm"
                            variant="default"
                            className="h-7 bg-emerald-600 text-xs text-white hover:bg-emerald-700"
                            onClick={() => openCompleteSprintDialog(sp)}
                          >
                            <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                            Complete Sprint
                          </Button>
                        )}

                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          title="Edit Sprint"
                          onClick={() => openEditSprintModal(sp)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>

                        {sp.status === SprintStatus.PLANNED && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-destructive hover:text-destructive"
                            title="Delete Sprint"
                            onClick={() => handleDeleteSprint(sp)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* Sprint Issue List */}
                {!isCollapsed && (
                  <DroppableSprintList
                    droppableId={`container::SPRINT::${sp.id}`}
                  >
                    <SortableContext
                      items={spIssues.map((i) => i.id)}
                      strategy={verticalListSortingStrategy}
                    >
                      {spIssues.length === 0 ? (
                        <div className="flex flex-col items-center justify-center p-8 text-center text-xs text-muted-foreground">
                          <Sparkles className="mb-1.5 h-5 w-5 text-muted-foreground/60" />
                          <p>
                            Plan this sprint by dragging issues from the Backlog
                            below or selecting{" "}
                            <strong>{sp.name}</strong> on any issue row.
                          </p>
                        </div>
                      ) : (
                        <div>
                          {spIssues.map((issue, idx) => (
                            <SortableBacklogRow
                              key={issue.id}
                              issue={issue}
                              index={idx}
                              orgSlug={orgSlug}
                              projectKey={projectKey}
                              canDrag={canUpdateIssue}
                              statusMeta={statusMap[issue.status]}
                              availableSprints={activeAndPlannedSprints}
                              onMoveSprint={handleMoveSprintSelect}
                            />
                          ))}
                        </div>
                      )}
                    </SortableContext>
                  </DroppableSprintList>
                )}
              </div>
            );
          })}

          {/* Backlog Container */}
          <div className="rounded-xl border bg-card shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-muted/30 px-4 py-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setCollapsedContainers((prev) => ({
                      ...prev,
                      BACKLOG: !prev.BACKLOG,
                    }))
                  }
                  className="flex items-center gap-1.5 font-bold hover:text-primary"
                >
                  {collapsedContainers.BACKLOG ? (
                    <ChevronRight className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                  <span>Backlog</span>
                </button>
                <Badge variant="outline" className="text-[11px]">
                  {backlogIssues.length} issues
                </Badge>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="rounded bg-slate-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold">
                    {backlogPoints.totalPts} total pts
                  </span>
                </div>

                {canCreateIssue && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() => onOpenCreateModal("TODO")}
                  >
                    <Plus className="mr-1 h-3 w-3" />
                    Create Backlog Issue
                  </Button>
                )}
              </div>
            </div>

            {!collapsedContainers.BACKLOG && (
              <DroppableSprintList droppableId="container::BACKLOG">
                <SortableContext
                  items={backlogIssues.map((i) => i.id)}
                  strategy={verticalListSortingStrategy}
                >
                  {backlogIssues.length === 0 ? (
                    <div className="flex flex-col items-center justify-center p-8 text-center text-xs text-muted-foreground">
                      <p>Your backlog is empty. All issues are in sprints or none exist yet.</p>
                    </div>
                  ) : (
                    <div>
                      {backlogIssues.map((issue, idx) => (
                        <SortableBacklogRow
                          key={issue.id}
                          issue={issue}
                          index={idx}
                          orgSlug={orgSlug}
                          projectKey={projectKey}
                          canDrag={canUpdateIssue}
                          statusMeta={statusMap[issue.status]}
                          availableSprints={activeAndPlannedSprints}
                          onMoveSprint={handleMoveSprintSelect}
                        />
                      ))}
                    </div>
                  )}
                </SortableContext>
              </DroppableSprintList>
            )}
          </div>
        </div>

        <DragOverlay>
          {activeDragIssue ? (
            <div className="flex items-center justify-between gap-3 rounded-lg border-2 border-primary bg-card px-4 py-2.5 text-xs font-medium shadow-xl">
              <div className="flex items-center gap-2">
                <IssueTypeBadge type={activeDragIssue.type} showLabel={false} />
                <span className="font-mono font-bold text-primary">
                  {activeDragIssue.key}
                </span>
                <span>{activeDragIssue.summary}</span>
              </div>
              <IssuePriorityBadge priority={activeDragIssue.priority} />
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {/* Completed Sprints Archive */}
      {showCompletedSprints && completedSprints.length > 0 && (
        <div className="rounded-xl border bg-muted/20 p-4">
          <h3 className="mb-3 text-sm font-bold">
            Completed Sprints ({completedSprints.length})
          </h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {completedSprints.map((sp) => {
              const spIssues = localIssues.filter((i) => i.sprintId === sp.id);
              return (
                <div
                  key={sp.id}
                  className="rounded-lg border bg-card p-3 text-xs shadow-sm"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold">{sp.name}</span>
                    <Badge variant="secondary" className="text-[10px]">
                      COMPLETED
                    </Badge>
                  </div>
                  {sp.goal && (
                    <p className="mt-1 text-muted-foreground">{sp.goal}</p>
                  )}
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    Completed on{" "}
                    {sp.completedAt ? sp.completedAt.slice(0, 10) : "—"} •{" "}
                    {spIssues.length} issue(s)
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Create / Edit Sprint Modal */}
      <Dialog open={createSprintOpen} onOpenChange={setCreateSprintOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingSprint ? `Edit ${editingSprint.name}` : "Create Sprint"}
            </DialogTitle>
            <DialogDescription>
              Plan an iteration for your team. You can drag issues from the
              Backlog into this sprint before starting it.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveSprint} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="sprint-name">Sprint Name *</Label>
              <Input
                id="sprint-name"
                required
                minLength={2}
                maxLength={80}
                value={sprintName}
                onChange={(e) => setSprintName(e.target.value)}
                placeholder="e.g. PROJ Sprint 1"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sprint-goal">Sprint Goal</Label>
              <Input
                id="sprint-goal"
                maxLength={500}
                value={sprintGoal}
                onChange={(e) => setSprintGoal(e.target.value)}
                placeholder="What is the objective of this sprint?"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="sprint-start">Start Date</Label>
                <Input
                  id="sprint-start"
                  type="date"
                  value={sprintStartDate}
                  onChange={(e) => setSprintStartDate(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sprint-end">End Date</Label>
                <Input
                  id="sprint-end"
                  type="date"
                  value={sprintEndDate}
                  onChange={(e) => setSprintEndDate(e.target.value)}
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateSprintOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={savingSprint}>
                {savingSprint
                  ? "Saving..."
                  : editingSprint
                    ? "Save Changes"
                    : "Create Sprint"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Start Sprint Modal */}
      <Dialog
        open={!!startingSprint}
        onOpenChange={(open) => !open && setStartingSprint(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Start Sprint — {startingSprint?.name}</DialogTitle>
            <DialogDescription>
              Confirm the sprint goal and dates to kick off this active sprint.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmStartSprint} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="start-sprint-name">Sprint Name *</Label>
              <Input
                id="start-sprint-name"
                required
                value={startName}
                onChange={(e) => setStartName(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="start-sprint-goal">Sprint Goal</Label>
              <Input
                id="start-sprint-goal"
                value={startGoal}
                onChange={(e) => setStartGoal(e.target.value)}
                placeholder="Deliver core user stories..."
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="start-from-date">Start Date *</Label>
                <Input
                  id="start-from-date"
                  type="date"
                  required
                  value={startFromDate}
                  onChange={(e) => setStartFromDate(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="start-to-date">End Date *</Label>
                <Input
                  id="start-to-date"
                  type="date"
                  required
                  value={startToDate}
                  onChange={(e) => setStartToDate(e.target.value)}
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setStartingSprint(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={savingSprint}>
                {savingSprint ? "Starting..." : "Start Sprint"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Complete Sprint Modal */}
      <Dialog
        open={!!completingSprint}
        onOpenChange={(open) => !open && setCompletingSprint(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              Complete Sprint — {completingSprint?.name}
            </DialogTitle>
            <DialogDescription>
              Review the sprint outcome and choose where unfinished issues should
              be moved.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmCompleteSprint} className="space-y-4">
            <div className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/40 p-3 text-center">
              <div>
                <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400">
                  {completingSprintStats.doneCount}
                </div>
                <div className="text-xs text-muted-foreground">
                  Completed Issues
                </div>
              </div>
              <div>
                <div className="text-xl font-bold text-amber-600 dark:text-amber-400">
                  {completingSprintStats.openCount}
                </div>
                <div className="text-xs text-muted-foreground">
                  Unfinished Issues
                </div>
              </div>
            </div>

            {completingSprintStats.openCount > 0 && (
              <div className="space-y-1.5">
                <Label htmlFor="move-unfinished-select">
                  Move {completingSprintStats.openCount} unfinished issue(s) to:
                </Label>
                <select
                  id="move-unfinished-select"
                  value={moveUnfinishedTo}
                  onChange={(e) => setMoveUnfinishedTo(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="BACKLOG">Backlog</option>
                  {activeAndPlannedSprints
                    .filter((s) => s.id !== completingSprint?.id)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} (Planned Sprint)
                      </option>
                    ))}
                </select>
              </div>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCompletingSprint(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={savingSprint}
                className="bg-emerald-600 text-white hover:bg-emerald-700"
              >
                {savingSprint ? "Completing..." : "Complete Sprint"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

