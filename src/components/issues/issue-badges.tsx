import * as React from "react";
import {
  Zap,
  Bookmark,
  CheckSquare,
  Bug,
  GitBranch,
  ArrowUp,
  ArrowDown,
  Minus,
  ChevronsUp,
  ChevronsDown,
  CheckCircle2,
  Ban,
  CopyCheck,
} from "lucide-react";
import { IssueType, IssuePriority, IssueResolution } from "@prisma/client";
import { cn } from "@/lib/utils";

export function IssueTypeBadge({
  type,
  showLabel = true,
  className,
}: {
  type: IssueType;
  showLabel?: boolean;
  className?: string;
}) {
  const config: Record<
    IssueType,
    { label: string; icon: React.ElementType; color: string }
  > = {
    EPIC: {
      label: "Epic",
      icon: Zap,
      color:
        "bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30",
    },
    STORY: {
      label: "Story",
      icon: Bookmark,
      color:
        "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
    },
    TASK: {
      label: "Task",
      icon: CheckSquare,
      color:
        "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30",
    },
    BUG: {
      label: "Bug",
      icon: Bug,
      color: "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30",
    },
    SUBTASK: {
      label: "Sub-task",
      icon: GitBranch,
      color:
        "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30",
    },
  };

  const item = config[type] || config.TASK;
  const Icon = item.icon;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium",
        item.color,
        className
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      {showLabel && <span>{item.label}</span>}
    </span>
  );
}

export function IssuePriorityBadge({
  priority,
  className,
}: {
  priority: IssuePriority;
  className?: string;
}) {
  const config: Record<
    IssuePriority,
    { label: string; icon: React.ElementType; color: string }
  > = {
    HIGHEST: {
      label: "Highest",
      icon: ChevronsUp,
      color: "text-red-600 dark:text-red-400 bg-red-500/10 border-red-500/25",
    },
    HIGH: {
      label: "High",
      icon: ArrowUp,
      color:
        "text-orange-600 dark:text-orange-400 bg-orange-500/10 border-orange-500/25",
    },
    MEDIUM: {
      label: "Medium",
      icon: Minus,
      color:
        "text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/25",
    },
    LOW: {
      label: "Low",
      icon: ArrowDown,
      color:
        "text-blue-600 dark:text-blue-400 bg-blue-500/10 border-blue-500/25",
    },
    LOWEST: {
      label: "Lowest",
      icon: ChevronsDown,
      color:
        "text-slate-600 dark:text-slate-400 bg-slate-500/10 border-slate-500/25",
    },
  };

  const item = config[priority] || config.MEDIUM;
  const Icon = item.icon;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium",
        item.color,
        className
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span>{item.label}</span>
    </span>
  );
}

const COLOR_STYLES: Record<string, string> = {
  slate:
    "bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30",
  blue: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30",
  amber:
    "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
  purple:
    "bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30",
  emerald:
    "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  rose: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30",
};

export function IssueStatusBadge({
  status,
  customLabel,
  customColor,
  className,
}: {
  status: string;
  customLabel?: string;
  customColor?: string;
  className?: string;
}) {
  const defaultMap: Record<string, { label: string; colorKey: string }> = {
    TODO: { label: "To Do", colorKey: "slate" },
    IN_PROGRESS: { label: "In Progress", colorKey: "blue" },
    IN_REVIEW: { label: "In Review", colorKey: "amber" },
    DONE: { label: "Done", colorKey: "emerald" },
  };

  const fallback = defaultMap[status];
  const label =
    customLabel || fallback?.label || status.replace(/_/g, " ");
  const colorClass =
    COLOR_STYLES[customColor || fallback?.colorKey || "slate"] ||
    COLOR_STYLES.slate;

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold",
        colorClass,
        className
      )}
    >
      {label}
    </span>
  );
}

export function IssueResolutionBadge({
  resolution,
  className,
}: {
  resolution: IssueResolution | null | undefined;
  className?: string;
}) {
  if (!resolution) return null;

  const config: Record<
    IssueResolution,
    { label: string; icon: React.ElementType; color: string }
  > = {
    DONE: {
      label: "Done",
      icon: CheckCircle2,
      color:
        "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
    },
    WONT_DO: {
      label: "Won't Do",
      icon: Ban,
      color:
        "bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30",
    },
    DUPLICATE: {
      label: "Duplicate",
      icon: CopyCheck,
      color:
        "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
    },
  };

  const item = config[resolution];
  const Icon = item.icon;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium",
        item.color,
        className
      )}
    >
      <Icon className="h-3 w-3 shrink-0" />
      <span>Resolved: {item.label}</span>
    </span>
  );
}
