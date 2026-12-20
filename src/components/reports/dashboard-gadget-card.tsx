"use client";

import * as React from "react";
import Link from "next/link";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ResponsiveContainer,
  ComposedChart,
  AreaChart,
  Area,
  BarChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import {
  GripVertical,
  Settings2,
  Trash2,
  Maximize2,
  Minimize2,
  TrendingDown,
  TrendingUp,
  BarChart3,
  Layers,
  GitCompare,
  Users,
  CheckCircle2,
  Clock,
} from "lucide-react";
import { DashboardGadgetSize, DashboardGadgetType } from "@prisma/client";
import {
  AnalyticsIssue,
  AnalyticsMember,
  AnalyticsSprint,
  computeBurndownData,
  computeBurnupData,
  computeVelocityData,
  computeSprintReportData,
  computeCumulativeFlowData,
  computeCreatedVsResolvedData,
  computeWorkloadPerUserData,
} from "@/lib/analytics";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export interface DashboardGadgetItem {
  id: string;
  dashboardId: string;
  title: string;
  gadgetType: DashboardGadgetType;
  size: DashboardGadgetSize;
  projectId: string | null;
  projectKey: string | null;
  projectName: string | null;
  sprintId: string | null;
  sprintName: string | null;
  daysRange: number;
  position: number;
}

interface DashboardGadgetCardProps {
  gadget: DashboardGadgetItem;
  orgSlug: string;
  issues: AnalyticsIssue[];
  sprints: AnalyticsSprint[];
  members: AnalyticsMember[];
  canManage: boolean;
  onToggleSize: (gadget: DashboardGadgetItem) => void;
  onConfigure: (gadget: DashboardGadgetItem) => void;
  onRemove: (gadgetId: string) => void;
}

export function DashboardGadgetCard({
  gadget,
  orgSlug,
  issues,
  sprints,
  members,
  canManage,
  onToggleSize,
  onConfigure,
  onRemove,
}: DashboardGadgetCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: gadget.id });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.55 : 1,
  };

  const [sprintTab, setSprintTab] = React.useState<"completed" | "incomplete">(
    "completed"
  );

  const gadgetIcon = React.useMemo(() => {
    switch (gadget.gadgetType) {
      case "BURNDOWN":
        return <TrendingDown className="h-4 w-4 text-rose-500" />;
      case "BURNUP":
        return <TrendingUp className="h-4 w-4 text-emerald-500" />;
      case "VELOCITY":
        return <BarChart3 className="h-4 w-4 text-blue-500" />;
      case "CUMULATIVE_FLOW":
        return <Layers className="h-4 w-4 text-purple-500" />;
      case "CREATED_VS_RESOLVED":
        return <GitCompare className="h-4 w-4 text-amber-500" />;
      case "WORKLOAD_PER_USER":
        return <Users className="h-4 w-4 text-indigo-500" />;
      case "SPRINT_REPORT":
      default:
        return <CheckCircle2 className="h-4 w-4 text-teal-500" />;
    }
  }, [gadget.gadgetType]);

  const renderChartContent = () => {
    switch (gadget.gadgetType) {
      case "BURNDOWN": {
        const { sprint, data } = computeBurndownData(
          issues,
          sprints,
          gadget.projectId,
          gadget.sprintId,
          gadget.daysRange
        );
        const latest = data[data.length - 1];

        return (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                Sprint:{" "}
                <strong className="text-foreground">
                  {sprint ? sprint.name : "All Active Issues"}
                </strong>
              </span>
              {latest && (
                <div className="flex items-center gap-3">
                  <span>
                    Actual Remaining:{" "}
                    <strong className="text-rose-500">
                      {latest.actualRemaining} pts
                    </strong>
                  </span>
                  <span>
                    Ideal:{" "}
                    <strong className="text-foreground">
                      {latest.idealRemaining} pts
                    </strong>
                  </span>
                </div>
              )}
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={data}
                  margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Area
                    type="monotone"
                    dataKey="actualRemaining"
                    name="Actual Remaining (pts)"
                    fill="#f43f5e"
                    fillOpacity={0.14}
                    stroke="#f43f5e"
                    strokeWidth={2.5}
                  />
                  <Line
                    type="monotone"
                    dataKey="idealRemaining"
                    name="Ideal Guideline (pts)"
                    stroke="#64748b"
                    strokeDasharray="5 5"
                    strokeWidth={2}
                    dot={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        );
      }

      case "BURNUP": {
        const { sprint, data } = computeBurnupData(
          issues,
          sprints,
          gadget.projectId,
          gadget.sprintId,
          gadget.daysRange
        );
        const latest = data[data.length - 1];

        return (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                Sprint:{" "}
                <strong className="text-foreground">
                  {sprint ? sprint.name : "Workspace Scope"}
                </strong>
              </span>
              {latest && (
                <div className="flex items-center gap-3">
                  <span>
                    Completed:{" "}
                    <strong className="text-emerald-500">
                      {latest.completedScope} pts
                    </strong>
                  </span>
                  <span>
                    Total Scope:{" "}
                    <strong className="text-blue-500">
                      {latest.totalScope} pts
                    </strong>
                  </span>
                </div>
              )}
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={data}
                  margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Area
                    type="monotone"
                    dataKey="totalScope"
                    name="Total Scope (pts)"
                    stroke="#3b82f6"
                    fill="#3b82f6"
                    fillOpacity={0.12}
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="completedScope"
                    name="Completed Work (pts)"
                    stroke="#10b981"
                    fill="#10b981"
                    fillOpacity={0.28}
                    strokeWidth={2.5}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        );
      }

      case "VELOCITY": {
        const data = computeVelocityData(issues, sprints, gadget.projectId);
        const avgVelocity =
          data.length > 0
            ? Math.round(
                data.reduce((acc, s) => acc + s.completedPoints, 0) /
                  data.length
              )
            : 0;

        return (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>Committed vs. Completed Story Points across Sprints</span>
              <span>
                Avg Velocity:{" "}
                <strong className="text-primary">{avgVelocity} pts / sprint</strong>
              </span>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data}
                  margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis dataKey="sprintName" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Bar
                    dataKey="committedPoints"
                    name="Committed (pts)"
                    fill="#94a3b8"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="completedPoints"
                    name="Completed (pts)"
                    fill="#2563eb"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        );
      }

      case "CUMULATIVE_FLOW": {
        const data = computeCumulativeFlowData(
          issues,
          gadget.projectId,
          gadget.daysRange
        );

        return (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                Workflow stage distribution over the last{" "}
                <strong className="text-foreground">{gadget.daysRange} days</strong>
              </span>
              <span>Identifies bottlenecks in Review or In Progress</span>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={data}
                  margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Area
                    type="monotone"
                    dataKey="done"
                    name="Done"
                    stackId="cfd"
                    stroke="#10b981"
                    fill="#10b981"
                    fillOpacity={0.55}
                  />
                  <Area
                    type="monotone"
                    dataKey="inReview"
                    name="In Review"
                    stackId="cfd"
                    stroke="#a855f7"
                    fill="#a855f7"
                    fillOpacity={0.55}
                  />
                  <Area
                    type="monotone"
                    dataKey="inProgress"
                    name="In Progress"
                    stackId="cfd"
                    stroke="#3b82f6"
                    fill="#3b82f6"
                    fillOpacity={0.55}
                  />
                  <Area
                    type="monotone"
                    dataKey="todo"
                    name="To Do"
                    stackId="cfd"
                    stroke="#64748b"
                    fill="#94a3b8"
                    fillOpacity={0.45}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        );
      }

      case "CREATED_VS_RESOLVED": {
        const data = computeCreatedVsResolvedData(
          issues,
          gadget.projectId,
          gadget.daysRange
        );
        const totalCreatedWindow = data.reduce((s, d) => s + d.created, 0);
        const totalResolvedWindow = data.reduce((s, d) => s + d.resolved, 0);

        return (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>Last {gadget.daysRange} days intake vs. resolution</span>
              <div className="flex items-center gap-3">
                <span>
                  Created:{" "}
                  <strong className="text-rose-500">{totalCreatedWindow}</strong>
                </span>
                <span>
                  Resolved:{" "}
                  <strong className="text-emerald-500">
                    {totalResolvedWindow}
                  </strong>
                </span>
              </div>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={data}
                  margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Bar
                    dataKey="created"
                    name="Created (Daily)"
                    fill="#f43f5e"
                    radius={[3, 3, 0, 0]}
                  />
                  <Bar
                    dataKey="resolved"
                    name="Resolved (Daily)"
                    fill="#10b981"
                    radius={[3, 3, 0, 0]}
                  />
                  <Line
                    type="monotone"
                    dataKey="cumulativeCreated"
                    name="Cumulative Created"
                    stroke="#e11d48"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="cumulativeResolved"
                    name="Cumulative Resolved"
                    stroke="#059669"
                    strokeWidth={2}
                    dot={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        );
      }

      case "WORKLOAD_PER_USER": {
        const data = computeWorkloadPerUserData(
          issues,
          members,
          gadget.projectId
        );

        return (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>Assigned issues by status per team member</span>
              <span>
                Active assignees: <strong className="text-foreground">{data.length}</strong>
              </span>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 16, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis type="number" tick={{ fontSize: 11 }} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={95}
                    tick={{ fontSize: 11 }}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Bar
                    dataKey="todo"
                    name="To Do"
                    stackId="work"
                    fill="#94a3b8"
                  />
                  <Bar
                    dataKey="inProgress"
                    name="In Progress"
                    stackId="work"
                    fill="#3b82f6"
                  />
                  <Bar
                    dataKey="inReview"
                    name="In Review"
                    stackId="work"
                    fill="#a855f7"
                  />
                  <Bar
                    dataKey="done"
                    name="Done"
                    stackId="work"
                    fill="#10b981"
                    radius={[0, 4, 4, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        );
      }

      case "SPRINT_REPORT":
      default: {
        const report = computeSprintReportData(
          issues,
          sprints,
          gadget.projectId,
          gadget.sprintId
        );
        const list =
          sprintTab === "completed"
            ? report.completedIssues
            : report.incompleteIssues;

        return (
          <div className="space-y-3">
            {/* Sprint KPIs */}
            <div className="grid grid-cols-3 gap-2 rounded-lg border bg-muted/30 p-2.5 text-center">
              <div>
                <p className="text-[11px] text-muted-foreground">Completion</p>
                <p className="text-base font-bold text-primary">
                  {report.completionPercentage}%
                </p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground">
                  Story Points
                </p>
                <p className="text-base font-bold text-emerald-600 dark:text-emerald-400">
                  {report.completedPoints} / {report.committedPoints}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground">Issues Done</p>
                <p className="text-base font-bold">
                  {report.completedIssuesCount} / {report.totalIssues}
                </p>
              </div>
            </div>

            {/* Progress Bar */}
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full bg-emerald-500 transition-all"
                style={{ width: `${report.completionPercentage}%` }}
              />
            </div>

            {/* Completed vs Incomplete Toggle */}
            <div className="flex items-center justify-between border-b pb-2">
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setSprintTab("completed")}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                    sprintTab === "completed"
                      ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                      : "text-muted-foreground hover:bg-muted"
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Completed ({report.completedIssuesCount})
                </button>
                <button
                  type="button"
                  onClick={() => setSprintTab("incomplete")}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                    sprintTab === "incomplete"
                      ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                      : "text-muted-foreground hover:bg-muted"
                  }`}
                >
                  <Clock className="h-3.5 w-3.5" />
                  Incomplete ({report.incompleteIssuesCount})
                </button>
              </div>

              {report.sprint && (
                <Badge variant="outline" className="text-[10px]">
                  {report.sprint.name} ({report.sprint.status})
                </Badge>
              )}
            </div>

            {/* Issue List */}
            <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
              {list.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  No {sprintTab} issues in this scope.
                </p>
              ) : (
                list.slice(0, 12).map((issue) => (
                  <div
                    key={issue.id}
                    className="flex items-center justify-between gap-2 rounded border bg-background px-2.5 py-1.5 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <Link
                        href={`/${orgSlug}/projects/${issue.projectKey}/issues/${issue.key}`}
                        className="shrink-0 font-mono font-semibold text-primary hover:underline"
                      >
                        {issue.key}
                      </Link>
                      <span className="truncate">{issue.summary}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {issue.storyPoints !== null && (
                        <Badge variant="secondary" className="text-[10px]">
                          {issue.storyPoints} pts
                        </Badge>
                      )}
                      <Badge variant="outline" className="text-[10px]">
                        {issue.status.replace(/_/g, " ")}
                      </Badge>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        );
      }
    }
  };

  return (
    <article
      ref={setNodeRef}
      style={style}
      className={`dashboard-gadget flex flex-col justify-between rounded-xl border bg-card p-4 text-card-foreground shadow-sm transition-shadow hover:shadow-md ${
        gadget.size === "FULL" ? "lg:col-span-2" : "lg:col-span-1"
      }`}
    >
      {/* Card Header */}
      <header className="gadget-header-row mb-3 flex items-center justify-between gap-2 border-b pb-2.5">
        <div className="flex min-w-0 items-center gap-2">
          {canManage && (
            <button
              type="button"
              {...attributes}
              {...listeners}
              aria-label={`Drag to reorder ${gadget.title}`}
              className="cursor-grab rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground active:cursor-grabbing"
            >
              <GripVertical className="h-4 w-4" />
            </button>
          )}
          {gadgetIcon}
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold">{gadget.title}</h3>
            <p className="truncate text-[11px] text-muted-foreground">
              {gadget.projectName
                ? `Project: ${gadget.projectName} (${gadget.projectKey})`
                : "All Workspace Projects"}
            </p>
          </div>
        </div>

        {canManage && (
          <div className="flex shrink-0 items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => onToggleSize(gadget)}
              title={
                gadget.size === "FULL"
                  ? "Shrink to half width"
                  : "Expand to full width"
              }
              aria-label={
                gadget.size === "FULL"
                  ? "Shrink gadget to half width"
                  : "Expand gadget to full width"
              }
            >
              {gadget.size === "FULL" ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => onConfigure(gadget)}
              title="Configure gadget"
              aria-label={`Configure ${gadget.title}`}
            >
              <Settings2 className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-destructive hover:text-destructive"
              onClick={() => onRemove(gadget.id)}
              title="Remove gadget"
              aria-label={`Remove ${gadget.title}`}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}
      </header>

      {/* Chart Content */}
      <div className="flex-1">{renderChartContent()}</div>
    </article>
  );
}

