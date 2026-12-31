"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  rectSortingStrategy,
} from "@dnd-kit/sortable";
import {
  Plus,
  LayoutDashboard,
  TrendingDown,
  TrendingUp,
  BarChart3,
  Layers,
  GitCompare,
  Users,
  CheckCircle2,
  Trash2,
  Edit3,
  AlertCircle,
  Globe,
  Lock,
} from "lucide-react";
import { DashboardGadgetSize, DashboardGadgetType } from "@prisma/client";
import {
  AnalyticsIssue,
  AnalyticsMember,
  AnalyticsSprint,
} from "@/lib/analytics";
import {
  createDashboardAction,
  updateDashboardAction,
  deleteDashboardAction,
  addDashboardGadgetAction,
  updateDashboardGadgetAction,
  removeDashboardGadgetAction,
  reorderDashboardGadgetsAction,
} from "@/actions/dashboard.actions";
import {
  DashboardGadgetCard,
  DashboardGadgetItem,
} from "@/components/reports/dashboard-gadget-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";

interface DashboardRecord {
  id: string;
  name: string;
  description: string | null;
  isDefault: boolean;
  isShared: boolean;
  ownerId: string;
  ownerName: string;
  gadgets: DashboardGadgetItem[];
}

interface ReportsDashboardClientProps {
  organization: {
    id: string;
    name: string;
    slug: string;
  };
  currentUserId: string;
  dashboards: DashboardRecord[];
  initialDashboardId: string;
  initialGlobalProjectId: string;
  projects: Array<{
    id: string;
    key: string;
    name: string;
  }>;
  sprints: AnalyticsSprint[];
  members: AnalyticsMember[];
  issues: AnalyticsIssue[];
  canManage: boolean;
}

const GADGET_CATALOG: Array<{
  type: DashboardGadgetType;
  defaultTitle: string;
  description: string;
  defaultSize: DashboardGadgetSize;
}> = [
  {
    type: "BURNDOWN",
    defaultTitle: "Sprint Burndown Chart",
    description:
      "Tracks remaining story points day-by-day against the ideal burndown guideline.",
    defaultSize: "HALF",
  },
  {
    type: "BURNUP",
    defaultTitle: "Sprint Burnup Chart",
    description:
      "Compares cumulative completed work against total sprint scope to highlight scope creep.",
    defaultSize: "HALF",
  },
  {
    type: "VELOCITY",
    defaultTitle: "Sprint Velocity Chart",
    description:
      "Compares committed vs. completed story points across sprints to forecast team delivery.",
    defaultSize: "HALF",
  },
  {
    type: "SPRINT_REPORT",
    defaultTitle: "Sprint Report & Scope Breakdown",
    description:
      "Shows sprint completion percentage, points delivered, and completed vs. incomplete issues.",
    defaultSize: "HALF",
  },
  {
    type: "CUMULATIVE_FLOW",
    defaultTitle: "Cumulative Flow Diagram (CFD)",
    description:
      "Stacked area chart of To Do, In Progress, In Review, and Done issues over time.",
    defaultSize: "FULL",
  },
  {
    type: "CREATED_VS_RESOLVED",
    defaultTitle: "Created vs. Resolved Issues",
    description:
      "Daily and cumulative issue creation vs. resolution rate to track net backlog growth.",
    defaultSize: "HALF",
  },
  {
    type: "WORKLOAD_PER_USER",
    defaultTitle: "Workload per Team Member",
    description:
      "Stacked bar breakdown of assigned issues by workflow stage for every workspace member.",
    defaultSize: "HALF",
  },
];

export function ReportsDashboardClient({
  organization,
  dashboards,
  initialDashboardId,
  initialGlobalProjectId,
  projects,
  sprints,
  members,
  issues,
  canManage,
}: ReportsDashboardClientProps) {
  const router = useRouter();

  const [activeDashboardId, setActiveDashboardId] = React.useState<string>(
    initialDashboardId || dashboards[0]?.id || ""
  );
  const [globalProjectId, setGlobalProjectId] = React.useState<string>(
    initialGlobalProjectId
  );

  const activeDashboard = React.useMemo(
    () =>
      dashboards.find((d) => d.id === activeDashboardId) ||
      dashboards[0] ||
      null,
    [dashboards, activeDashboardId]
  );

  const [gadgets, setGadgets] = React.useState<DashboardGadgetItem[]>(
    activeDashboard?.gadgets || []
  );

  React.useEffect(() => {
    setGadgets(activeDashboard?.gadgets || []);
  }, [activeDashboard]);

  // Create / Edit Dashboard modal state
  const [dashboardModalOpen, setDashboardModalOpen] = React.useState(false);
  const [dashboardModalMode, setDashboardModalMode] = React.useState<
    "CREATE" | "EDIT"
  >("CREATE");
  const [dashName, setDashName] = React.useState("");
  const [dashDesc, setDashDesc] = React.useState("");
  const [dashShared, setDashShared] = React.useState(true);

  // Add Gadget modal state
  const [addGadgetOpen, setAddGadgetOpen] = React.useState(false);
  const [selectedGadgetType, setSelectedGadgetType] =
    React.useState<DashboardGadgetType>("BURNDOWN");
  const [gadgetTitle, setGadgetTitle] = React.useState("Sprint Burndown Chart");
  const [gadgetSize, setGadgetSize] =
    React.useState<DashboardGadgetSize>("HALF");
  const [gadgetProjectId, setGadgetProjectId] = React.useState("");
  const [gadgetSprintId, setGadgetSprintId] = React.useState("");
  const [gadgetDaysRange, setGadgetDaysRange] = React.useState(14);

  // Configure Gadget modal state
  const [editingGadget, setEditingGadget] =
    React.useState<DashboardGadgetItem | null>(null);

  const [busy, setBusy] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  // Filtered issues/sprints when global project filter is selected
  const filteredIssues = React.useMemo(() => {
    if (!globalProjectId) return issues;
    return issues.filter((i) => i.projectId === globalProjectId);
  }, [issues, globalProjectId]);

  const filteredSprints = React.useMemo(() => {
    if (!globalProjectId) return sprints;
    return sprints.filter((s) => s.projectId === globalProjectId);
  }, [sprints, globalProjectId]);

  // Executive KPIs
  const kpis = React.useMemo(() => {
    const total = filteredIssues.length;
    const done = filteredIssues.filter(
      (i) => i.status.toUpperCase() === "DONE"
    ).length;
    const resolutionRate = total > 0 ? Math.round((done / total) * 100) : 0;
    const pointsDelivered = filteredIssues
      .filter((i) => i.status.toUpperCase() === "DONE")
      .reduce((acc, i) => acc + (i.storyPoints ?? 1), 0);
    const activeSprints = filteredSprints.filter(
      (s) => s.status === "ACTIVE"
    ).length;

    return {
      total,
      done,
      resolutionRate,
      pointsDelivered,
      activeSprints,
    };
  }, [filteredIssues, filteredSprints]);

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id || !activeDashboard) return;

    const oldIndex = gadgets.findIndex((g) => g.id === active.id);
    const newIndex = gadgets.findIndex((g) => g.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;

    const reordered = arrayMove(gadgets, oldIndex, newIndex);
    setGadgets(reordered);

    const res = await reorderDashboardGadgetsAction({
      dashboardId: activeDashboard.id,
      orderedGadgetIds: reordered.map((g) => g.id),
    });

    if (res.error) {
      setFeedback({ type: "error", message: res.error });
      router.refresh();
    }
  };

  const handleOpenCreateDashboard = () => {
    setDashboardModalMode("CREATE");
    setDashName("");
    setDashDesc("");
    setDashShared(true);
    setDashboardModalOpen(true);
  };

  const handleOpenEditDashboard = () => {
    if (!activeDashboard) return;
    setDashboardModalMode("EDIT");
    setDashName(activeDashboard.name);
    setDashDesc(activeDashboard.description || "");
    setDashShared(activeDashboard.isShared);
    setDashboardModalOpen(true);
  };

  const handleSaveDashboard = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);

    if (dashboardModalMode === "CREATE") {
      const res = await createDashboardAction({
        organizationId: organization.id,
        name: dashName,
        description: dashDesc,
        isShared: dashShared,
        seedAllGadgets: true,
      });
      setBusy(false);

      if (res.error) {
        setFeedback({ type: "error", message: res.error });
        return;
      }

      setDashboardModalOpen(false);
      if (res.dashboard) {
        setActiveDashboardId(res.dashboard.id);
      }
      setFeedback({
        type: "success",
        message: `Dashboard "${dashName}" created with starter Agile gadgets.`,
      });
      router.refresh();
    } else if (activeDashboard) {
      const res = await updateDashboardAction({
        dashboardId: activeDashboard.id,
        name: dashName,
        description: dashDesc,
        isShared: dashShared,
      });
      setBusy(false);

      if (res.error) {
        setFeedback({ type: "error", message: res.error });
        return;
      }

      setDashboardModalOpen(false);
      setFeedback({
        type: "success",
        message: `Dashboard "${dashName}" updated.`,
      });
      router.refresh();
    }
  };

  const handleDeleteDashboard = async () => {
    if (!activeDashboard) return;
    setBusy(true);
    const res = await deleteDashboardAction(activeDashboard.id);
    setBusy(false);

    if (res.error) {
      setFeedback({ type: "error", message: res.error });
      return;
    }

    const remaining = dashboards.filter((d) => d.id !== activeDashboard.id);
    if (remaining[0]) {
      setActiveDashboardId(remaining[0].id);
    }
    setFeedback({ type: "success", message: "Dashboard deleted." });
    router.refresh();
  };

  const handleSelectGadgetType = (type: DashboardGadgetType) => {
    setSelectedGadgetType(type);
    const found = GADGET_CATALOG.find((c) => c.type === type);
    if (found) {
      setGadgetTitle(found.defaultTitle);
      setGadgetSize(found.defaultSize);
    }
  };

  const handleAddGadgetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDashboard) return;

    setBusy(true);
    const res = await addDashboardGadgetAction({
      dashboardId: activeDashboard.id,
      title: gadgetTitle,
      gadgetType: selectedGadgetType,
      size: gadgetSize,
      projectId: gadgetProjectId || null,
      sprintId: gadgetSprintId || null,
      daysRange: gadgetDaysRange,
    });
    setBusy(false);

    if (res.error) {
      setFeedback({ type: "error", message: res.error });
      return;
    }

    setAddGadgetOpen(false);
    setFeedback({
      type: "success",
      message: `Added "${gadgetTitle}" gadget to dashboard.`,
    });
    router.refresh();
  };

  const handleToggleGadgetSize = async (gadget: DashboardGadgetItem) => {
    const nextSize: DashboardGadgetSize =
      gadget.size === "FULL" ? "HALF" : "FULL";

    setGadgets((prev) =>
      prev.map((g) => (g.id === gadget.id ? { ...g, size: nextSize } : g))
    );

    const res = await updateDashboardGadgetAction({
      gadgetId: gadget.id,
      title: gadget.title,
      size: nextSize,
      projectId: gadget.projectId,
      sprintId: gadget.sprintId,
      daysRange: gadget.daysRange,
    });

    if (res.error) {
      setFeedback({ type: "error", message: res.error });
    }
    router.refresh();
  };

  const handleOpenConfigureGadget = (gadget: DashboardGadgetItem) => {
    setEditingGadget(gadget);
    setGadgetTitle(gadget.title);
    setGadgetSize(gadget.size);
    setGadgetProjectId(gadget.projectId || "");
    setGadgetSprintId(gadget.sprintId || "");
    setGadgetDaysRange(gadget.daysRange);
  };

  const handleSaveConfigureGadget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGadget) return;

    setBusy(true);
    const res = await updateDashboardGadgetAction({
      gadgetId: editingGadget.id,
      title: gadgetTitle,
      size: gadgetSize,
      projectId: gadgetProjectId || null,
      sprintId: gadgetSprintId || null,
      daysRange: gadgetDaysRange,
    });
    setBusy(false);

    if (res.error) {
      setFeedback({ type: "error", message: res.error });
      return;
    }

    setEditingGadget(null);
    setFeedback({
      type: "success",
      message: `Updated gadget "${gadgetTitle}".`,
    });
    router.refresh();
  };

  const handleRemoveGadget = async (gadgetId: string) => {
    setGadgets((prev) => prev.filter((g) => g.id !== gadgetId));
    const res = await removeDashboardGadgetAction(gadgetId);
    if (res.error) {
      setFeedback({ type: "error", message: res.error });
    } else {
      setFeedback({ type: "success", message: "Gadget removed from dashboard." });
    }
    router.refresh();
  };

  return (
    <div className="space-y-6">
      {/* Top Header & Dashboard Controls */}
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div>
          <div className="flex items-center gap-2">
            <LayoutDashboard className="h-6 w-6 text-primary" />
            <h1 className="text-2xl font-bold tracking-tight">
              Reports & Customizable Dashboards
            </h1>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Drag and drop Agile gadgets, inspect Burndown, Burnup, Velocity, Cumulative Flow, Created vs. Resolved, and Team Workload.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Global Project Scope Selector */}
          <select
            aria-label="Filter dashboard by project"
            value={globalProjectId}
            onChange={(e) => setGlobalProjectId(e.target.value)}
            className="h-9 rounded-md border bg-background px-3 text-xs font-medium"
          >
            <option value="">All Projects ({projects.length})</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.key})
              </option>
            ))}
          </select>

          {canManage && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  handleSelectGadgetType("BURNDOWN");
                  setGadgetProjectId(globalProjectId || "");
                  setGadgetSprintId("");
                  setGadgetDaysRange(14);
                  setAddGadgetOpen(true);
                }}
              >
                <Plus className="mr-1.5 h-4 w-4" />
                Add Gadget
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleOpenCreateDashboard}
              >
                <Plus className="mr-1.5 h-4 w-4" />
                New Dashboard
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Dashboard Tabs Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {dashboards.map((d) => {
            const isActive = d.id === activeDashboard?.id;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => setActiveDashboardId(d.id)}
                className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  isActive
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                {d.isShared ? (
                  <Globe className="h-3.5 w-3.5" />
                ) : (
                  <Lock className="h-3.5 w-3.5" />
                )}
                <span>{d.name}</span>
                <Badge
                  variant={isActive ? "secondary" : "outline"}
                  className="text-[10px]"
                >
                  {d.gadgets.length}
                </Badge>
              </button>
            );
          })}
        </div>

        {activeDashboard && canManage && (
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 text-xs"
              onClick={handleOpenEditDashboard}
            >
              <Edit3 className="mr-1 h-3.5 w-3.5" />
              Edit Dashboard
            </Button>
            {dashboards.length > 1 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 text-xs text-destructive hover:text-destructive"
                disabled={busy}
                onClick={handleDeleteDashboard}
              >
                <Trash2 className="mr-1 h-3.5 w-3.5" />
                Delete
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between rounded-lg border px-4 py-3 text-sm ${
            feedback.type === "error"
              ? "border-destructive/40 bg-destructive/10 text-destructive"
              : "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "error" ? (
              <AlertCircle className="h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Executive KPI Strip (using <article> card roots & fluid clamp() typography) */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <article className="rounded-xl border bg-card p-4 text-card-foreground shadow-sm">
          <h3 className="text-xs font-medium text-muted-foreground">
            Total Workspace Issues
          </h3>
          <p className="dashboard-kpi-value mt-1 font-bold tracking-tight">
            {kpis.total}
          </p>
        </article>
        <article className="rounded-xl border bg-card p-4 text-card-foreground shadow-sm">
          <h3 className="text-xs font-medium text-muted-foreground">
            Resolved Issues ({kpis.resolutionRate}%)
          </h3>
          <p className="dashboard-kpi-value mt-1 font-bold tracking-tight text-emerald-600 dark:text-emerald-400">
            {kpis.done}
          </p>
        </article>
        <article className="rounded-xl border bg-card p-4 text-card-foreground shadow-sm">
          <h3 className="text-xs font-medium text-muted-foreground">
            Story Points Delivered
          </h3>
          <p className="dashboard-kpi-value mt-1 font-bold tracking-tight text-primary">
            {kpis.pointsDelivered} pts
          </p>
        </article>
        <article className="rounded-xl border bg-card p-4 text-card-foreground shadow-sm">
          <h3 className="text-xs font-medium text-muted-foreground">
            Active Sprints
          </h3>
          <p className="dashboard-kpi-value mt-1 font-bold tracking-tight text-amber-600 dark:text-amber-400">
            {kpis.activeSprints}
          </p>
        </article>
      </div>

      {/* Draggable Gadgets Grid */}
      {gadgets.length === 0 ? (
        <div className="rounded-xl border border-dashed py-16 text-center">
          <BarChart3 className="mx-auto h-10 w-10 text-muted-foreground" />
          <h3 className="mt-3 text-base font-semibold">
            No gadgets on this dashboard yet
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Click &ldquo;Add Gadget&rdquo; to add Burndown, Burnup, Velocity, Cumulative Flow, Created vs. Resolved, or Workload charts.
          </p>
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext
            items={gadgets.map((g) => g.id)}
            strategy={rectSortingStrategy}
          >
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {gadgets.map((gadget) => (
                <DashboardGadgetCard
                  key={gadget.id}
                  gadget={gadget}
                  orgSlug={organization.slug}
                  issues={filteredIssues}
                  sprints={filteredSprints}
                  members={members}
                  canManage={canManage}
                  onToggleSize={handleToggleGadgetSize}
                  onConfigure={handleOpenConfigureGadget}
                  onRemove={handleRemoveGadget}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}

      {/* Create / Edit Dashboard Modal */}
      {dashboardModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-xl border bg-card p-6 text-card-foreground shadow-xl">
            <h2 className="text-lg font-semibold">
              {dashboardModalMode === "CREATE"
                ? "Create New Dashboard"
                : "Edit Dashboard"}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Build a custom view of Agile charts and team workload gadgets.
            </p>

            <form onSubmit={handleSaveDashboard} className="mt-4 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="dash-name">Dashboard Name</Label>
                <Input
                  id="dash-name"
                  required
                  minLength={2}
                  maxLength={80}
                  value={dashName}
                  onChange={(e) => setDashName(e.target.value)}
                  placeholder="e.g. Q4 Engineering Velocity Dashboard"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="dash-desc">Description (optional)</Label>
                <Input
                  id="dash-desc"
                  maxLength={300}
                  value={dashDesc}
                  onChange={(e) => setDashDesc(e.target.value)}
                  placeholder="Tracks sprint burndown, velocity, and team capacity"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={dashShared}
                  onChange={(e) => setDashShared(e.target.checked)}
                  className="h-4 w-4 rounded border-input"
                />
                <span>
                  Share this dashboard with all members of{" "}
                  <strong>{organization.name}</strong>
                </span>
              </label>

              <div className="flex justify-end gap-2 pt-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDashboardModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={busy}>
                  {busy
                    ? "Saving..."
                    : dashboardModalMode === "CREATE"
                    ? "Create Dashboard"
                    : "Save Changes"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Gadget Modal (with Choice Card pattern from the card guide) */}
      {addGadgetOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border bg-card p-6 text-card-foreground shadow-xl">
            <h2 className="text-lg font-semibold">
              Add Chart Gadget to Dashboard
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Choose a chart gadget type and configure its scope and display width.
            </p>

            <form onSubmit={handleAddGadgetSubmit} className="mt-4 space-y-4">
              {/* Choice Cards (<label class="gadget-choice-card"> with direct child <input type="radio">) */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {GADGET_CATALOG.map((item) => (
                  <label
                    key={item.type}
                    className="gadget-choice-card flex cursor-pointer items-start gap-2.5 rounded-lg bg-muted/40 p-3 text-xs transition-colors hover:bg-muted/70"
                  >
                    <input
                      type="radio"
                      name="gadgetType"
                      value={item.type}
                      checked={selectedGadgetType === item.type}
                      onChange={() => handleSelectGadgetType(item.type)}
                      className="mt-0.5 h-4 w-4 shrink-0"
                    />
                    <div className="space-y-1">
                      <span className="font-semibold text-foreground">
                        {item.defaultTitle}
                      </span>
                      <p className="text-[11px] text-muted-foreground">
                        {item.description}
                      </p>
                    </div>
                  </label>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="add-gadget-title">Gadget Title</Label>
                  <Input
                    id="add-gadget-title"
                    required
                    minLength={2}
                    maxLength={80}
                    value={gadgetTitle}
                    onChange={(e) => setGadgetTitle(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="add-gadget-size">Column Width</Label>
                  <select
                    id="add-gadget-size"
                    value={gadgetSize}
                    onChange={(e) =>
                      setGadgetSize(e.target.value as DashboardGadgetSize)
                    }
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  >
                    <option value="HALF">Half Width (1 Column)</option>
                    <option value="FULL">Full Width (2 Columns)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="add-gadget-project">
                    Project Scope (optional)
                  </Label>
                  <select
                    id="add-gadget-project"
                    value={gadgetProjectId}
                    onChange={(e) => setGadgetProjectId(e.target.value)}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  >
                    <option value="">All Workspace Projects</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.key})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="add-gadget-days">Lookback Window</Label>
                  <select
                    id="add-gadget-days"
                    value={gadgetDaysRange}
                    onChange={(e) => setGadgetDaysRange(Number(e.target.value))}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  >
                    <option value={7}>Last 7 Days</option>
                    <option value={14}>Last 14 Days</option>
                    <option value={30}>Last 30 Days</option>
                    <option value={60}>Last 60 Days</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setAddGadgetOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={busy}>
                  {busy ? "Adding..." : "Add Gadget"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Configure Existing Gadget Modal */}
      {editingGadget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-xl border bg-card p-6 text-card-foreground shadow-xl">
            <h2 className="text-lg font-semibold">
              Configure Gadget: {editingGadget.title}
            </h2>
            <form onSubmit={handleSaveConfigureGadget} className="mt-4 space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="edit-gadget-title">Gadget Title</Label>
                <Input
                  id="edit-gadget-title"
                  required
                  minLength={2}
                  maxLength={80}
                  value={gadgetTitle}
                  onChange={(e) => setGadgetTitle(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="edit-gadget-size">Column Width</Label>
                <select
                  id="edit-gadget-size"
                  value={gadgetSize}
                  onChange={(e) =>
                    setGadgetSize(e.target.value as DashboardGadgetSize)
                  }
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="HALF">Half Width (1 Column)</option>
                  <option value="FULL">Full Width (2 Columns)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="edit-gadget-project">Project Filter</Label>
                <select
                  id="edit-gadget-project"
                  value={gadgetProjectId}
                  onChange={(e) => setGadgetProjectId(e.target.value)}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="">All Workspace Projects</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.key})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="edit-gadget-sprint">
                  Sprint Filter (for Burndown / Burnup / Sprint Report)
                </Label>
                <select
                  id="edit-gadget-sprint"
                  value={gadgetSprintId}
                  onChange={(e) => setGadgetSprintId(e.target.value)}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="">Auto (Active or Latest Sprint)</option>
                  {sprints
                    .filter(
                      (s) => !gadgetProjectId || s.projectId === gadgetProjectId
                    )
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.projectKey} • {s.status})
                      </option>
                    ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="edit-gadget-days">Lookback Window</Label>
                <select
                  id="edit-gadget-days"
                  value={gadgetDaysRange}
                  onChange={(e) => setGadgetDaysRange(Number(e.target.value))}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value={7}>Last 7 Days</option>
                  <option value={14}>Last 14 Days</option>
                  <option value={30}>Last 30 Days</option>
                  <option value={60}>Last 60 Days</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingGadget(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={busy}>
                  {busy ? "Saving..." : "Save Settings"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

