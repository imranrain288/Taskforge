"use client";

import * as React from "react";
import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Calendar as CalendarIcon,
  Flag,
} from "lucide-react";
import { IssueType, StatusCategory } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { IssueTypeBadge, IssuePriorityBadge } from "@/components/issues/issue-badges";
import type {
  KanbanStatusColumn,
  ProjectSprintItem,
} from "./kanban-board-view";
import type { ProjectIssueListItem } from "@/app/(dashboard)/[orgSlug]/projects/[projectKey]/project-issues-client";

interface CalendarViewProps {
  orgSlug: string;
  projectKey: string;
  canCreateIssue: boolean;
  workflowStatuses: KanbanStatusColumn[];
  sprints: ProjectSprintItem[];
  members: { userId: string; name: string; email: string }[];
  issues: ProjectIssueListItem[];
  onCreateIssueOnDate: (isoDate: string) => void;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function toIsoDateString(year: number, month: number, day: number): string {
  const m = String(month + 1).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  return `${year}-${m}-${d}`;
}

export function CalendarView({
  orgSlug,
  projectKey,
  canCreateIssue,
  workflowStatuses,
  sprints,
  members,
  issues,
  onCreateIssueOnDate,
}: CalendarViewProps) {
  const today = new Date();
  const todayIso = toIsoDateString(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  );

  const [currentYear, setCurrentYear] = React.useState(today.getFullYear());
  const [currentMonth, setCurrentMonth] = React.useState(today.getMonth());
  const [typeFilter, setTypeFilter] = React.useState<string>("ALL");
  const [assigneeFilter, setAssigneeFilter] = React.useState<string>("ALL");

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

  const filteredIssues = React.useMemo(() => {
    return issues.filter((issue) => {
      if (typeFilter !== "ALL" && issue.type !== typeFilter) return false;
      if (assigneeFilter !== "ALL" && issue.assigneeId !== assigneeFilter) {
        return false;
      }
      return true;
    });
  }, [issues, typeFilter, assigneeFilter]);

  const issuesByDate = React.useMemo(() => {
    const map: Record<string, ProjectIssueListItem[]> = {};
    for (const issue of filteredIssues) {
      if (issue.dueDate) {
        const dateKey = issue.dueDate.slice(0, 10);
        if (!map[dateKey]) map[dateKey] = [];
        map[dateKey].push(issue);
      }
    }
    return map;
  }, [filteredIssues]);

  const sprintMarkersByDate = React.useMemo(() => {
    const map: Record<string, { label: string; kind: "START" | "END" }[]> = {};
    for (const sp of sprints) {
      if (sp.startDate) {
        const k = sp.startDate.slice(0, 10);
        if (!map[k]) map[k] = [];
        map[k].push({ label: `${sp.name} Starts`, kind: "START" });
      }
      if (sp.endDate) {
        const k = sp.endDate.slice(0, 10);
        if (!map[k]) map[k] = [];
        map[k].push({ label: `${sp.name} Ends`, kind: "END" });
      }
    }
    return map;
  }, [sprints]);

  const calendarCells = React.useMemo(() => {
    const firstDayOfMonth = new Date(currentYear, currentMonth, 1).getDay();
    const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
    const daysInPrevMonth = new Date(currentYear, currentMonth, 0).getDate();

    const cells: {
      isoDate: string;
      dayNumber: number;
      inCurrentMonth: boolean;
    }[] = [];

    // Leading days from previous month
    for (let i = firstDayOfMonth - 1; i >= 0; i--) {
      const d = daysInPrevMonth - i;
      const prevDate = new Date(currentYear, currentMonth - 1, d);
      cells.push({
        isoDate: toIsoDateString(
          prevDate.getFullYear(),
          prevDate.getMonth(),
          prevDate.getDate()
        ),
        dayNumber: d,
        inCurrentMonth: false,
      });
    }

    // Current month days
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        isoDate: toIsoDateString(currentYear, currentMonth, d),
        dayNumber: d,
        inCurrentMonth: true,
      });
    }

    // Trailing days to complete 6 rows (42 cells) or 5 rows (35 cells)
    const totalNeeded = cells.length > 35 ? 42 : 35;
    let nextDay = 1;
    while (cells.length < totalNeeded) {
      const nextDate = new Date(currentYear, currentMonth + 1, nextDay);
      cells.push({
        isoDate: toIsoDateString(
          nextDate.getFullYear(),
          nextDate.getMonth(),
          nextDate.getDate()
        ),
        dayNumber: nextDay,
        inCurrentMonth: false,
      });
      nextDay++;
    }

    return cells;
  }, [currentYear, currentMonth]);

  const goPrevMonth = () => {
    if (currentMonth === 0) {
      setCurrentYear((y) => y - 1);
      setCurrentMonth(11);
    } else {
      setCurrentMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (currentMonth === 11) {
      setCurrentYear((y) => y + 1);
      setCurrentMonth(0);
    } else {
      setCurrentMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    const now = new Date();
    setCurrentYear(now.getFullYear());
    setCurrentMonth(now.getMonth());
  };

  const monthTitle = new Date(currentYear, currentMonth, 1).toLocaleDateString(
    "en-US",
    {
      month: "long",
      year: "numeric",
    }
  );

  const unscheduledIssues = filteredIssues.filter((i) => !i.dueDate);

  return (
    <div className="space-y-4">
      {/* Calendar Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-8 w-8"
              onClick={goPrevMonth}
              aria-label="Previous month"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              onClick={goToday}
            >
              Today
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-8 w-8"
              onClick={goNextMonth}
              aria-label="Next month"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
          <h2 className="text-lg font-bold tracking-tight">{monthTitle}</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter calendar by Issue Type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="h-8 rounded-md border border-input bg-background px-2.5 text-xs font-medium"
          >
            <option value="ALL">All Issue Types</option>
            <option value={IssueType.EPIC}>Epic</option>
            <option value={IssueType.STORY}>Story</option>
            <option value={IssueType.TASK}>Task</option>
            <option value={IssueType.BUG}>Bug</option>
            <option value={IssueType.SUBTASK}>Sub-task</option>
          </select>

          <select
            aria-label="Filter calendar by Assignee"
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
        </div>
      </div>

      {/* Monthly Calendar Grid */}
      <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
        <div className="grid grid-cols-7 border-b bg-muted/40 text-center text-xs font-bold uppercase tracking-wider text-muted-foreground">
          {WEEKDAYS.map((day) => (
            <div key={day} className="border-r py-2.5 last:border-r-0">
              {day}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 divide-x divide-y">
          {calendarCells.map((cell) => {
            const dayIssues = issuesByDate[cell.isoDate] || [];
            const daySprints = sprintMarkersByDate[cell.isoDate] || [];
            const isToday = cell.isoDate === todayIso;

            return (
              <div
                key={cell.isoDate}
                className={`group flex min-h-[125px] flex-col p-2 transition-colors ${
                  cell.inCurrentMonth
                    ? "bg-card hover:bg-muted/15"
                    : "bg-muted/20 text-muted-foreground/60"
                }`}
              >
                <div className="mb-1.5 flex items-center justify-between">
                  <span
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                      isToday
                        ? "bg-primary text-primary-foreground"
                        : "text-foreground"
                    }`}
                  >
                    {cell.dayNumber}
                  </span>

                  {canCreateIssue && (
                    <button
                      type="button"
                      onClick={() => onCreateIssueOnDate(cell.isoDate)}
                      title={`Create issue due on ${cell.isoDate}`}
                      className="rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-foreground group-hover:opacity-100"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex flex-1 flex-col gap-1 overflow-y-auto">
                  {daySprints.map((spMarker, idx) => (
                    <div
                      key={idx}
                      className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        spMarker.kind === "START"
                          ? "bg-blue-500/15 text-blue-700 dark:text-blue-300"
                          : "bg-purple-500/15 text-purple-700 dark:text-purple-300"
                      }`}
                    >
                      <Flag className="h-2.5 w-2.5 shrink-0" />
                      <span className="truncate">{spMarker.label}</span>
                    </div>
                  ))}

                  {dayIssues.map((issue) => {
                    const isDone =
                      statusMap[issue.status]?.category ===
                        StatusCategory.DONE || issue.status === "DONE";
                    const isOverdue = !isDone && cell.isoDate < todayIso;

                    return (
                      <Link
                        key={issue.id}
                        href={`/${orgSlug}/projects/${projectKey}/issues/${issue.key}`}
                        className={`flex items-center justify-between gap-1 rounded border px-1.5 py-1 text-[11px] transition-colors ${
                          isDone
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 line-through dark:text-emerald-300"
                            : isOverdue
                              ? "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300"
                              : "bg-background hover:border-primary/50"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-1">
                          <IssueTypeBadge type={issue.type} showLabel={false} />
                          <span className="shrink-0 font-mono text-[10px] font-bold text-primary">
                            {issue.key}
                          </span>
                          <span className="truncate">{issue.summary}</span>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Unscheduled Issues Footer */}
      {unscheduledIssues.length > 0 && (
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <div className="mb-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarIcon className="h-4 w-4 text-muted-foreground" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Issues Without Due Date ({unscheduledIssues.length})
              </h3>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {unscheduledIssues.slice(0, 18).map((issue) => (
              <Link
                key={issue.id}
                href={`/${orgSlug}/projects/${projectKey}/issues/${issue.key}`}
                className="inline-flex items-center gap-1.5 rounded-lg border bg-muted/30 px-2.5 py-1 text-xs hover:border-primary/40 hover:bg-muted"
              >
                <IssueTypeBadge type={issue.type} showLabel={false} />
                <span className="font-mono font-bold text-primary">
                  {issue.key}
                </span>
                <span className="max-w-[180px] truncate">{issue.summary}</span>
                <IssuePriorityBadge priority={issue.priority} />
              </Link>
            ))}
            {unscheduledIssues.length > 18 && (
              <Badge variant="outline" className="text-xs">
                +{unscheduledIssues.length - 18} more
              </Badge>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

