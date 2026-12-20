"use client";

import * as React from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  AlertCircle,
  TrendingUp,
  Layers,
  Activity,
  Users,
  Rocket,
} from "lucide-react";
import {
  IssueType,
  IssuePriority,
  StatusCategory,
  SprintStatus,
} from "@prisma/client";
import { formatDurationMinutes } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
} from "@/components/issues/issue-badges";
import type {
  KanbanStatusColumn,
  ProjectSprintItem,
} from "./kanban-board-view";
import type { ProjectIssueListItem } from "@/app/(dashboard)/[orgSlug]/projects/[projectKey]/project-issues-client";

export interface ProjectActivitySummaryItem {
  id: string;
  issueKey: string;
  actorName: string;
  action: string;
  field: string;
  oldValue: string;
  newValue: string;
  createdAt: string;
}

interface ProjectSummaryViewProps {
  orgSlug: string;
  projectKey: string;
  workflowStatuses: KanbanStatusColumn[];
  sprints: ProjectSprintItem[];
  members: { userId: string; name: string; email: string }[];
  issues: ProjectIssueListItem[];
  recentActivities: ProjectActivitySummaryItem[];
  onSwitchView: (
    view: "summary" | "board" | "backlog" | "roadmap" | "list" | "calendar"
  ) => void;
}

const BAR_COLORS: Record<string, string> = {
  slate: "bg-slate-500",
  blue: "bg-blue-500",
  amber: "bg-amber-500",
  purple: "bg-purple-500",
  emerald: "bg-emerald-500",
  rose: "bg-rose-500",
};

export function ProjectSummaryView({
  orgSlug,
  projectKey,
  workflowStatuses,
  sprints,
  members,
  issues,
  recentActivities,
  onSwitchView,
}: ProjectSummaryViewProps) {
  const todayIso = new Date().toISOString().slice(0, 10);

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

  const metrics = React.useMemo(() => {
    let doneCount = 0;
    let inProgressCount = 0;
    let todoCount = 0;
    let overdueCount = 0;
    let totalPoints = 0;
    let donePoints = 0;
    let totalTimeSpent = 0;

    for (const issue of issues) {
      const cat = statusMap[issue.status]?.category || StatusCategory.TODO;
      const pts = issue.storyPoints || 0;
      totalPoints += pts;
      totalTimeSpent += issue.timeSpentMinutes || 0;

      if (cat === StatusCategory.DONE || issue.status === "DONE") {
        doneCount++;
        donePoints += pts;
      } else if (cat === StatusCategory.IN_PROGRESS) {
        inProgressCount++;
      } else {
        todoCount++;
      }

      if (
        cat !== StatusCategory.DONE &&
        issue.status !== "DONE" &&
        issue.dueDate &&
        issue.dueDate.slice(0, 10) < todayIso
      ) {
        overdueCount++;
      }
    }

    const completionRate =
      issues.length > 0 ? Math.round((doneCount / issues.length) * 100) : 0;

    return {
      total: issues.length,
      doneCount,
      inProgressCount,
      todoCount,
      overdueCount,
      totalPoints,
      donePoints,
      totalTimeSpent,
      completionRate,
    };
  }, [issues, statusMap, todayIso]);

  const activeSprint = React.useMemo(
    () => sprints.find((s) => s.status === SprintStatus.ACTIVE) || null,
    [sprints]
  );

  const activeSprintStats = React.useMemo(() => {
    if (!activeSprint) return null;
    const spIssues = issues.filter((i) => i.sprintId === activeSprint.id);
    const done = spIssues.filter(
      (i) =>
        statusMap[i.status]?.category === StatusCategory.DONE ||
        i.status === "DONE"
    ).length;
    const pct =
      spIssues.length > 0 ? Math.round((done / spIssues.length) * 100) : 0;
    return {
      total: spIssues.length,
      done,
      pct,
    };
  }, [activeSprint, issues, statusMap]);

  const priorityCounts = React.useMemo(() => {
    const order: IssuePriority[] = [
      IssuePriority.HIGHEST,
      IssuePriority.HIGH,
      IssuePriority.MEDIUM,
      IssuePriority.LOW,
      IssuePriority.LOWEST,
    ];
    return order.map((prio) => {
      const count = issues.filter((i) => i.priority === prio).length;
      const pct =
        issues.length > 0 ? Math.round((count / issues.length) * 100) : 0;
      return { priority: prio, count, pct };
    });
  }, [issues]);

  const typeCounts = React.useMemo(() => {
    const order: IssueType[] = [
      IssueType.EPIC,
      IssueType.STORY,
      IssueType.TASK,
      IssueType.BUG,
      IssueType.SUBTASK,
    ];
    return order.map((tp) => {
      const count = issues.filter((i) => i.type === tp).length;
      const pct =
        issues.length > 0 ? Math.round((count / issues.length) * 100) : 0;
      return { type: tp, count, pct };
    });
  }, [issues]);

  const workloadByMember = React.useMemo(() => {
    const rows = members.map((m) => {
      const assigned = issues.filter((i) => i.assigneeId === m.userId);
      const done = assigned.filter(
        (i) =>
          statusMap[i.status]?.category === StatusCategory.DONE ||
          i.status === "DONE"
      ).length;
      const open = assigned.length - done;
      const points = assigned.reduce((acc, i) => acc + (i.storyPoints || 0), 0);
      return {
        userId: m.userId,
        name: m.name,
        total: assigned.length,
        open,
        done,
        points,
      };
    });

    const unassigned = issues.filter((i) => !i.assigneeId);
    if (unassigned.length > 0) {
      const done = unassigned.filter(
        (i) =>
          statusMap[i.status]?.category === StatusCategory.DONE ||
          i.status === "DONE"
      ).length;
      rows.push({
        userId: "unassigned",
        name: "Unassigned",
        total: unassigned.length,
        open: unassigned.length - done,
        done,
        points: unassigned.reduce((acc, i) => acc + (i.storyPoints || 0), 0),
      });
    }

    return rows;
  }, [members, issues, statusMap]);

  return (
    <div className="space-y-6">
      {/* Top 4 Executive KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-semibold uppercase text-muted-foreground">
              Completed Issues
            </CardTitle>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {metrics.doneCount} / {metrics.total}
            </div>
            <p className="text-xs text-muted-foreground">
              {metrics.completionRate}% overall completion rate
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-semibold uppercase text-muted-foreground">
              In Progress
            </CardTitle>
            <Clock className="h-4 w-4 text-blue-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{metrics.inProgressCount}</div>
            <p className="text-xs text-muted-foreground">
              {metrics.todoCount} queued in To Do
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-semibold uppercase text-muted-foreground">
              Overdue Issues
            </CardTitle>
            <AlertCircle className="h-4 w-4 text-red-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-600 dark:text-red-400">
              {metrics.overdueCount}
            </div>
            <p className="text-xs text-muted-foreground">
              Past due date & unresolved
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-semibold uppercase text-muted-foreground">
              Story Points & Effort
            </CardTitle>
            <TrendingUp className="h-4 w-4 text-purple-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {metrics.donePoints} / {metrics.totalPoints} pts
            </div>
            <p className="text-xs text-muted-foreground">
              Logged time: {formatDurationMinutes(metrics.totalTimeSpent)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Active Sprint Banner + Status Breakdown */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Status Distribution Card */}
        <Card className="lg:col-span-7">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base">
                  Workflow Status Breakdown
                </CardTitle>
                <CardDescription>
                  Issue distribution across custom project statuses
                </CardDescription>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => onSwitchView("board")}
              >
                Open Kanban Board
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Stacked Bar */}
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted">
              {workflowStatuses.map((st) => {
                const count = issues.filter((i) => i.status === st.key).length;
                const pct =
                  issues.length > 0 ? (count / issues.length) * 100 : 0;
                if (pct === 0) return null;
                return (
                  <div
                    key={st.key}
                    title={`${st.name}: ${count} (${Math.round(pct)}%)`}
                    className={`${BAR_COLORS[st.color] || "bg-slate-500"} transition-all`}
                    style={{ width: `${pct}%` }}
                  />
                );
              })}
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              {workflowStatuses.map((st) => {
                const count = issues.filter((i) => i.status === st.key).length;
                const pct =
                  issues.length > 0
                    ? Math.round((count / issues.length) * 100)
                    : 0;
                return (
                  <div
                    key={st.key}
                    className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs"
                  >
                    <IssueStatusBadge
                      status={st.key}
                      customLabel={st.name}
                      customColor={st.color}
                    />
                    <span className="font-mono font-semibold">
                      {count} ({pct}%)
                    </span>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* Active Sprint Spotlight Card */}
        <Card className="lg:col-span-5">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Rocket className="h-4 w-4 text-primary" />
                <CardTitle className="text-base">Active Scrum Sprint</CardTitle>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => onSwitchView("backlog")}
              >
                Manage Sprints
              </Button>
            </div>
            <CardDescription>
              Current iteration goal and completion progress
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!activeSprint || !activeSprintStats ? (
              <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-8 text-center">
                <p className="text-sm font-medium">No Active Sprint</p>
                <p className="mb-3 max-w-xs text-xs text-muted-foreground">
                  Create and start a sprint in the Backlog view to track
                  iteration velocity.
                </p>
                <Button size="sm" onClick={() => onSwitchView("backlog")}>
                  Plan Sprint in Backlog
                </Button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-bold">{activeSprint.name}</h4>
                    {activeSprint.goal && (
                      <p className="text-xs text-muted-foreground">
                        {activeSprint.goal}
                      </p>
                    )}
                  </div>
                  <Badge>ACTIVE</Badge>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-medium">
                    <span>Sprint Completion</span>
                    <span>
                      {activeSprintStats.done} / {activeSprintStats.total}{" "}
                      issues ({activeSprintStats.pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all"
                      style={{ width: `${activeSprintStats.pct}%` }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
                  <span>
                    Start:{" "}
                    {activeSprint.startDate
                      ? activeSprint.startDate.slice(0, 10)
                      : "—"}
                  </span>
                  <span>
                    End:{" "}
                    {activeSprint.endDate
                      ? activeSprint.endDate.slice(0, 10)
                      : "—"}
                  </span>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Priority & Type Breakdown Row */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Priority Breakdown</CardTitle>
            <CardDescription>
              Issues grouped by severity and urgency
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {priorityCounts.map((row) => (
              <div key={row.priority} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <IssuePriorityBadge priority={row.priority} />
                  <span className="font-mono font-semibold">
                    {row.count} ({row.pct}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{ width: `${row.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base">
                  Issue Types Breakdown
                </CardTitle>
                <CardDescription>
                  Epics, Stories, Tasks, Bugs, and Sub-tasks
                </CardDescription>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => onSwitchView("roadmap")}
              >
                <Layers className="mr-1.5 h-3.5 w-3.5" />
                Epic Roadmap
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {typeCounts.map((row) => (
              <div key={row.type} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <IssueTypeBadge type={row.type} />
                  <span className="font-mono font-semibold">
                    {row.count} ({row.pct}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-indigo-500 transition-all"
                    style={{ width: `${row.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Team Workload & Recent Activity Row */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Team Workload */}
        <Card className="lg:col-span-6">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-primary" />
              <CardTitle className="text-base">
                Team Workload & Capacity
              </CardTitle>
            </div>
            <CardDescription>
              Assigned issues and story points per team member
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="divide-y rounded-lg border">
              {workloadByMember.map((m) => (
                <div
                  key={m.userId}
                  className="flex items-center justify-between px-3 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/15 text-[10px] font-bold text-primary">
                      {m.name.slice(0, 2).toUpperCase()}
                    </div>
                    <span className="font-medium">{m.name}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="text-[10px]">
                      {m.open} open
                    </Badge>
                    <Badge variant="secondary" className="text-[10px]">
                      {m.done} done
                    </Badge>
                    <span className="min-w-[3rem] text-right font-mono font-bold">
                      {m.points} pts
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Recent Activity Stream */}
        <Card className="lg:col-span-6">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-primary" />
              <CardTitle className="text-base">
                Recent Project Activity
              </CardTitle>
            </div>
            <CardDescription>
              Latest transitions, edits, comments, and work logs
            </CardDescription>
          </CardHeader>
          <CardContent>
            {recentActivities.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No recent activity recorded yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {recentActivities.slice(0, 8).map((act) => (
                  <div
                    key={act.id}
                    className="flex items-start justify-between gap-2 rounded-lg border bg-muted/20 px-3 py-2 text-xs"
                  >
                    <div className="space-y-0.5">
                      <p>
                        <strong>{act.actorName}</strong>{" "}
                        <span className="text-muted-foreground">
                          updated {act.field || act.action} on
                        </span>{" "}
                        <Link
                          href={`/${orgSlug}/projects/${projectKey}/issues/${act.issueKey}`}
                          className="font-mono font-bold text-primary hover:underline"
                        >
                          {act.issueKey}
                        </Link>
                      </p>
                      {(act.oldValue || act.newValue) && (
                        <p className="text-[11px] text-muted-foreground">
                          {act.oldValue ? `${act.oldValue} → ` : ""}
                          <strong className="text-foreground">
                            {act.newValue}
                          </strong>
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 text-[10px] text-muted-foreground">
                      {act.createdAt.slice(0, 10)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

