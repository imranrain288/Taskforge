"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  Zap,
  Plus,
  Play,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  History,
  X,
} from "lucide-react";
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
  getAutomationRulesAction,
  createAutomationRuleAction,
  toggleAutomationRuleAction,
  deleteAutomationRuleAction,
  getAutomationRunsAction,
} from "@/actions/automation.actions";

interface AutomationRulesTabProps {
  organizationId: string;
  orgSlug: string;
  projects: Array<{ id: string; name: string; key: string }>;
  members: Array<{ id: string; name: string | null; email: string }>;
  canManage: boolean;
}

export function AutomationRulesTab({
  organizationId,
  orgSlug,
  projects,
  members,
  canManage,
}: AutomationRulesTabProps) {
  const [rules, setRules] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [createModalOpen, setCreateModalOpen] = React.useState(false);
  const [runsModalOpen, setRunsModalOpen] = React.useState(false);
  const [selectedRule, setSelectedRule] = React.useState<any>(null);
  const [runs, setRuns] = React.useState<any[]>([]);
  const [loadingRuns, setLoadingRuns] = React.useState(false);

  // Form states
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [projectId, setProjectId] = React.useState("");
  const [trigger, setTrigger] = React.useState("ISSUE_CREATED");
  const [conditions, setConditions] = React.useState<
    Array<{ field: string; operator: string; value: string }>
  >([{ field: "type", operator: "EQUALS", value: "BUG" }]);
  const [actions, setActions] = React.useState<
    Array<{ type: string; value: string }>
  >([{ type: "SET_PRIORITY", value: "HIGH" }]);
  const [submitting, setSubmitting] = React.useState(false);

  const dialogRef = React.useRef<HTMLDialogElement>(null);
  const runsDialogRef = React.useRef<HTMLDialogElement>(null);

  const fetchRules = React.useCallback(async () => {
    setLoading(true);
    const res = await getAutomationRulesAction(orgSlug);
    if (res.success && res.data) {
      setRules(res.data.rules);
    }
    setLoading(false);
  }, [orgSlug]);

  React.useEffect(() => {
    fetchRules();
  }, [fetchRules]);

  // Handle native <dialog> with closedby="any" and click-backdrop fallback
  React.useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (createModalOpen) {
      if (!dialog.open) dialog.showModal();
    } else {
      if (dialog.open) dialog.close();
    }

    const handleBackdropClick = (e: MouseEvent) => {
      if (e.target === dialog) {
        const rect = dialog.getBoundingClientRect();
        const isInDialog =
          rect.top <= e.clientY &&
          e.clientY <= rect.top + rect.height &&
          rect.left <= e.clientX &&
          e.clientX <= rect.left + rect.width;
        if (!isInDialog) setCreateModalOpen(false);
      }
    };

    dialog.addEventListener("click", handleBackdropClick);
    return () => dialog.removeEventListener("click", handleBackdropClick);
  }, [createModalOpen]);

  // Handle runs dialog
  React.useEffect(() => {
    const dialog = runsDialogRef.current;
    if (!dialog) return;

    if (runsModalOpen) {
      if (!dialog.open) dialog.showModal();
    } else {
      if (dialog.open) dialog.close();
    }

    const handleBackdropClick = (e: MouseEvent) => {
      if (e.target === dialog) {
        const rect = dialog.getBoundingClientRect();
        const isInDialog =
          rect.top <= e.clientY &&
          e.clientY <= rect.top + rect.height &&
          rect.left <= e.clientX &&
          e.clientX <= rect.left + rect.width;
        if (!isInDialog) setRunsModalOpen(false);
      }
    };

    dialog.addEventListener("click", handleBackdropClick);
    return () => dialog.removeEventListener("click", handleBackdropClick);
  }, [runsModalOpen]);

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setSubmitting(true);
    const res = await createAutomationRuleAction({
      organizationId,
      projectId: projectId || undefined,
      name,
      description,
      trigger,
      conditions,
      actions,
      enabled: true,
    });
    setSubmitting(false);

    if (!res.success) {
      toast.error(res.error || "Failed to create rule.");
      return;
    }

    toast.success("Automation rule created!");
    setCreateModalOpen(false);
    setName("");
    setDescription("");
    fetchRules();
  };

  const handleToggle = async (ruleId: string, currentEnabled: boolean) => {
    const res = await toggleAutomationRuleAction(ruleId, !currentEnabled);
    if (!res.success) {
      toast.error(res.error || "Failed to toggle rule.");
      return;
    }
    toast.success(res.message);
    setRules((prev) =>
      prev.map((r) => (r.id === ruleId ? { ...r, enabled: !currentEnabled } : r))
    );
  };

  const handleDelete = async (ruleId: string) => {
    if (!confirm("Are you sure you want to delete this automation rule?")) return;
    const res = await deleteAutomationRuleAction(ruleId);
    if (!res.success) {
      toast.error(res.error || "Failed to delete rule.");
      return;
    }
    toast.success(res.message);
    setRules((prev) => prev.filter((r) => r.id !== ruleId));
  };

  const handleViewRuns = async (rule: any) => {
    setSelectedRule(rule);
    setRunsModalOpen(true);
    setLoadingRuns(true);
    const res = await getAutomationRunsAction(rule.id, 20);
    if (res.success && res.data) {
      setRuns(res.data.runs);
    }
    setLoadingRuns(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">Automation Rules</h2>
          <p className="text-sm text-muted-foreground">
            Automate actions when issues are created, transitioned, or updated.
          </p>
        </div>
        {canManage && (
          <Button size="sm" onClick={() => setCreateModalOpen(true)}>
            <Plus className="mr-1.5 h-4 w-4" />
            Create Rule
          </Button>
        )}
      </div>

      {loading ? (
        <div className="py-8 text-center text-sm text-muted-foreground">
          Loading automation rules...
        </div>
      ) : rules.length === 0 ? (
        <Card className="border-dashed py-12 text-center">
          <CardContent className="space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Zap className="h-6 w-6" />
            </div>
            <h3 className="font-medium">No automation rules yet</h3>
            <p className="mx-auto max-w-sm text-xs text-muted-foreground">
              Create rules like &ldquo;When a Bug is created, set priority High
              and notify Slack&rdquo; to streamline team workflows.
            </p>
            {canManage && (
              <Button size="sm" onClick={() => setCreateModalOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" />
                Build First Rule
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {rules.map((rule) => (
            <Card key={rule.id}>
              <CardHeader className="p-4 pb-2">
                <div className="flex items-start justify-between">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Zap
                        className={`h-4 w-4 ${
                          rule.enabled ? "text-amber-500" : "text-muted-foreground"
                        }`}
                      />
                      <CardTitle className="text-base font-medium">
                        {rule.name}
                      </CardTitle>
                      <Badge variant={rule.enabled ? "default" : "secondary"}>
                        {rule.enabled ? "Active" : "Disabled"}
                      </Badge>
                      {rule.project && (
                        <Badge variant="outline">{rule.project.key}</Badge>
                      )}
                    </div>
                    {rule.description && (
                      <CardDescription>{rule.description}</CardDescription>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleViewRuns(rule)}
                    >
                      <History className="mr-1 h-3.5 w-3.5" />
                      Runs ({rule.executionCount})
                    </Button>
                    {canManage && (
                      <>
                        <input
                          type="checkbox"
                          role="switch"
                          checked={rule.enabled}
                          onChange={() => handleToggle(rule.id, rule.enabled)}
                          className="h-4 w-7 cursor-pointer"
                          title="Toggle active"
                        />
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-destructive hover:bg-destructive/10"
                          onClick={() => handleDelete(rule.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-4 pt-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span>When:</span>
                  <Badge variant="outline" className="font-mono text-xs">
                    {rule.trigger}
                  </Badge>
                  <span>→</span>
                  <span>Conditions:</span>
                  {(rule.conditions as any[]).length === 0 ? (
                    <span className="italic">Always</span>
                  ) : (
                    (rule.conditions as any[]).map((c, idx) => (
                      <Badge key={idx} variant="secondary">
                        {c.field} {c.operator.toLowerCase()} {String(c.value || "")}
                      </Badge>
                    ))
                  )}
                  <span>→</span>
                  <span>Actions:</span>
                  {(rule.actions as any[]).map((a, idx) => (
                    <Badge key={idx} variant="default">
                      {a.type.replace("SET_", "")}: {String(a.value || "")}
                    </Badge>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* CREATE AUTOMATION RULE DIALOG */}
      <dialog
        ref={dialogRef}
        closedby="any"
        aria-labelledby="create-rule-title"
        className="w-full max-w-xl rounded-lg border bg-background p-0 shadow-xl backdrop:bg-black/50"
      >
        <div className="p-6">
          <div className="flex items-center justify-between border-b pb-3">
            <h3 id="create-rule-title" className="text-lg font-semibold">
              Create Automation Rule
            </h3>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setCreateModalOpen(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          <form onSubmit={handleCreateRule} className="space-y-4 pt-4">
            <div className="space-y-1.5">
              <Label htmlFor="rule-name">Rule Name</Label>
              <Input
                id="rule-name"
                placeholder="e.g. Auto-escalate Urgent Bugs"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="rule-project">Project Scope</Label>
                <select
                  id="rule-project"
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
                >
                  <option value="">All Projects (Workspace-wide)</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.key})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="rule-trigger">Trigger Event</Label>
                <select
                  id="rule-trigger"
                  value={trigger}
                  onChange={(e) => setTrigger(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
                >
                  <option value="ISSUE_CREATED">When Issue Created</option>
                  <option value="ISSUE_UPDATED">When Issue Updated</option>
                  <option value="ISSUE_TRANSITIONED">
                    When Status Transitioned
                  </option>
                  <option value="COMMENT_ADDED">When Comment Added</option>
                </select>
              </div>
            </div>

            {/* Conditions Section */}
            <div className="space-y-2 rounded-md border p-3">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  If Conditions (Optional)
                </Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() =>
                    setConditions((prev) => [
                      ...prev,
                      { field: "priority", operator: "EQUALS", value: "HIGH" },
                    ])
                  }
                >
                  <Plus className="mr-1 h-3 w-3" /> Add Condition
                </Button>
              </div>
              {conditions.map((cond, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <select
                    value={cond.field}
                    onChange={(e) => {
                      const updated = [...conditions];
                      updated[idx].field = e.target.value;
                      setConditions(updated);
                    }}
                    className="h-8 rounded border bg-background px-2 text-xs"
                  >
                    <option value="type">Issue Type</option>
                    <option value="priority">Priority</option>
                    <option value="status">Status</option>
                    <option value="summary">Summary</option>
                  </select>
                  <select
                    value={cond.operator}
                    onChange={(e) => {
                      const updated = [...conditions];
                      updated[idx].operator = e.target.value;
                      setConditions(updated);
                    }}
                    className="h-8 rounded border bg-background px-2 text-xs"
                  >
                    <option value="EQUALS">Equals</option>
                    <option value="NOT_EQUALS">Not Equals</option>
                    <option value="CONTAINS">Contains</option>
                  </select>
                  <Input
                    value={cond.value}
                    onChange={(e) => {
                      const updated = [...conditions];
                      updated[idx].value = e.target.value;
                      setConditions(updated);
                    }}
                    placeholder="Value (e.g. BUG, HIGH)"
                    className="h-8 text-xs"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-destructive"
                    onClick={() =>
                      setConditions((prev) => prev.filter((_, i) => i !== idx))
                    }
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </div>

            {/* Actions Section */}
            <div className="space-y-2 rounded-md border p-3">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Then Do Actions (At least one)
                </Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() =>
                    setActions((prev) => [
                      ...prev,
                      { type: "ADD_LABEL", value: "automated" },
                    ])
                  }
                >
                  <Plus className="mr-1 h-3 w-3" /> Add Action
                </Button>
              </div>
              {actions.map((act, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <select
                    value={act.type}
                    onChange={(e) => {
                      const updated = [...actions];
                      updated[idx].type = e.target.value;
                      setActions(updated);
                    }}
                    className="h-8 rounded border bg-background px-2 text-xs"
                  >
                    <option value="SET_PRIORITY">Set Priority</option>
                    <option value="SET_ASSIGNEE">Set Assignee</option>
                    <option value="SET_STATUS">Set Status</option>
                    <option value="ADD_LABEL">Add Label</option>
                    <option value="ADD_COMMENT">Add Comment</option>
                    <option value="SEND_SLACK">Notify Slack</option>
                  </select>
                  {act.type === "SET_ASSIGNEE" ? (
                    <select
                      value={act.value}
                      onChange={(e) => {
                        const updated = [...actions];
                        updated[idx].value = e.target.value;
                        setActions(updated);
                      }}
                      className="h-8 flex-1 rounded border bg-background px-2 text-xs"
                    >
                      <option value="">Select Assignee...</option>
                      {members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name || m.email}
                        </option>
                      ))}
                    </select>
                  ) : act.type === "SET_PRIORITY" ? (
                    <select
                      value={act.value}
                      onChange={(e) => {
                        const updated = [...actions];
                        updated[idx].value = e.target.value;
                        setActions(updated);
                      }}
                      className="h-8 flex-1 rounded border bg-background px-2 text-xs"
                    >
                      <option value="HIGHEST">HIGHEST</option>
                      <option value="HIGH">HIGH</option>
                      <option value="MEDIUM">MEDIUM</option>
                      <option value="LOW">LOW</option>
                      <option value="LOWEST">LOWEST</option>
                    </select>
                  ) : (
                    <Input
                      value={act.value}
                      onChange={(e) => {
                        const updated = [...actions];
                        updated[idx].value = e.target.value;
                        setActions(updated);
                      }}
                      placeholder="Value / text / status"
                      className="h-8 flex-1 text-xs"
                    />
                  )}
                  {actions.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-destructive"
                      onClick={() =>
                        setActions((prev) => prev.filter((_, i) => i !== idx))
                      }
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCreateModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={submitting}>
                {submitting ? "Saving..." : "Create Rule"}
              </Button>
            </div>
          </form>
        </div>
      </dialog>

      {/* EXECUTION RUNS DIALOG */}
      <dialog
        ref={runsDialogRef}
        closedby="any"
        aria-labelledby="runs-title"
        className="w-full max-w-lg rounded-lg border bg-background p-0 shadow-xl backdrop:bg-black/50"
      >
        <div className="p-6">
          <div className="flex items-center justify-between border-b pb-3">
            <div>
              <h3 id="runs-title" className="text-base font-semibold">
                Execution History: {selectedRule?.name}
              </h3>
              <p className="text-xs text-muted-foreground">
                Recent rule evaluation triggers and results
              </p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setRunsModalOpen(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          <div className="mt-4 max-h-80 space-y-2 overflow-y-auto">
            {loadingRuns ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                Loading runs...
              </p>
            ) : runs.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No runs recorded for this rule yet.
              </p>
            ) : (
              runs.map((run) => (
                <div
                  key={run.id}
                  className="flex items-start justify-between rounded border p-2.5 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 font-medium">
                      {run.status === "SUCCESS" ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5 text-destructive" />
                      )}
                      <span>{run.status}</span>
                      {run.issue && (
                        <span className="text-primary">[{run.issue.key}]</span>
                      )}
                    </div>
                    <p className="text-muted-foreground">{run.details}</p>
                  </div>
                  <span className="text-muted-foreground">
                    {new Date(run.createdAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </dialog>
    </div>
  );
}

