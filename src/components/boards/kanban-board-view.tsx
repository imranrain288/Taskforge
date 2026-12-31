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
  Search,
  AlertTriangle,
  Settings2,
  GripVertical,
  MessageSquare,
  GitBranch,
  Calendar,
  User,
  Layers,
  FilterX,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import {
  IssueType,
  IssuePriority,
  StatusCategory,
  SprintStatus,
} from "@prisma/client";
import { toast } from "sonner";
import {
  moveKanbanCardAction,
  updateColumnWipLimitAction,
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
  IssueResolutionBadge,
} from "@/components/issues/issue-badges";
import {
  TransitionModal,
  type WorkflowTransitionItem,
} from "@/components/workflows/transition-modal";
import type { ProjectIssueListItem } from "@/app/(dashboard)/[orgSlug]/projects/[projectKey]/project-issues-client";

export interface KanbanStatusColumn {
  id: string;
  name: string;
  key: string;
  category: StatusCategory;
  color: string;
  order: number;
  wipLimit: number | null;
}

export interface ProjectSprintItem {
  id: string;
  name: string;
  goal: string;
  status: SprintStatus;
  startDate: string;
  endDate: string;
  completedAt: string;
  order: number;
}

interface KanbanBoardViewProps {
  orgSlug: string;
  projectKey: string;
  currentUserId: string;
  canUpdateIssue: boolean;
  canManageBoard: boolean;
  canCreateIssue: boolean;
  workflowStatuses: KanbanStatusColumn[];
  workflowTransitions: WorkflowTransitionItem[];
  sprints: ProjectSprintItem[];
  members: { userId: string; name: string; email: string }[];
  issues: ProjectIssueListItem[];
  onOpenCreateModal: (defaultStatusKey?: string) => void;
}

type SwimlaneMode = "NONE" | "ASSIGNEE" | "EPIC";

const COLUMN_DOT_COLORS: Record<string, string> = {
  slate: "bg-slate-500",
  blue: "bg-blue-500",
  amber: "bg-amber-500",
  purple: "bg-purple-500",
  emerald: "bg-emerald-500",
  rose: "bg-rose-500",
};

interface SortableKanbanCardProps {
  issue: ProjectIssueListItem;
  orgSlug: string;
  projectKey: string;
  canDrag: boolean;
}

function SortableKanbanCard({
  issue,
  orgSlug,
  projectKey,
  canDrag,
}: SortableKanbanCardProps) {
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
      type: "KANBAN_CARD",
      issue,
      statusKey: issue.status,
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
      className="group relative rounded-lg border bg-card p-3 shadow-sm transition-shadow hover:border-primary/40 hover:shadow-md"
    >
      <div className="mb-1.5 flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5">
          {canDrag && (
            <button
              type="button"
              {...attributes}
              {...listeners}
              aria-label={`Drag ${issue.key}`}
              className="cursor-grab rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground active:cursor-grabbing"
            >
              <GripVertical className="h-3.5 w-3.5" />
            </button>
          )}
          <IssueTypeBadge type={issue.type} showLabel={false} />
          <Link
            href={`/${orgSlug}/projects/${projectKey}/issues/${issue.key}`}
            className="font-mono text-xs font-bold text-primary hover:underline"
          >
            {issue.key}
          </Link>
        </div>

        <div className="flex items-center gap-1">
          {issue.storyPoints !== null && (
            <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold text-foreground">
              {issue.storyPoints}p
            </span>
          )}
          <IssuePriorityBadge priority={issue.priority} />
        </div>
      </div>

      <Link
        href={`/${orgSlug}/projects/${projectKey}/issues/${issue.key}`}
        className="line-clamp-2 block text-xs font-medium leading-snug text-foreground hover:text-primary"
      >
        {issue.summary}
      </Link>

      {/* Epic & Sprint / Labels */}
      {(issue.epicKey ||
        issue.sprintName ||
        issue.labels.length > 0 ||
        issue.resolution) && (
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {issue.epicKey && (
            <span className="rounded bg-purple-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-purple-700 dark:text-purple-300">
              {issue.epicKey}
            </span>
          )}
          {issue.sprintName && (
            <span className="rounded bg-blue-500/10 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 dark:text-blue-300">
              {issue.sprintName}
            </span>
          )}
          {issue.resolution && (
            <IssueResolutionBadge resolution={issue.resolution} />
          )}
          {issue.labels.slice(0, 2).map((lbl) => (
            <span
              key={lbl}
              className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground"
            >
              #{lbl}
            </span>
          ))}
        </div>
      )}

      {/* Footer: Assignee + Counters + Due Date */}
      <div className="mt-2.5 flex items-center justify-between border-t pt-2 text-[11px] text-muted-foreground">
        <div className="flex items-center gap-1.5 truncate">
          <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[10px] font-bold text-primary">
            {issue.assigneeId
              ? issue.assigneeName.slice(0, 2).toUpperCase()
              : "?"}
          </div>
          <span className="truncate text-[11px]">{issue.assigneeName}</span>
        </div>

        <div className="flex items-center gap-2">
          {issue.dueDate && (
            <span className="inline-flex items-center gap-0.5 text-[10px]">
              <Calendar className="h-3 w-3" />
              {issue.dueDate.slice(5, 10)}
            </span>
          )}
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
        </div>
      </div>
    </div>
  );
}

interface DroppableColumnContainerProps {
  droppableId: string;
  statusCol: KanbanStatusColumn;
  cards: ProjectIssueListItem[];
  totalColumnCount: number;
  orgSlug: string;
  projectKey: string;
  canDrag: boolean;
  canManageBoard: boolean;
  canCreateIssue: boolean;
  showColumnHeader?: boolean;
  onEditWipLimit: (col: KanbanStatusColumn) => void;
  onQuickCreate: (statusKey: string) => void;
}

function DroppableColumnContainer({
  droppableId,
  statusCol,
  cards,
  totalColumnCount,
  orgSlug,
  projectKey,
  canDrag,
  canManageBoard,
  canCreateIssue,
  showColumnHeader = true,
  onEditWipLimit,
  onQuickCreate,
}: DroppableColumnContainerProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: droppableId,
    data: {
      type: "KANBAN_COLUMN",
      statusKey: statusCol.key,
    },
  });

  const wipExceeded =
    statusCol.wipLimit !== null && totalColumnCount > statusCol.wipLimit;
  const wipAtLimit =
    statusCol.wipLimit !== null && totalColumnCount === statusCol.wipLimit;

  const totalPoints = cards.reduce((acc, c) => acc + (c.storyPoints || 0), 0);

  return (
    <div
      ref={setNodeRef}
      className={`board-column flex min-w-[290px] max-w-[320px] flex-1 flex-col rounded-xl border bg-muted/25 p-3 transition-colors ${
        isOver ? "border-primary bg-primary/5 ring-1 ring-primary/30" : ""
      } ${
        wipExceeded
          ? "border-red-500/60 bg-red-500/5"
          : wipAtLimit
            ? "border-amber-500/50"
            : ""
      }`}
    >
      {showColumnHeader && (
        <div className="mb-3 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  COLUMN_DOT_COLORS[statusCol.color] || "bg-slate-500"
                }`}
              />
              <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                {statusCol.name}
              </h3>
              <Badge
                variant={wipExceeded ? "destructive" : "secondary"}
                className="px-1.5 py-0 font-mono text-[11px]"
              >
                {statusCol.wipLimit !== null
                  ? `${totalColumnCount} / ${statusCol.wipLimit}`
                  : totalColumnCount}
              </Badge>
            </div>

            <div className="flex items-center gap-1">
              {totalPoints > 0 && (
                <span className="rounded bg-background px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                  {totalPoints} pts
                </span>
              )}
              {canManageBoard && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6"
                  title="Set Column WIP Limit"
                  onClick={() => onEditWipLimit(statusCol)}
                >
                  <Settings2 className="h-3.5 w-3.5 text-muted-foreground" />
                </Button>
              )}
              {canCreateIssue && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6"
                  title={`Create issue in ${statusCol.name}`}
                  onClick={() => onQuickCreate(statusCol.key)}
                >
                  <Plus className="h-3.5 w-3.5 text-muted-foreground" />
                </Button>
              )}
            </div>
          </div>

          {wipExceeded && (
            <div className="flex items-center gap-1.5 rounded-md border border-red-500/30 bg-red-500/10 px-2 py-1 text-[11px] font-medium text-red-600 dark:text-red-400">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>
                WIP limit exceeded ({totalColumnCount}/{statusCol.wipLimit})
              </span>
            </div>
          )}
        </div>
      )}

      <SortableContext
        items={cards.map((c) => c.id)}
        strategy={verticalListSortingStrategy}
      >
        <div className="flex min-h-[120px] flex-1 flex-col gap-2.5">
          {cards.length === 0 ? (
            <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-border/70 p-4 text-center text-xs text-muted-foreground">
              Drop issues here
            </div>
          ) : (
            cards.map((issue) => (
              <SortableKanbanCard
                key={issue.id}
                issue={issue}
                orgSlug={orgSlug}
                projectKey={projectKey}
                canDrag={canDrag}
              />
            ))
          )}
        </div>
      </SortableContext>
    </div>
  );
}

export function KanbanBoardView({
  orgSlug,
  projectKey,
  currentUserId,
  canUpdateIssue,
  canManageBoard,
  canCreateIssue,
  workflowStatuses,
  workflowTransitions,
  sprints,
  members,
  issues,
  onOpenCreateModal,
}: KanbanBoardViewProps) {
  const router = useRouter();

  // Local optimistic issue list for smooth drag-and-drop
  const [boardIssues, setBoardIssues] =
    React.useState<ProjectIssueListItem[]>(issues);
  React.useEffect(() => {
    setBoardIssues(issues);
  }, [issues]);

  // Quick Filter & Swimlane states
  const [searchQuery, setSearchQuery] = React.useState("");
  const [onlyMyIssues, setOnlyMyIssues] = React.useState(false);
  const [onlyActiveSprint, setOnlyActiveSprint] = React.useState(false);
  const [onlyHighPriority, setOnlyHighPriority] = React.useState(false);
  const [onlyBugs, setOnlyBugs] = React.useState(false);
  const [onlyUnassigned, setOnlyUnassigned] = React.useState(false);
  const [assigneeFilter, setAssigneeFilter] = React.useState<string>("ALL");
  const [epicFilter, setEpicFilter] = React.useState<string>("ALL");
  const [swimlaneMode, setSwimlaneMode] = React.useState<SwimlaneMode>("NONE");
  const [collapsedLanes, setCollapsedLanes] = React.useState<
    Record<string, boolean>
  >({});

  // Active dragged card
  const [activeCard, setActiveCard] =
    React.useState<ProjectIssueListItem | null>(null);

  // WIP Limit Dialog state
  const [editingWipCol, setEditingWipCol] =
    React.useState<KanbanStatusColumn | null>(null);
  const [wipInputValue, setWipInputValue] = React.useState<string>("");
  const [savingWip, setSavingWip] = React.useState(false);

  // Pending transition modal when a drag requires fields
  const [pendingTransition, setPendingTransition] = React.useState<{
    issue: ProjectIssueListItem;
    transition: WorkflowTransitionItem;
  } | null>(null);

  const activeSprint = React.useMemo(
    () => sprints.find((s) => s.status === SprintStatus.ACTIVE) || null,
    [sprints]
  );

  const epics = React.useMemo(
    () => issues.filter((i) => i.type === IssueType.EPIC),
    [issues]
  );

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  // Filter board issues
  const filteredIssues = React.useMemo(() => {
    return boardIssues
      .filter((issue) => {
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const matchKey = issue.key.toLowerCase().includes(q);
          const matchSum = issue.summary.toLowerCase().includes(q);
          const matchLbl = issue.labels.some((l) =>
            l.toLowerCase().includes(q)
          );
          if (!matchKey && !matchSum && !matchLbl) return false;
        }
        if (onlyMyIssues && issue.assigneeId !== currentUserId) return false;
        if (
          onlyActiveSprint &&
          activeSprint &&
          issue.sprintId !== activeSprint.id
        ) {
          return false;
        }
        if (
          onlyHighPriority &&
          issue.priority !== IssuePriority.HIGH &&
          issue.priority !== IssuePriority.HIGHEST
        ) {
          return false;
        }
        if (onlyBugs && issue.type !== IssueType.BUG) return false;
        if (onlyUnassigned && issue.assigneeId) return false;
        if (assigneeFilter !== "ALL" && issue.assigneeId !== assigneeFilter) {
          return false;
        }
        if (epicFilter !== "ALL" && issue.epicId !== epicFilter) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.boardOrder - b.boardOrder || b.number - a.number);
  }, [
    boardIssues,
    searchQuery,
    onlyMyIssues,
    onlyActiveSprint,
    activeSprint,
    onlyHighPriority,
    onlyBugs,
    onlyUnassigned,
    assigneeFilter,
    epicFilter,
    currentUserId,
  ]);

  // Count total issues per status column for WIP limit calculation
  const columnCounts = React.useMemo(() => {
    const counts: Record<string, number> = {};
    for (const col of workflowStatuses) {
      counts[col.key] = filteredIssues.filter(
        (i) => i.status === col.key
      ).length;
    }
    return counts;
  }, [workflowStatuses, filteredIssues]);

  // Build swimlane groups when swimlaneMode !== "NONE"
  const swimlanes = React.useMemo(() => {
    if (swimlaneMode === "ASSIGNEE") {
      const lanes: { id: string; title: string; subtitle: string; items: ProjectIssueListItem[] }[] = [];
      for (const m of members) {
        const memberItems = filteredIssues.filter(
          (i) => i.assigneeId === m.userId
        );
        if (memberItems.length > 0) {
          lanes.push({
            id: `assignee-${m.userId}`,
            title: m.name,
            subtitle: `${memberItems.length} issue(s)`,
            items: memberItems,
          });
        }
      }
      const unassignedItems = filteredIssues.filter((i) => !i.assigneeId);
      if (unassignedItems.length > 0) {
        lanes.push({
          id: "assignee-unassigned",
          title: "Unassigned",
          subtitle: `${unassignedItems.length} issue(s)`,
          items: unassignedItems,
        });
      }
      return lanes;
    }

    if (swimlaneMode === "EPIC") {
      const lanes: { id: string; title: string; subtitle: string; items: ProjectIssueListItem[] }[] = [];
      for (const ep of epics) {
        const epicItems = filteredIssues.filter((i) => i.epicId === ep.id);
        if (epicItems.length > 0) {
          lanes.push({
            id: `epic-${ep.id}`,
            title: `${ep.key}: ${ep.summary}`,
            subtitle: `${epicItems.length} issue(s)`,
            items: epicItems,
          });
        }
      }
      const noEpicItems = filteredIssues.filter(
        (i) => !i.epicId && i.type !== IssueType.EPIC
      );
      if (noEpicItems.length > 0) {
        lanes.push({
          id: "epic-none",
          title: "Issues Without Epic",
          subtitle: `${noEpicItems.length} issue(s)`,
          items: noEpicItems,
        });
      }
      return lanes;
    }

    return [];
  }, [swimlaneMode, members, epics, filteredIssues]);

  const handleDragStart = (event: DragStartEvent) => {
    const issue = event.active.data.current?.issue as
      | ProjectIssueListItem
      | undefined;
    if (issue) {
      setActiveCard(issue);
    }
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    setActiveCard(null);
    const { active, over } = event;
    if (!over) return;

    const draggedIssue = boardIssues.find((i) => i.id === String(active.id));
    if (!draggedIssue) return;

    // Determine target status column key
    let targetStatusKey: string | null = null;
    const overData = over.data.current;

    if (overData?.type === "KANBAN_COLUMN") {
      targetStatusKey = overData.statusKey as string;
    } else if (overData?.type === "KANBAN_CARD") {
      const overIssue = boardIssues.find((i) => i.id === String(over.id));
      targetStatusKey = overIssue?.status || null;
    } else if (String(over.id).startsWith("col::")) {
      const parts = String(over.id).split("::");
      targetStatusKey = parts[1] || null;
    }

    if (!targetStatusKey) return;

    const sourceStatusKey = draggedIssue.status;
    const targetColumnCards = boardIssues
      .filter((i) => i.status === targetStatusKey)
      .sort((a, b) => a.boardOrder - b.boardOrder);

    let newOrderedIds: string[] = [];

    if (sourceStatusKey === targetStatusKey) {
      const oldIdx = targetColumnCards.findIndex(
        (i) => i.id === draggedIssue.id
      );
      const newIdx = targetColumnCards.findIndex(
        (i) => i.id === String(over.id)
      );
      if (oldIdx === -1 || newIdx === -1 || oldIdx === newIdx) return;

      const reordered = arrayMove(targetColumnCards, oldIdx, newIdx);
      newOrderedIds = reordered.map((i) => i.id);

      // Optimistically update boardOrder
      setBoardIssues((prev) =>
        prev.map((item) => {
          const idx = newOrderedIds.indexOf(item.id);
          return idx !== -1 ? { ...item, boardOrder: idx } : item;
        })
      );
    } else {
      const withoutDragged = targetColumnCards.filter(
        (i) => i.id !== draggedIssue.id
      );
      const overIdx = withoutDragged.findIndex((i) => i.id === String(over.id));
      const insertIdx = overIdx >= 0 ? overIdx : withoutDragged.length;
      const updatedTargetCards = [
        ...withoutDragged.slice(0, insertIdx),
        { ...draggedIssue, status: targetStatusKey },
        ...withoutDragged.slice(insertIdx),
      ];
      newOrderedIds = updatedTargetCards.map((i) => i.id);

      // Optimistically move card to new column
      const snapshot = boardIssues;
      setBoardIssues((prev) =>
        prev.map((item) => {
          if (item.id === draggedIssue.id) {
            return {
              ...item,
              status: targetStatusKey!,
              boardOrder: newOrderedIds.indexOf(item.id),
            };
          }
          const idx = newOrderedIds.indexOf(item.id);
          return idx !== -1 ? { ...item, boardOrder: idx } : item;
        })
      );

      const res = await moveKanbanCardAction({
        issueId: draggedIssue.id,
        targetStatusKey,
        orderedIssueIds: newOrderedIds,
      });

      if (!res.success) {
        // Revert optimistic update
        setBoardIssues(snapshot);

        // If the transition requires user input (e.g., Resolution or Comment), open TransitionModal
        if (res.data?.requiresTransitionModal && res.data.transitionId) {
          const matchedTransition = workflowTransitions.find(
            (t) => t.id === res.data?.transitionId
          );
          if (matchedTransition) {
            setPendingTransition({
              issue: draggedIssue,
              transition: matchedTransition,
            });
            return;
          }
        }

        toast.error(res.error || "Could not move issue.");
        return;
      }

      toast.success(res.message || `Moved ${draggedIssue.key}`);
      router.refresh();
      return;
    }

    // Same-column reorder persistence
    const res = await moveKanbanCardAction({
      issueId: draggedIssue.id,
      targetStatusKey,
      orderedIssueIds: newOrderedIds,
    });
    if (!res.success) {
      toast.error(res.error || "Failed to reorder card.");
    }
    router.refresh();
  };

  const handleOpenWipModal = (col: KanbanStatusColumn) => {
    setEditingWipCol(col);
    setWipInputValue(col.wipLimit !== null ? String(col.wipLimit) : "");
  };

  const handleSaveWipLimit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingWipCol) return;

    setSavingWip(true);
    const parsedLimit =
      wipInputValue.trim() === "" ? null : Number(wipInputValue);
    const res = await updateColumnWipLimitAction({
      statusId: editingWipCol.id,
      wipLimit: parsedLimit,
    });
    setSavingWip(false);

    if (!res.success) {
      toast.error(res.error || "Failed to update WIP limit.");
      return;
    }

    toast.success(res.message);
    setEditingWipCol(null);
    router.refresh();
  };

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    onlyMyIssues ||
    onlyActiveSprint ||
    onlyHighPriority ||
    onlyBugs ||
    onlyUnassigned ||
    assigneeFilter !== "ALL" ||
    epicFilter !== "ALL";

  const clearAllFilters = () => {
    setSearchQuery("");
    setOnlyMyIssues(false);
    setOnlyActiveSprint(false);
    setOnlyHighPriority(false);
    setOnlyBugs(false);
    setOnlyUnassigned(false);
    setAssigneeFilter("ALL");
    setEpicFilter("ALL");
  };

  return (
    <div className="space-y-4">
      {/* Board Controls: Search, Quick Filters, and Swimlanes */}
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Search + Quick Filter Pills */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-60">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder="Filter board cards..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-8 pl-8 text-xs"
              />
            </div>

            <Button
              type="button"
              size="sm"
              variant={onlyMyIssues ? "default" : "outline"}
              className="h-8 text-xs"
              onClick={() => setOnlyMyIssues((v) => !v)}
            >
              <User className="mr-1.5 h-3.5 w-3.5" />
              Only My Issues
            </Button>

            {activeSprint && (
              <Button
                type="button"
                size="sm"
                variant={onlyActiveSprint ? "default" : "outline"}
                className="h-8 text-xs"
                onClick={() => setOnlyActiveSprint((v) => !v)}
              >
                Active Sprint ({activeSprint.name})
              </Button>
            )}

            <Button
              type="button"
              size="sm"
              variant={onlyHighPriority ? "default" : "outline"}
              className="h-8 text-xs"
              onClick={() => setOnlyHighPriority((v) => !v)}
            >
              High Priority
            </Button>

            <Button
              type="button"
              size="sm"
              variant={onlyBugs ? "default" : "outline"}
              className="h-8 text-xs"
              onClick={() => setOnlyBugs((v) => !v)}
            >
              Bugs Only
            </Button>

            <Button
              type="button"
              size="sm"
              variant={onlyUnassigned ? "default" : "outline"}
              className="h-8 text-xs"
              onClick={() => setOnlyUnassigned((v) => !v)}
            >
              Unassigned
            </Button>

            {hasActiveFilters && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-8 text-xs text-muted-foreground"
                onClick={clearAllFilters}
              >
                <FilterX className="mr-1 h-3.5 w-3.5" />
                Clear ({filteredIssues.length}/{boardIssues.length})
              </Button>
            )}
          </div>

          {/* Swimlanes + Dropdown Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-xs font-medium text-muted-foreground">
                Swimlanes:
              </span>
              <select
                aria-label="Swimlane grouping"
                value={swimlaneMode}
                onChange={(e) =>
                  setSwimlaneMode(e.target.value as SwimlaneMode)
                }
                className="h-8 rounded-md border border-input bg-background px-2.5 text-xs font-medium"
              >
                <option value="NONE">None (Columns Only)</option>
                <option value="ASSIGNEE">By Assignee</option>
                <option value="EPIC">By Epic</option>
              </select>
            </div>

            <select
              aria-label="Filter board by Assignee"
              value={assigneeFilter}
              onChange={(e) => setAssigneeFilter(e.target.value)}
              className="h-8 rounded-md border border-input bg-background px-2.5 text-xs font-medium"
            >
              <option value="ALL">All Assignees</option>
              {members.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter board by Epic"
              value={epicFilter}
              onChange={(e) => setEpicFilter(e.target.value)}
              className="h-8 rounded-md border border-input bg-background px-2.5 text-xs font-medium"
            >
              <option value="ALL">All Epics</option>
              {epics.map((ep) => (
                <option key={ep.id} value={ep.id}>
                  {ep.key}: {ep.summary}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Kanban Board Canvas */}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        {swimlaneMode === "NONE" ? (
          <div className="flex gap-4 overflow-x-auto pb-4">
            {workflowStatuses.map((col) => {
              const colCards = filteredIssues.filter(
                (i) => i.status === col.key
              );
              return (
                <DroppableColumnContainer
                  key={col.key}
                  droppableId={`col::${col.key}`}
                  statusCol={col}
                  cards={colCards}
                  totalColumnCount={columnCounts[col.key] || 0}
                  orgSlug={orgSlug}
                  projectKey={projectKey}
                  canDrag={canUpdateIssue}
                  canManageBoard={canManageBoard}
                  canCreateIssue={canCreateIssue}
                  onEditWipLimit={handleOpenWipModal}
                  onQuickCreate={(stKey) => onOpenCreateModal(stKey)}
                />
              );
            })}
          </div>
        ) : (
          /* Swimlanes Mode (By Assignee or By Epic) */
          <div className="space-y-4">
            {/* Sticky Column Headers Row */}
            <div className="flex gap-4 overflow-x-auto rounded-xl border bg-card p-3 shadow-sm">
              {workflowStatuses.map((col) => {
                const count = columnCounts[col.key] || 0;
                const wipExceeded =
                  col.wipLimit !== null && count > col.wipLimit;
                return (
                  <div
                    key={col.key}
                    className="flex min-w-[290px] max-w-[320px] flex-1 items-center justify-between px-2"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${
                          COLUMN_DOT_COLORS[col.color] || "bg-slate-500"
                        }`}
                      />
                      <span className="text-xs font-bold uppercase tracking-wider">
                        {col.name}
                      </span>
                      <Badge
                        variant={wipExceeded ? "destructive" : "secondary"}
                        className="px-1.5 py-0 font-mono text-[11px]"
                      >
                        {col.wipLimit !== null
                          ? `${count} / ${col.wipLimit}`
                          : count}
                      </Badge>
                    </div>
                    {canManageBoard && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6"
                        onClick={() => handleOpenWipModal(col)}
                      >
                        <Settings2 className="h-3.5 w-3.5 text-muted-foreground" />
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>

            {swimlanes.map((lane) => {
              const isCollapsed = !!collapsedLanes[lane.id];
              return (
                <div
                  key={lane.id}
                  className="rounded-xl border bg-card/60 p-3 shadow-sm"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedLanes((prev) => ({
                        ...prev,
                        [lane.id]: !prev[lane.id],
                      }))
                    }
                    className="flex w-full items-center justify-between text-left"
                  >
                    <div className="flex items-center gap-2">
                      {isCollapsed ? (
                        <ChevronRight className="h-4 w-4 text-muted-foreground" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-muted-foreground" />
                      )}
                      <span className="text-sm font-bold">{lane.title}</span>
                      <Badge variant="outline" className="text-[11px]">
                        {lane.subtitle}
                      </Badge>
                    </div>
                  </button>

                  {!isCollapsed && (
                    <div className="mt-3 flex gap-4 overflow-x-auto pb-2">
                      {workflowStatuses.map((col) => {
                        const laneColCards = lane.items.filter(
                          (i) => i.status === col.key
                        );
                        return (
                          <DroppableColumnContainer
                            key={`${lane.id}-${col.key}`}
                            droppableId={`col::${col.key}::${lane.id}`}
                            statusCol={col}
                            cards={laneColCards}
                            totalColumnCount={columnCounts[col.key] || 0}
                            orgSlug={orgSlug}
                            projectKey={projectKey}
                            canDrag={canUpdateIssue}
                            canManageBoard={canManageBoard}
                            canCreateIssue={canCreateIssue}
                            showColumnHeader={false}
                            onEditWipLimit={handleOpenWipModal}
                            onQuickCreate={(stKey) => onOpenCreateModal(stKey)}
                          />
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <DragOverlay>
          {activeCard ? (
            <div className="w-[290px] rotate-2 rounded-lg border-2 border-primary bg-card p-3 shadow-xl">
              <div className="mb-1 flex items-center justify-between">
                <span className="font-mono text-xs font-bold text-primary">
                  {activeCard.key}
                </span>
                <IssuePriorityBadge priority={activeCard.priority} />
              </div>
              <p className="line-clamp-2 text-xs font-medium">
                {activeCard.summary}
              </p>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {/* Column WIP Limit Dialog */}
      <Dialog
        open={!!editingWipCol}
        onOpenChange={(open) => !open && setEditingWipCol(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              Column WIP Limit — {editingWipCol?.name}
            </DialogTitle>
            <DialogDescription>
              Set a maximum Work In Progress (WIP) limit for this Kanban column.
              When the number of cards exceeds this limit, the column highlights
              in red.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveWipLimit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="wip-limit-input">
                Max Issues Allowed (Leave blank for no limit)
              </Label>
              <Input
                id="wip-limit-input"
                type="number"
                min={1}
                max={200}
                placeholder="e.g. 5"
                value={wipInputValue}
                onChange={(e) => setWipInputValue(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingWipCol(null)}
              >
                Cancel
              </Button>
              {editingWipCol?.wipLimit !== null && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setWipInputValue("")}
                >
                  Clear Limit
                </Button>
              )}
              <Button type="submit" disabled={savingWip}>
                {savingWip ? "Saving..." : "Save WIP Limit"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Transition Modal if dragging across columns requires input fields */}
      {pendingTransition && (
        <TransitionModal
          open={!!pendingTransition}
          onOpenChange={(open) => !open && setPendingTransition(null)}
          transition={pendingTransition.transition}
          issue={{
            id: pendingTransition.issue.id,
            key: pendingTransition.issue.key,
            status: pendingTransition.issue.status,
            assigneeId: pendingTransition.issue.assigneeId,
            resolution: pendingTransition.issue.resolution,
            storyPoints: pendingTransition.issue.storyPoints,
            dueDate: pendingTransition.issue.dueDate
              ? pendingTransition.issue.dueDate.slice(0, 10)
              : "",
            fixVersion: pendingTransition.issue.fixVersion,
            description: pendingTransition.issue.description,
          }}
          members={members}
          availableVersions={[]}
        />
      )}
    </div>
  );
}

