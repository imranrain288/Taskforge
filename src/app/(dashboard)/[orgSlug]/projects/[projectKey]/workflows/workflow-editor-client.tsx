"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  GitMerge,
  Plus,
  Trash2,
  Pencil,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  CheckCircle2,
} from "lucide-react";
import {
  Role,
  StatusCategory,
  IssueResolution,
} from "@prisma/client";
import { toast } from "sonner";
import {
  WORKFLOW_REQUIRED_FIELD_OPTIONS,
  STATUS_COLORS,
  ISSUE_RESOLUTION_OPTIONS,
} from "@/lib/utils";
import {
  createWorkflowStatusAction,
  updateWorkflowStatusAction,
  deleteWorkflowStatusAction,
  createWorkflowTransitionAction,
  updateWorkflowTransitionAction,
  deleteWorkflowTransitionAction,
  resetDefaultWorkflowAction,
} from "@/actions/workflow.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { IssueStatusBadge } from "@/components/issues/issue-badges";
import type { WorkflowTransitionItem } from "@/components/workflows/transition-modal";

export interface WorkflowStatusItem {
  id: string;
  name: string;
  key: string;
  category: StatusCategory;
  color: string;
  order: number;
  issueCount: number;
}

interface WorkflowEditorClientProps {
  orgSlug: string;
  userRole: Role;
  canManage: boolean;
  project: {
    id: string;
    key: string;
    name: string;
  };
  statuses: WorkflowStatusItem[];
  transitions: WorkflowTransitionItem[];
}

export function WorkflowEditorClient({
  orgSlug,
  userRole,
  canManage,
  project,
  statuses,
  transitions,
}: WorkflowEditorClientProps) {
  const router = useRouter();

  // Status creation state
  const [statusModalOpen, setStatusModalOpen] = React.useState(false);
  const [statusName, setStatusName] = React.useState("");
  const [statusKey, setStatusKey] = React.useState("");
  const [statusCategory, setStatusCategory] = React.useState<StatusCategory>(
    StatusCategory.IN_PROGRESS
  );
  const [statusColor, setStatusColor] = React.useState("blue");
  const [statusOrder, setStatusOrder] = React.useState<number>(statuses.length);
  const [savingStatus, setSavingStatus] = React.useState(false);

  // Edit status modal state
  const [editingStatus, setEditingStatus] =
    React.useState<WorkflowStatusItem | null>(null);

  // Transition modal state (Create / Edit)
  const [transitionModalOpen, setTransitionModalOpen] = React.useState(false);
  const [editingTransitionId, setEditingTransitionId] = React.useState<
    string | null
  >(null);
  const [trName, setTrName] = React.useState("");
  const [trFrom, setTrFrom] = React.useState("TODO");
  const [trTo, setTrTo] = React.useState("IN_PROGRESS");
  const [trRoles, setTrRoles] = React.useState<Role[]>([
    Role.OWNER,
    Role.ADMIN,
    Role.MEMBER,
  ]);
  const [trOnlyAssignee, setTrOnlyAssignee] = React.useState(false);
  const [trOnlyReporter, setTrOnlyReporter] = React.useState(false);
  const [trRequiredFields, setTrRequiredFields] = React.useState<string[]>([]);
  const [trRequireSubtasks, setTrRequireSubtasks] = React.useState(false);
  const [trRequireNoBlockers, setTrRequireNoBlockers] = React.useState(false);
  const [trAutoAssign, setTrAutoAssign] = React.useState<
    "NONE" | "CURRENT_USER" | "PROJECT_LEAD" | "UNASSIGN"
  >("NONE");
  const [trAutoResolution, setTrAutoResolution] = React.useState<string>("");
  const [trClearResolution, setTrClearResolution] = React.useState(false);
  const [trClearEstimate, setTrClearEstimate] = React.useState(false);
  const [savingTransition, setSavingTransition] = React.useState(false);

  const openNewTransitionModal = () => {
    setEditingTransitionId(null);
    setTrName("");
    setTrFrom(statuses[0]?.key || "TODO");
    setTrTo(statuses[1]?.key || "DONE");
    setTrRoles([Role.OWNER, Role.ADMIN, Role.MEMBER]);
    setTrOnlyAssignee(false);
    setTrOnlyReporter(false);
    setTrRequiredFields([]);
    setTrRequireSubtasks(false);
    setTrRequireNoBlockers(false);
    setTrAutoAssign("NONE");
    setTrAutoResolution("");
    setTrClearResolution(false);
    setTrClearEstimate(false);
    setTransitionModalOpen(true);
  };

  const openEditTransitionModal = (tr: WorkflowTransitionItem) => {
    setEditingTransitionId(tr.id);
    setTrName(tr.name);
    setTrFrom(tr.fromStatusKey);
    setTrTo(tr.toStatusKey);
    setTrRoles(tr.allowedRoles);
    setTrOnlyAssignee(tr.onlyAssignee);
    setTrOnlyReporter(tr.onlyReporter);
    setTrRequiredFields(tr.requiredFields);
    setTrRequireSubtasks(tr.requireSubtasksClosed);
    setTrRequireNoBlockers(tr.requireNoBlockerLinks);
    setTrAutoAssign(
      tr.autoAssignTo as "NONE" | "CURRENT_USER" | "PROJECT_LEAD" | "UNASSIGN"
    );
    setTrAutoResolution(tr.autoSetResolution || "");
    setTrClearResolution(tr.clearResolution);
    setTrClearEstimate(tr.clearRemainingEstimate);
    setTransitionModalOpen(true);
  };

  const handleStatusNameChange = (val: string) => {
    setStatusName(val);
    setStatusKey(
      val
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 29)
    );
  };

  const handleCreateStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingStatus(true);
    const res = await createWorkflowStatusAction({
      projectId: project.id,
      name: statusName,
      key: statusKey,
      category: statusCategory,
      color: statusColor,
      order: statusOrder,
    });
    setSavingStatus(false);

    if (!res.success) {
      toast.error(res.error || "Failed to create status.");
      return;
    }

    toast.success(res.message);
    setStatusModalOpen(false);
    setStatusName("");
    setStatusKey("");
    router.refresh();
  };

  const handleUpdateStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStatus) return;
    setSavingStatus(true);
    const res = await updateWorkflowStatusAction({
      statusId: editingStatus.id,
      name: editingStatus.name,
      category: editingStatus.category,
      color: editingStatus.color,
      order: editingStatus.order,
    });
    setSavingStatus(false);

    if (!res.success) {
      toast.error(res.error || "Failed to update status.");
      return;
    }

    toast.success(res.message);
    setEditingStatus(null);
    router.refresh();
  };

  const handleDeleteStatus = async (statusId: string) => {
    const res = await deleteWorkflowStatusAction(statusId);
    if (!res.success) {
      toast.error(res.error || "Could not delete status.");
      return;
    }
    toast.success(res.message);
    router.refresh();
  };

  const handleSaveTransition = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingTransition(true);

    const payload = {
      name: trName,
      fromStatusKey: trFrom,
      toStatusKey: trTo,
      allowedRoles: trRoles,
      onlyAssignee: trOnlyAssignee,
      onlyReporter: trOnlyReporter,
      requiredFields: trRequiredFields,
      requireSubtasksClosed: trRequireSubtasks,
      requireNoBlockerLinks: trRequireNoBlockers,
      autoAssignTo: trAutoAssign,
      autoSetResolution: trAutoResolution
        ? (trAutoResolution as IssueResolution)
        : null,
      clearResolution: trClearResolution,
      clearRemainingEstimate: trClearEstimate,
    };

    const res = editingTransitionId
      ? await updateWorkflowTransitionAction({
          transitionId: editingTransitionId,
          ...payload,
        })
      : await createWorkflowTransitionAction({
          projectId: project.id,
          ...payload,
        });

    setSavingTransition(false);

    if (!res.success) {
      toast.error(res.error || "Failed to save transition.");
      return;
    }

    toast.success(res.message);
    setTransitionModalOpen(false);
    router.refresh();
  };

  const handleDeleteTransition = async (transitionId: string) => {
    const res = await deleteWorkflowTransitionAction(transitionId);
    if (!res.success) {
      toast.error(res.error || "Could not delete transition.");
      return;
    }
    toast.success(res.message);
    router.refresh();
  };

  const handleResetWorkflow = async () => {
    const res = await resetDefaultWorkflowAction(project.id);
    if (!res.success) {
      toast.error(res.error || "Failed to reset workflow.");
      return;
    }
    toast.success(res.message);
    router.refresh();
  };

  const toggleRole = (role: Role) => {
    setTrRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]
    );
  };

  const toggleReqField = (fieldKey: string) => {
    setTrRequiredFields((prev) =>
      prev.includes(fieldKey)
        ? prev.filter((f) => f !== fieldKey)
        : [...prev, fieldKey]
    );
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" asChild className="-ml-2">
              <Link href={`/${orgSlug}/projects/${project.key}`}>
                <ArrowLeft className="mr-1.5 h-4 w-4" />
                Back to {project.key}
              </Link>
            </Button>
            <Badge variant="outline" className="font-mono font-bold">
              {project.key}
            </Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">
            Workflow Editor & Transition Rules
          </h1>
          <p className="text-sm text-muted-foreground">
            Customize statuses, transitions, permission rules, validators, and
            post-actions for {project.name}. Your role:{" "}
            <strong>{userRole}</strong>
          </p>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleResetWorkflow}>
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
              Reset Default Workflow
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setStatusOrder(statuses.length);
                setStatusModalOpen(true);
              }}
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              Add Custom Status
            </Button>
            <Button size="sm" onClick={openNewTransitionModal}>
              <GitMerge className="mr-1.5 h-3.5 w-3.5" />
              New Transition Rule
            </Button>
          </div>
        )}
      </div>

      {/* Visual Workflow Pipeline */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            Workflow Statuses Pipeline ({statuses.length})
          </CardTitle>
          <CardDescription>
            Ordered columns for {project.key}. Categories map custom statuses to
            To Do, In Progress, or Done states.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {statuses.map((st, idx) => (
              <div
                key={st.id}
                className="relative flex flex-col justify-between rounded-xl border bg-muted/20 p-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase text-muted-foreground">
                      Step {idx + 1} • {st.category.replace(/_/g, " ")}
                    </span>
                    <Badge variant="secondary" className="text-[10px]">
                      {st.issueCount} issue(s)
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2">
                    <IssueStatusBadge
                      status={st.key}
                      customLabel={st.name}
                      customColor={st.color}
                    />
                    <span className="font-mono text-xs text-muted-foreground">
                      ({st.key})
                    </span>
                  </div>
                </div>

                {canManage && (
                  <div className="mt-4 flex items-center justify-end gap-1 border-t pt-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() => setEditingStatus(st)}
                    >
                      <Pencil className="mr-1 h-3 w-3" />
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs text-destructive hover:text-destructive"
                      onClick={() => handleDeleteStatus(st.id)}
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Transitions, Rules, Validators & Post-Actions Matrix */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Workflow Transitions, Rules & Post-Actions ({transitions.length})
          </CardTitle>
          <CardDescription>
            Every transition rule, required field, validator, and post-action is
            enforced on the server before moving an issue.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {transitions.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No workflow transitions defined.
            </p>
          ) : (
            <div className="divide-y rounded-lg border">
              {transitions.map((tr) => {
                const fromStatusObj = statuses.find(
                  (s) => s.key === tr.fromStatusKey
                );
                const toStatusObj = statuses.find(
                  (s) => s.key === tr.toStatusKey
                );

                return (
                  <div
                    key={tr.id}
                    className="flex flex-col justify-between gap-4 p-4 lg:flex-row lg:items-center"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-semibold text-foreground">
                          {tr.name}
                        </span>
                        <div className="flex items-center gap-1.5 rounded-md border bg-muted/40 px-2.5 py-1 text-xs">
                          {tr.fromStatusKey === "*" ? (
                            <Badge variant="outline" className="text-[10px]">
                              * Any Status
                            </Badge>
                          ) : (
                            <IssueStatusBadge
                              status={tr.fromStatusKey}
                              customLabel={fromStatusObj?.name}
                              customColor={fromStatusObj?.color}
                            />
                          )}
                          <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                          <IssueStatusBadge
                            status={tr.toStatusKey}
                            customLabel={toStatusObj?.name}
                            customColor={toStatusObj?.color}
                          />
                        </div>
                      </div>

                      {/* Rules, Required Fields, Validators & Post-Actions Badges */}
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <Badge variant="secondary" className="gap-1 text-[10px]">
                          <ShieldCheck className="h-3 w-3 text-primary" />
                          Roles: {tr.allowedRoles.join(", ")}
                        </Badge>
                        {tr.onlyAssignee && (
                          <Badge variant="outline" className="text-[10px]">
                            Only Assignee
                          </Badge>
                        )}
                        {tr.onlyReporter && (
                          <Badge variant="outline" className="text-[10px]">
                            Only Reporter
                          </Badge>
                        )}
                        {tr.requiredFields.length > 0 && (
                          <Badge variant="outline" className="text-[10px]">
                            Required: {tr.requiredFields.join(", ")}
                          </Badge>
                        )}
                        {tr.requireSubtasksClosed && (
                          <Badge variant="outline" className="text-[10px]">
                            Validator: Sub-tasks Closed
                          </Badge>
                        )}
                        {tr.requireNoBlockerLinks && (
                          <Badge variant="outline" className="text-[10px]">
                            Validator: No Active Blockers
                          </Badge>
                        )}
                        {tr.autoAssignTo !== "NONE" && (
                          <Badge
                            variant="default"
                            className="gap-1 bg-primary/15 text-primary hover:bg-primary/20 text-[10px]"
                          >
                            <Sparkles className="h-3 w-3" />
                            Post: Auto-assign ({tr.autoAssignTo})
                          </Badge>
                        )}
                        {tr.autoSetResolution && (
                          <Badge
                            variant="default"
                            className="gap-1 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px]"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            Post: Set Resolution ({tr.autoSetResolution})
                          </Badge>
                        )}
                        {tr.clearResolution && (
                          <Badge variant="outline" className="text-[10px]">
                            Post: Clear Resolution
                          </Badge>
                        )}
                        {tr.clearRemainingEstimate && (
                          <Badge variant="outline" className="text-[10px]">
                            Post: Remaining Time = 0m
                          </Badge>
                        )}
                      </div>
                    </div>

                    {canManage && (
                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openEditTransitionModal(tr)}
                        >
                          <Pencil className="mr-1.5 h-3.5 w-3.5" />
                          Edit Rule
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-destructive hover:text-destructive"
                          onClick={() => handleDeleteTransition(tr.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Create Custom Status Dialog */}
      <Dialog open={statusModalOpen} onOpenChange={setStatusModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Custom Status</DialogTitle>
            <DialogDescription>
              Add a new workflow status to {project.key}.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateStatus} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="st-name">Status Display Name *</Label>
              <Input
                id="st-name"
                placeholder="e.g. QA Testing, Blocked, Staging"
                value={statusName}
                onChange={(e) => handleStatusNameChange(e.target.value)}
                required
                minLength={2}
              />
              <div className="error-msg">
                Status name must be at least 2 characters.
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="st-key">Status Key *</Label>
              <span
                id="st-key-hint"
                className="block text-xs text-muted-foreground"
              >
                Format: Uppercase letters, numbers, and underscores (2–30 chars)
              </span>
              <Input
                id="st-key"
                placeholder="QA_TESTING"
                value={statusKey}
                onChange={(e) =>
                  setStatusKey(
                    e.target.value
                      .toUpperCase()
                      .replace(/[^A-Z0-9_]/g, "")
                  )
                }
                pattern="[A-Z][A-Z0-9_]{1,29}"
                aria-describedby="st-key-hint"
                required
                className="font-mono uppercase"
              />
              <div className="error-msg">
                Status key must start with a letter and use uppercase A-Z, 0-9,
                or _.
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="st-cat">Category</Label>
                <select
                  id="st-cat"
                  value={statusCategory}
                  onChange={(e) =>
                    setStatusCategory(e.target.value as StatusCategory)
                  }
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value={StatusCategory.TODO}>To Do</option>
                  <option value={StatusCategory.IN_PROGRESS}>
                    In Progress
                  </option>
                  <option value={StatusCategory.DONE}>Done</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="st-color">Badge Color</Label>
                <select
                  id="st-color"
                  value={statusColor}
                  onChange={(e) => setStatusColor(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {STATUS_COLORS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="st-order">Column Order</Label>
                <Input
                  id="st-order"
                  type="number"
                  min={0}
                  max={100}
                  value={statusOrder}
                  onChange={(e) => setStatusOrder(Number(e.target.value))}
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setStatusModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={savingStatus}>
                {savingStatus ? "Creating..." : "Create Status"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Custom Status Dialog */}
      <Dialog
        open={Boolean(editingStatus)}
        onOpenChange={(open) => !open && setEditingStatus(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Status ({editingStatus?.key})</DialogTitle>
          </DialogHeader>
          {editingStatus && (
            <form onSubmit={handleUpdateStatus} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="edit-st-name">Status Name</Label>
                <Input
                  id="edit-st-name"
                  value={editingStatus.name}
                  onChange={(e) =>
                    setEditingStatus({ ...editingStatus, name: e.target.value })
                  }
                  required
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="edit-st-cat">Category</Label>
                  <select
                    id="edit-st-cat"
                    value={editingStatus.category}
                    onChange={(e) =>
                      setEditingStatus({
                        ...editingStatus,
                        category: e.target.value as StatusCategory,
                      })
                    }
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value={StatusCategory.TODO}>To Do</option>
                    <option value={StatusCategory.IN_PROGRESS}>
                      In Progress
                    </option>
                    <option value={StatusCategory.DONE}>Done</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="edit-st-color">Color</Label>
                  <select
                    id="edit-st-color"
                    value={editingStatus.color}
                    onChange={(e) =>
                      setEditingStatus({
                        ...editingStatus,
                        color: e.target.value,
                      })
                    }
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    {STATUS_COLORS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="edit-st-order">Order</Label>
                  <Input
                    id="edit-st-order"
                    type="number"
                    min={0}
                    max={100}
                    value={editingStatus.order}
                    onChange={(e) =>
                      setEditingStatus({
                        ...editingStatus,
                        order: Number(e.target.value),
                      })
                    }
                  />
                </div>
              </div>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingStatus(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={savingStatus}>
                  Save Changes
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Create / Edit Workflow Transition Dialog */}
      <Dialog open={transitionModalOpen} onOpenChange={setTransitionModalOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingTransitionId
                ? "Edit Workflow Transition & Rules"
                : "Create Workflow Transition & Rules"}
            </DialogTitle>
            <DialogDescription>
              Configure source/target status, who can move the issue, required
              fields, validators, and post-actions.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveTransition} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="tr-name">Transition Name *</Label>
                <Input
                  id="tr-name"
                  placeholder="e.g. Start Work, Approve & Resolve"
                  value={trName}
                  onChange={(e) => setTrName(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="tr-from">From Status</Label>
                <select
                  id="tr-from"
                  value={trFrom}
                  onChange={(e) => setTrFrom(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="*">* (Any Status / Global)</option>
                  {statuses.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.name} ({s.key})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="tr-to">To Status</Label>
                <select
                  id="tr-to"
                  value={trTo}
                  onChange={(e) => setTrTo(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {statuses.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.name} ({s.key})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 1. Who can move an issue */}
            <div className="space-y-3 rounded-lg border bg-muted/20 p-3.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-foreground">
                1. Permissions: Who Can Move an Issue
              </p>
              <div className="flex flex-wrap gap-2">
                {([Role.OWNER, Role.ADMIN, Role.MEMBER, Role.VIEWER] as const).map(
                  (r) => {
                    const active = trRoles.includes(r);
                    return (
                      <button
                        key={r}
                        type="button"
                        onClick={() => toggleRole(r)}
                      >
                        <Badge variant={active ? "default" : "outline"}>
                          {r}
                        </Badge>
                      </button>
                    );
                  }
                )}
              </div>
              <div className="flex flex-wrap gap-4 pt-1 text-xs">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={trOnlyAssignee}
                    onChange={(e) => setTrOnlyAssignee(e.target.checked)}
                  />
                  <span>Restrict to current Assignee only</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={trOnlyReporter}
                    onChange={(e) => setTrOnlyReporter(e.target.checked)}
                  />
                  <span>Restrict to Issue Reporter only</span>
                </label>
              </div>
            </div>

            {/* 2. Required Fields & Validators */}
            <div className="space-y-3 rounded-lg border bg-muted/20 p-3.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-foreground">
                2. Required Fields & Transition Validators
              </p>
              <div className="grid gap-2 sm:grid-cols-2 text-xs">
                {WORKFLOW_REQUIRED_FIELD_OPTIONS.map((f) => (
                  <label key={f.key} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={trRequiredFields.includes(f.key)}
                      onChange={() => toggleReqField(f.key)}
                    />
                    <span>Require {f.label}</span>
                  </label>
                ))}
              </div>
              <div className="flex flex-wrap gap-4 border-t pt-2.5 text-xs font-medium">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={trRequireSubtasks}
                    onChange={(e) => setTrRequireSubtasks(e.target.checked)}
                  />
                  <span>Validator: All Sub-tasks must be Done</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={trRequireNoBlockers}
                    onChange={(e) => setTrRequireNoBlockers(e.target.checked)}
                  />
                  <span>Validator: No unresolved Blocking issues</span>
                </label>
              </div>
            </div>

            {/* 3. Post-Actions on Transition */}
            <div className="space-y-3 rounded-lg border bg-muted/20 p-3.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-foreground">
                3. Post-Actions on Transition
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="tr-post-assign" className="text-xs">
                    Auto-Assign Action
                  </Label>
                  <select
                    id="tr-post-assign"
                    value={trAutoAssign}
                    onChange={(e) =>
                      setTrAutoAssign(
                        e.target.value as
                          | "NONE"
                          | "CURRENT_USER"
                          | "PROJECT_LEAD"
                          | "UNASSIGN"
                      )
                    }
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                  >
                    <option value="NONE">Keep Current Assignee</option>
                    <option value="CURRENT_USER">
                      Auto-assign to Current User (Actor)
                    </option>
                    <option value="PROJECT_LEAD">
                      Auto-assign to Project Lead
                    </option>
                    <option value="UNASSIGN">Unassign Issue</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="tr-post-res" className="text-xs">
                    Auto-Set Resolution
                  </Label>
                  <select
                    id="tr-post-res"
                    value={trAutoResolution}
                    onChange={(e) => setTrAutoResolution(e.target.value)}
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-xs"
                  >
                    <option value="">Do Not Auto-Set</option>
                    {ISSUE_RESOLUTION_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        Set Resolution: {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap gap-4 pt-1 text-xs">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={trClearResolution}
                    onChange={(e) => setTrClearResolution(e.target.checked)}
                  />
                  <span>Clear Resolution (for Reopen transitions)</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={trClearEstimate}
                    onChange={(e) => setTrClearEstimate(e.target.checked)}
                  />
                  <span>Set Remaining Time Estimate to 0m</span>
                </label>
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setTransitionModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={savingTransition}>
                {savingTransition ? "Saving..." : "Save Transition Rule"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

