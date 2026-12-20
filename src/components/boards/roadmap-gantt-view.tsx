"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  ChevronRight,
  Calendar,
  Plus,
  Zap,
  Clock,
} from "lucide-react";
import { IssueType, StatusCategory } from "@prisma/client";
import { toast } from "sonner";
import { updateRoadmapDatesAction } from "@/actions/sprint.actions";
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
  IssueStatusBadge,
  IssuePriorityBadge,
} from "@/components/issues/issue-badges";
import type { KanbanStatusColumn } from "./kanban-board-view";
import type { ProjectIssueListItem } from "@/app/(dashboard)/[orgSlug]/projects/[projectKey]/project-issues-client";

interface RoadmapGanttViewProps {
  orgSlug: string;
  projectKey: string;
  canUpdateIssue: boolean;
  canCreateIssue: boolean;
  workflowStatuses: KanbanStatusColumn[];
  issues: ProjectIssueListItem[];
  onOpenCreateEpic: () => void;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * MS_PER_DAY);
}

function diffInDays(a: Date, b: Date): number {
  return Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / MS_PER_DAY);
}

export function RoadmapGanttView({
  orgSlug,
  projectKey,
  canUpdateIssue,
  canCreateIssue,
  workflowStatuses,
  issues,
  onOpenCreateEpic,
}: RoadmapGanttViewProps) {
  const router = useRouter();

  const [expandedEpics, setExpandedEpics] = React.useState<
    Record<string, boolean>
  >(() => {
    const initial: Record<string, boolean> = {};
    for (const i of issues) {
      if (i.type === IssueType.EPIC) initial[i.id] = true;
    }
    return initial;
  });

  const [schedulingIssue, setSchedulingIssue] =
    React.useState<ProjectIssueListItem | null>(null);
  const [schedStart, setSchedStart] = React.useState("");
  const [schedDue, setSchedDue] = React.useState("");
  const [savingSchedule, setSavingSchedule] = React.useState(false);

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

  const epics = React.useMemo(
    () => issues.filter((i) => i.type === IssueType.EPIC),
    [issues]
  );

  // Determine overall Gantt timeline window (default 90-day window centered around today and scheduled dates)
  const timelineWindow = React.useMemo(() => {
    const today = startOfDay(new Date());
    let minDate = addDays(today, -14);
    let maxDate = addDays(today, 70);

    for (const item of issues) {
      if (item.startDate) {
        const s = startOfDay(new Date(item.startDate));
        if (s < minDate) minDate = addDays(s, -7);
      }
      if (item.dueDate) {
        const e = startOfDay(new Date(item.dueDate));
        if (e > maxDate) maxDate = addDays(e, 14);
      }
    }

    const totalDays = Math.max(45, diffInDays(minDate, maxDate));
    const weeks: { label: string; start: Date }[] = [];
    for (let offset = 0; offset < totalDays; offset += 7) {
      const wDate = addDays(minDate, offset);
      weeks.push({
        start: wDate,
        label: wDate.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
        }),
      });
    }

    const todayOffsetPct = Math.max(
      0,
      Math.min(100, (diffInDays(minDate, today) / totalDays) * 100)
    );

    return {
      minDate,
      maxDate,
      totalDays,
      weeks,
      todayOffsetPct,
    };
  }, [issues]);

  const resolveIssueBarRange = (
    item: ProjectIssueListItem,
    children: ProjectIssueListItem[] = []
  ) => {
    let start = item.startDate ? startOfDay(new Date(item.startDate)) : null;
    let end = item.dueDate ? startOfDay(new Date(item.dueDate)) : null;

    // If an Epic has no explicit start/due dates, infer from its children if available
    if ((!start || !end) && children.length > 0) {
      for (const ch of children) {
        if (ch.startDate) {
          const cs = startOfDay(new Date(ch.startDate));
          if (!start || cs < start) start = cs;
        }
        if (ch.dueDate) {
          const ce = startOfDay(new Date(ch.dueDate));
          if (!end || ce > end) end = ce;
        }
      }
    }

    const isUnscheduled = !start && !end;
    if (!start && end) {
      start = addDays(end, -14);
    } else if (start && !end) {
      end = addDays(start, 14);
    } else if (!start && !end) {
      const created = startOfDay(new Date(item.createdAt));
      start = created;
      end = addDays(created, 21);
    }

    const startOffsetDays = Math.max(
      0,
      diffInDays(timelineWindow.minDate, start!)
    );
    const durationDays = Math.max(2, diffInDays(start!, end!) + 1);

    const leftPct = Math.min(
      96,
      Math.max(0, (startOffsetDays / timelineWindow.totalDays) * 100)
    );
    const widthPct = Math.min(
      100 - leftPct,
      Math.max(3, (durationDays / timelineWindow.totalDays) * 100)
    );

    return {
      start: start!,
      end: end!,
      leftPct,
      widthPct,
      isUnscheduled,
    };
  };

  const openScheduleModal = (item: ProjectIssueListItem) => {
    setSchedulingIssue(item);
    setSchedStart(item.startDate ? item.startDate.slice(0, 10) : "");
    setSchedDue(item.dueDate ? item.dueDate.slice(0, 10) : "");
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedulingIssue) return;

    setSavingSchedule(true);
    const res = await updateRoadmapDatesAction({
      issueId: schedulingIssue.id,
      startDate: schedStart || null,
      dueDate: schedDue || null,
    });
    setSavingSchedule(false);

    if (!res.success) {
      toast.error(res.error || "Failed to update schedule.");
      return;
    }

    toast.success(res.message);
    setSchedulingIssue(null);
    router.refresh();
  };

  return (
    <div className="space-y-4">
      {/* Roadmap Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4 shadow-sm">
        <div>
          <h2 className="text-base font-bold">
            Epic Roadmap & Gantt Timeline
          </h2>
          <p className="text-xs text-muted-foreground">
            Track Epic timelines, completion progress, and child issue schedules
            across weeks. Click <strong>Schedule</strong> on any row to adjust
            start and due dates.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {canCreateIssue && (
            <Button type="button" size="sm" onClick={onOpenCreateEpic}>
              <Plus className="mr-1.5 h-4 w-4" />
              Create Issue / Epic
            </Button>
          )}
        </div>
      </div>

      {epics.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border bg-card py-14 text-center shadow-sm">
          <Zap className="mb-2 h-8 w-8 text-purple-500" />
          <p className="text-sm font-semibold">No Epics on the Roadmap yet</p>
          <p className="mb-4 max-w-md text-xs text-muted-foreground">
            Create an issue with type <strong>Epic</strong> and set its Start
            Date and Due Date to visualize your project timeline on the Gantt
            chart.
          </p>
          {canCreateIssue && (
            <Button size="sm" onClick={onOpenCreateEpic}>
              <Plus className="mr-1.5 h-4 w-4" />
              Create First Epic
            </Button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
          <div className="min-w-[920px]">
            {/* Timeline Header Row */}
            <div className="grid grid-cols-12 border-b bg-muted/40 text-xs font-semibold text-muted-foreground">
              <div className="col-span-5 border-r px-4 py-3">
                Epic / Child Issues & Progress
              </div>
              <div className="relative col-span-7 flex items-center">
                {timelineWindow.weeks.map((wk, i) => (
                  <div
                    key={i}
                    className="flex-1 border-r px-2 py-3 text-center text-[11px] last:border-r-0"
                  >
                    {wk.label}
                  </div>
                ))}
              </div>
            </div>

            {/* Epic Rows + Child Rows */}
            <div className="divide-y">
              {epics.map((epic) => {
                const children = issues.filter((i) => i.epicId === epic.id);
                const doneChildren = children.filter(
                  (c) =>
                    statusMap[c.status]?.category === StatusCategory.DONE ||
                    c.status === "DONE"
                );
                const progressPct =
                  children.length > 0
                    ? Math.round((doneChildren.length / children.length) * 100)
                    : statusMap[epic.status]?.category === StatusCategory.DONE
                      ? 100
                      : 0;

                const bar = resolveIssueBarRange(epic, children);
                const isExpanded = !!expandedEpics[epic.id];
                const epicStMeta = statusMap[epic.status];

                return (
                  <React.Fragment key={epic.id}>
                    {/* Epic Parent Row */}
                    <div className="grid grid-cols-12 items-center bg-card transition-colors hover:bg-muted/20">
                      <div className="col-span-5 flex flex-col gap-1.5 border-r px-4 py-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedEpics((prev) => ({
                                  ...prev,
                                  [epic.id]: !prev[epic.id],
                                }))
                              }
                              className="rounded p-0.5 hover:bg-muted"
                            >
                              {isExpanded ? (
                                <ChevronDown className="h-4 w-4 text-muted-foreground" />
                              ) : (
                                <ChevronRight className="h-4 w-4 text-muted-foreground" />
                              )}
                            </button>
                            <IssueTypeBadge
                              type={IssueType.EPIC}
                              showLabel={false}
                            />
                            <Link
                              href={`/${orgSlug}/projects/${projectKey}/issues/${epic.key}`}
                              className="shrink-0 font-mono text-xs font-bold text-primary hover:underline"
                            >
                              {epic.key}
                            </Link>
                            <Link
                              href={`/${orgSlug}/projects/${projectKey}/issues/${epic.key}`}
                              className="truncate text-sm font-semibold text-foreground hover:text-primary"
                            >
                              {epic.summary}
                            </Link>
                          </div>

                          {canUpdateIssue && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-6 px-2 text-[11px]"
                              onClick={() => openScheduleModal(epic)}
                            >
                              <Calendar className="mr-1 h-3 w-3" />
                              Schedule
                            </Button>
                          )}
                        </div>

                        {/* Progress Bar + Meta */}
                        <div className="flex items-center gap-3 pl-6">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                            <div
                              className="h-full rounded-full bg-purple-600 transition-all"
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                          <span className="shrink-0 font-mono text-[11px] font-semibold text-muted-foreground">
                            {doneChildren.length}/{children.length} done (
                            {progressPct}%)
                          </span>
                          <IssueStatusBadge
                            status={epic.status}
                            customLabel={epicStMeta?.name}
                            customColor={epicStMeta?.color}
                          />
                        </div>
                      </div>

                      {/* Gantt Bar Cell */}
                      <div className="relative col-span-7 h-16 px-2">
                        {/* Today vertical marker */}
                        <div
                          title="Today"
                          className="pointer-events-none absolute bottom-0 top-0 z-10 w-0.5 bg-rose-500/70"
                          style={{ left: `${timelineWindow.todayOffsetPct}%` }}
                        />

                        {/* Epic Gantt Bar */}
                        <div
                          onClick={() =>
                            canUpdateIssue && openScheduleModal(epic)
                          }
                          title={`${epic.key}: ${bar.start.toISOString().slice(0, 10)} → ${bar.end.toISOString().slice(0, 10)} (${progressPct}% complete)`}
                          className={`group absolute top-4 flex h-8 cursor-pointer items-center overflow-hidden rounded-lg border px-2.5 text-xs font-semibold shadow-sm transition-transform hover:scale-[1.01] ${
                            bar.isUnscheduled
                              ? "border-dashed border-purple-500/60 bg-purple-500/15 text-purple-900 dark:text-purple-200"
                              : "border-purple-600 bg-purple-600/20 text-purple-950 dark:text-purple-100"
                          }`}
                          style={{
                            left: `${bar.leftPct}%`,
                            width: `${bar.widthPct}%`,
                          }}
                        >
                          <div
                            className="pointer-events-none absolute inset-y-0 left-0 bg-purple-600/35"
                            style={{ width: `${progressPct}%` }}
                          />
                          <span className="relative z-10 truncate text-[11px]">
                            {epic.key} ({progressPct}%) •{" "}
                            {bar.start.toISOString().slice(5, 10)} →{" "}
                            {bar.end.toISOString().slice(5, 10)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Expanded Child Issues under this Epic */}
                    {isExpanded &&
                      children.map((child) => {
                        const childBar = resolveIssueBarRange(child);
                        const childStMeta = statusMap[child.status];
                        const isChildDone =
                          childStMeta?.category === StatusCategory.DONE ||
                          child.status === "DONE";

                        return (
                          <div
                            key={child.id}
                            className="grid grid-cols-12 items-center bg-muted/10 text-xs transition-colors hover:bg-muted/25"
                          >
                            <div className="col-span-5 flex items-center justify-between gap-2 border-r py-2.5 pl-10 pr-4">
                              <div className="flex min-w-0 items-center gap-2">
                                <IssueTypeBadge
                                  type={child.type}
                                  showLabel={false}
                                />
                                <Link
                                  href={`/${orgSlug}/projects/${projectKey}/issues/${child.key}`}
                                  className="shrink-0 font-mono font-bold text-primary hover:underline"
                                >
                                  {child.key}
                                </Link>
                                <Link
                                  href={`/${orgSlug}/projects/${projectKey}/issues/${child.key}`}
                                  className="truncate text-foreground hover:text-primary"
                                >
                                  {child.summary}
                                </Link>
                              </div>

                              <div className="flex shrink-0 items-center gap-1.5">
                                <IssueStatusBadge
                                  status={child.status}
                                  customLabel={childStMeta?.name}
                                  customColor={childStMeta?.color}
                                />
                                <IssuePriorityBadge priority={child.priority} />
                                {canUpdateIssue && (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="h-6 w-6"
                                    title="Schedule Child Issue"
                                    onClick={() => openScheduleModal(child)}
                                  >
                                    <Clock className="h-3 w-3 text-muted-foreground" />
                                  </Button>
                                )}
                              </div>
                            </div>

                            <div className="relative col-span-7 h-11 px-2">
                              <div
                                className="pointer-events-none absolute bottom-0 top-0 z-10 w-0.5 bg-rose-500/40"
                                style={{
                                  left: `${timelineWindow.todayOffsetPct}%`,
                                }}
                              />
                              <div
                                onClick={() =>
                                  canUpdateIssue && openScheduleModal(child)
                                }
                                title={`${child.key}: ${childBar.start.toISOString().slice(0, 10)} → ${childBar.end.toISOString().slice(0, 10)}`}
                                className={`absolute top-2.5 flex h-6 cursor-pointer items-center truncate rounded-md border px-2 text-[10px] font-medium ${
                                  isChildDone
                                    ? "border-emerald-500/60 bg-emerald-500/20 text-emerald-900 dark:text-emerald-200"
                                    : childBar.isUnscheduled
                                      ? "border-dashed border-slate-400 bg-slate-500/10 text-muted-foreground"
                                      : "border-blue-500/60 bg-blue-500/20 text-blue-900 dark:text-blue-200"
                                }`}
                                style={{
                                  left: `${childBar.leftPct}%`,
                                  width: `${childBar.widthPct}%`,
                                }}
                              >
                                <span className="truncate">
                                  {child.key}: {child.assigneeName}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Schedule Date Range Modal */}
      <Dialog
        open={!!schedulingIssue}
        onOpenChange={(open) => !open && setSchedulingIssue(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              Roadmap Schedule — {schedulingIssue?.key}
            </DialogTitle>
            <DialogDescription>
              Set the Start Date and Due Date for{" "}
              <strong>{schedulingIssue?.summary}</strong> on the Gantt roadmap.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveSchedule} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="roadmap-start-date">Start Date</Label>
                <Input
                  id="roadmap-start-date"
                  type="date"
                  value={schedStart}
                  onChange={(e) => setSchedStart(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="roadmap-due-date">Due Date</Label>
                <Input
                  id="roadmap-due-date"
                  type="date"
                  value={schedDue}
                  onChange={(e) => setSchedDue(e.target.value)}
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setSchedulingIssue(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={savingSchedule}>
                {savingSchedule ? "Saving..." : "Save Schedule"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

