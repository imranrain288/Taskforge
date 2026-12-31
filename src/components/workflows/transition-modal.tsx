"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ShieldCheck,
  Sparkles,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { Role, IssueResolution } from "@prisma/client";
import { toast } from "sonner";
import { ISSUE_RESOLUTION_OPTIONS } from "@/lib/utils";
import { executeWorkflowTransitionAction } from "@/actions/workflow.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { IssueStatusBadge } from "@/components/issues/issue-badges";

export interface WorkflowTransitionItem {
  id: string;
  name: string;
  fromStatusKey: string;
  toStatusKey: string;
  allowedRoles: Role[];
  onlyAssignee: boolean;
  onlyReporter: boolean;
  requiredFields: string[];
  requireSubtasksClosed: boolean;
  requireNoBlockerLinks: boolean;
  autoAssignTo: string;
  autoSetResolution: IssueResolution | null;
  clearResolution: boolean;
  clearRemainingEstimate: boolean;
}

interface TransitionModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  transition: WorkflowTransitionItem | null;
  issue: {
    id: string;
    key: string;
    status: string;
    assigneeId: string;
    resolution: IssueResolution | null;
    storyPoints: number | null;
    dueDate: string;
    fixVersion: string;
    description: string;
  };
  members: { userId: string; name: string; email: string }[];
  availableVersions: string[];
}

export function TransitionModal({
  open,
  onOpenChange,
  transition,
  issue,
  members,
  availableVersions,
}: TransitionModalProps) {
  const router = useRouter();
  const [assigneeId, setAssigneeId] = React.useState(issue.assigneeId || "");
  const [resolution, setResolution] = React.useState<string>(
    transition?.autoSetResolution || issue.resolution || "DONE"
  );
  const [storyPoints, setStoryPoints] = React.useState<string>(
    issue.storyPoints !== null && issue.storyPoints !== undefined
      ? String(issue.storyPoints)
      : ""
  );
  const [dueDate, setDueDate] = React.useState(
    issue.dueDate ? issue.dueDate.slice(0, 10) : ""
  );
  const [fixVersion, setFixVersion] = React.useState(issue.fixVersion || "");
  const [description, setDescription] = React.useState(
    issue.description || ""
  );
  const [comment, setComment] = React.useState("");
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (transition) {
      setAssigneeId(issue.assigneeId || "");
      setResolution(
        transition.autoSetResolution || issue.resolution || "DONE"
      );
      setStoryPoints(
        issue.storyPoints !== null && issue.storyPoints !== undefined
          ? String(issue.storyPoints)
          : ""
      );
      setDueDate(issue.dueDate ? issue.dueDate.slice(0, 10) : "");
      setFixVersion(issue.fixVersion || "");
      setDescription(issue.description || "");
      setComment("");
    }
  }, [transition, issue]);

  if (!transition) return null;

  const req = new Set(transition.requiredFields);

  const handleExecute = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    const res = await executeWorkflowTransitionAction({
      issueId: issue.id,
      transitionId: transition.id,
      assigneeId: assigneeId || null,
      resolution:
        req.has("resolution") || transition.autoSetResolution
          ? (resolution as IssueResolution)
          : undefined,
      storyPoints: storyPoints !== "" ? Number(storyPoints) : null,
      dueDate: dueDate || null,
      fixVersion: fixVersion || null,
      description: description || null,
      comment: comment || "",
    });

    setLoading(false);

    if (!res.success) {
      toast.error(res.error || "Transition failed.");
      return;
    }

    toast.success(res.message);
    onOpenChange(false);
    router.refresh();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span>Execute Transition: {transition.name}</span>
          </DialogTitle>
          <DialogDescription>
            Move <strong>{issue.key}</strong> through the project workflow.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleExecute} className="space-y-4">
          {/* Status Transition Visual */}
          <div className="flex items-center justify-center gap-3 rounded-lg border bg-muted/30 p-3">
            <IssueStatusBadge status={issue.status} />
            <ArrowRight className="h-4 w-4 text-muted-foreground" />
            <IssueStatusBadge status={transition.toStatusKey} />
          </div>

          {/* Active Rules, Validators & Post-Actions Summary */}
          <div className="space-y-2 rounded-lg border bg-card p-3 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-foreground">
              <ShieldCheck className="h-3.5 w-3.5 text-primary" />
              <span>Server Rules & Validators</span>
            </div>
            <ul className="space-y-1 pl-5 text-muted-foreground list-disc">
              <li>Allowed Roles: {transition.allowedRoles.join(", ")}</li>
              {transition.onlyAssignee && (
                <li className="text-amber-600 dark:text-amber-400">
                  Restricted to Current Assignee only
                </li>
              )}
              {transition.onlyReporter && (
                <li className="text-amber-600 dark:text-amber-400">
                  Restricted to Issue Reporter only
                </li>
              )}
              {transition.requireSubtasksClosed && (
                <li>Validator: All sub-tasks must be in DONE status</li>
              )}
              {transition.requireNoBlockerLinks && (
                <li>Validator: No unresolved blocking issues allowed</li>
              )}
            </ul>

            {(transition.autoAssignTo !== "NONE" ||
              transition.autoSetResolution ||
              transition.clearResolution ||
              transition.clearRemainingEstimate) && (
              <div className="mt-2 border-t pt-2">
                <div className="flex items-center gap-1.5 font-semibold text-primary">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Automatic Post-Actions on Transition</span>
                </div>
                <ul className="mt-1 space-y-1 pl-5 text-muted-foreground list-disc">
                  {transition.autoAssignTo === "CURRENT_USER" && (
                    <li>Auto-assign issue to you</li>
                  )}
                  {transition.autoAssignTo === "PROJECT_LEAD" && (
                    <li>Auto-assign issue to Project Lead</li>
                  )}
                  {transition.autoAssignTo === "UNASSIGN" && (
                    <li>Unassign issue</li>
                  )}
                  {transition.autoSetResolution && (
                    <li>
                      Default resolution to{" "}
                      <strong>{transition.autoSetResolution}</strong>
                    </li>
                  )}
                  {transition.clearResolution && (
                    <li>Clear issue resolution (Reopen)</li>
                  )}
                  {transition.clearRemainingEstimate && (
                    <li>Set remaining time estimate to 0m</li>
                  )}
                </ul>
              </div>
            )}
          </div>

          {/* Required / Prompted Fields */}
          {(req.has("resolution") || Boolean(transition.autoSetResolution)) && (
            <div className="space-y-1.5">
              <Label htmlFor="tr-resolution">
                Resolution {req.has("resolution") && "*"}
              </Label>
              <select
                id="tr-resolution"
                value={resolution}
                onChange={(e) => setResolution(e.target.value)}
                required={req.has("resolution")}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {ISSUE_RESOLUTION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {req.has("assigneeId") && (
            <div className="space-y-1.5">
              <Label htmlFor="tr-assignee">Assignee *</Label>
              <select
                id="tr-assignee"
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
                required
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">Select Assignee...</option>
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.name} ({m.email})
                  </option>
                ))}
              </select>
            </div>
          )}

          {req.has("storyPoints") && (
            <div className="space-y-1.5">
              <Label htmlFor="tr-points">Story Points *</Label>
              <Input
                id="tr-points"
                type="number"
                min={0}
                max={100}
                value={storyPoints}
                onChange={(e) => setStoryPoints(e.target.value)}
                required
              />
            </div>
          )}

          {req.has("dueDate") && (
            <div className="space-y-1.5">
              <Label htmlFor="tr-duedate">Due Date *</Label>
              <Input
                id="tr-duedate"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                required
              />
            </div>
          )}

          {req.has("fixVersion") && (
            <div className="space-y-1.5">
              <Label htmlFor="tr-fixversion">Fix Version *</Label>
              <Input
                id="tr-fixversion"
                list="tr-versions-list"
                value={fixVersion}
                onChange={(e) => setFixVersion(e.target.value)}
                required
              />
              <datalist id="tr-versions-list">
                {availableVersions.map((v) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            </div>
          )}

          {req.has("description") && (
            <div className="space-y-1.5">
              <Label htmlFor="tr-desc">Description *</Label>
              <Textarea
                id="tr-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required
                rows={3}
              />
            </div>
          )}

          {/* Transition Comment (always available, required when req.has("comment")) */}
          <div className="space-y-1.5">
            <Label htmlFor="tr-comment">
              Transition Comment {req.has("comment") ? "*" : "(Optional)"}
            </Label>
            <Textarea
              id="tr-comment"
              placeholder={
                req.has("comment")
                  ? "Please provide a reason or note for this transition..."
                  : "Optional comment to record with this status change..."
              }
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              required={req.has("comment")}
              rows={2}
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={loading}>
              <CheckCircle2 className="mr-1.5 h-4 w-4" />
              {loading ? "Transitioning..." : `Run "${transition.name}"`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

