"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { IssueType, IssuePriority, IssueResolution } from "@prisma/client";
import { toast } from "sonner";
import { ISSUE_STATUS_OPTIONS, ISSUE_RESOLUTION_OPTIONS } from "@/lib/utils";
import {
  createIssueAction,
  updateIssueAction,
} from "@/actions/issue.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { RichTextEditor } from "./rich-text-editor";
import type { CustomFieldDefItem } from "./custom-fields-dialog";

export interface IssueFormInitialData {
  id?: string;
  summary?: string;
  description?: string;
  type?: IssueType;
  status?: string;
  priority?: IssuePriority;
  resolution?: IssueResolution | null;
  assigneeId?: string;
  epicId?: string;
  parentId?: string;
  sprintId?: string;
  labels?: string[];
  components?: string[];
  fixVersion?: string;
  startDate?: string;
  dueDate?: string;
  storyPoints?: number | null;
  originalEstimateMinutes?: number | null;
  remainingEstimateMinutes?: number | null;
  customFieldValues?: Record<string, unknown>;
}

interface IssueFormProps {
  projectId: string;
  orgSlug: string;
  projectKey: string;
  members: { userId: string; name: string; email: string }[];
  epics: { id: string; key: string; summary: string }[];
  parentCandidates: { id: string; key: string; summary: string; type: IssueType }[];
  sprints?: { id: string; name: string; status: string }[];
  availableComponents: string[];
  availableVersions: string[];
  customFields: CustomFieldDefItem[];
  workflowStatuses?: { key: string; name: string }[];
  initialData?: IssueFormInitialData;
  onSuccess?: (issueKey: string) => void;
  onCancel?: () => void;
}

export function IssueForm({
  projectId,
  orgSlug,
  projectKey,
  members,
  epics,
  parentCandidates,
  sprints = [],
  availableComponents,
  availableVersions,
  customFields,
  workflowStatuses,
  initialData,
  onSuccess,
  onCancel,
}: IssueFormProps) {
  const router = useRouter();
  const isEditing = Boolean(initialData?.id);

  const statusList =
    workflowStatuses && workflowStatuses.length > 0
      ? workflowStatuses.map((s) => ({ value: s.key, label: s.name }))
      : ISSUE_STATUS_OPTIONS;

  const [type, setType] = React.useState<IssueType>(
    initialData?.type || IssueType.TASK
  );
  const [status, setStatus] = React.useState<string>(
    initialData?.status || statusList[0]?.value || "TODO"
  );
  const [priority, setPriority] = React.useState<IssuePriority>(
    initialData?.priority || IssuePriority.MEDIUM
  );
  const [resolution, setResolution] = React.useState<string>(
    initialData?.resolution || ""
  );
  const [summary, setSummary] = React.useState(initialData?.summary || "");
  const [description, setDescription] = React.useState(
    initialData?.description || ""
  );
  const [assigneeId, setAssigneeId] = React.useState(
    initialData?.assigneeId || ""
  );
  const [epicId, setEpicId] = React.useState(initialData?.epicId || "");
  const [parentId, setParentId] = React.useState(initialData?.parentId || "");
  const [sprintId, setSprintId] = React.useState(initialData?.sprintId || "");
  const [storyPoints, setStoryPoints] = React.useState<string>(
    initialData?.storyPoints !== null && initialData?.storyPoints !== undefined
      ? String(initialData.storyPoints)
      : ""
  );
  const [startDate, setStartDate] = React.useState(
    initialData?.startDate ? initialData.startDate.slice(0, 10) : ""
  );
  const [dueDate, setDueDate] = React.useState(
    initialData?.dueDate ? initialData.dueDate.slice(0, 10) : ""
  );
  const [fixVersion, setFixVersion] = React.useState(
    initialData?.fixVersion || ""
  );
  const [labelsInput, setLabelsInput] = React.useState(
    (initialData?.labels || []).join(", ")
  );
  const [selectedComponents, setSelectedComponents] = React.useState<string[]>(
    initialData?.components || []
  );
  const [originalEstimateMinutes, setOriginalEstimateMinutes] =
    React.useState<string>(
      initialData?.originalEstimateMinutes !== null &&
        initialData?.originalEstimateMinutes !== undefined
        ? String(initialData.originalEstimateMinutes)
        : ""
    );
  const [customValues, setCustomValues] = React.useState<
    Record<string, unknown>
  >(initialData?.customFieldValues || {});
  const [loading, setLoading] = React.useState(false);

  const toggleComponent = (comp: string) => {
    setSelectedComponents((prev) =>
      prev.includes(comp) ? prev.filter((c) => c !== comp) : [...prev, comp]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    const labels = labelsInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const payload = {
      projectId,
      summary,
      description,
      type,
      status,
      priority,
      resolution: resolution ? (resolution as IssueResolution) : null,
      assigneeId: assigneeId || null,
      epicId: type !== IssueType.EPIC ? epicId || null : null,
      parentId: type === IssueType.SUBTASK ? parentId || null : null,
      sprintId: type !== IssueType.EPIC ? sprintId || null : null,
      labels,
      components: selectedComponents,
      fixVersion: fixVersion || null,
      startDate: startDate || null,
      dueDate: dueDate || null,
      storyPoints: storyPoints !== "" ? Number(storyPoints) : null,
      originalEstimateMinutes:
        originalEstimateMinutes !== ""
          ? Number(originalEstimateMinutes)
          : null,
      customFieldValues: customValues,
    };

    const res = isEditing
      ? await updateIssueAction({
          issueId: initialData!.id!,
          ...payload,
        })
      : await createIssueAction(payload);

    setLoading(false);

    if (!res.success || !res.data) {
      toast.error(res.error || "Failed to save issue.");
      return;
    }

    toast.success(res.message);
    router.refresh();
    if (onSuccess) {
      onSuccess(res.data.key);
    } else {
      router.push(`/${orgSlug}/projects/${projectKey}/issues/${res.data.key}`);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Row 1: Type, Status, Priority, Resolution */}
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor="issue-type">Issue Type</Label>
          <select
            id="issue-type"
            value={type}
            onChange={(e) => setType(e.target.value as IssueType)}
            className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
          >
            <option value={IssueType.EPIC}>Epic</option>
            <option value={IssueType.STORY}>Story</option>
            <option value={IssueType.TASK}>Task</option>
            <option value={IssueType.BUG}>Bug</option>
            <option value={IssueType.SUBTASK}>Sub-task</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="issue-status">Status</Label>
          <select
            id="issue-status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
          >
            {statusList.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="issue-priority">Priority</Label>
          <select
            id="issue-priority"
            value={priority}
            onChange={(e) => setPriority(e.target.value as IssuePriority)}
            className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
          >
            <option value={IssuePriority.HIGHEST}>Highest</option>
            <option value={IssuePriority.HIGH}>High</option>
            <option value={IssuePriority.MEDIUM}>Medium</option>
            <option value={IssuePriority.LOW}>Low</option>
            <option value={IssuePriority.LOWEST}>Lowest</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="issue-resolution">Resolution</Label>
          <select
            id="issue-resolution"
            value={resolution}
            onChange={(e) => setResolution(e.target.value)}
            className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
          >
            <option value="">Unresolved</option>
            {ISSUE_RESOLUTION_OPTIONS.map((resOpt) => (
              <option key={resOpt.value} value={resOpt.value}>
                {resOpt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Summary */}
      <div className="space-y-1.5">
        <Label htmlFor="issue-summary">Summary *</Label>
        <Input
          id="issue-summary"
          placeholder="Short, actionable summary of the work or bug"
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          required
          minLength={2}
        />
        <div className="error-msg">Summary must be at least 2 characters.</div>
      </div>

      {/* Rich-Text Description */}
      <div className="space-y-1.5">
        <Label htmlFor="issue-description">Description (Rich Text)</Label>
        <RichTextEditor
          id="issue-description"
          value={description}
          onChange={setDescription}
        />
      </div>

      {/* Assignee, Sprint, Epic Link, Parent Issue */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="issue-assignee">Assignee</Label>
          <select
            id="issue-assignee"
            value={assigneeId}
            onChange={(e) => setAssigneeId(e.target.value)}
            className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
          >
            <option value="">Unassigned</option>
            {members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.name} ({m.email})
              </option>
            ))}
          </select>
        </div>

        {type !== IssueType.EPIC && sprints.length > 0 && (
          <div className="space-y-1.5">
            <Label htmlFor="issue-sprint">Sprint</Label>
            <select
              id="issue-sprint"
              value={sprintId}
              onChange={(e) => setSprintId(e.target.value)}
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
            >
              <option value="">Backlog (No Sprint)</option>
              {sprints.map((sp) => (
                <option key={sp.id} value={sp.id}>
                  {sp.name} ({sp.status})
                </option>
              ))}
            </select>
          </div>
        )}

        {type !== IssueType.EPIC && (
          <div className="space-y-1.5">
            <Label htmlFor="issue-epic">Epic Link</Label>
            <select
              id="issue-epic"
              value={epicId}
              onChange={(e) => setEpicId(e.target.value)}
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
            >
              <option value="">No Epic</option>
              {epics.map((ep) => (
                <option key={ep.id} value={ep.id}>
                  {ep.key} — {ep.summary}
                </option>
              ))}
            </select>
          </div>
        )}

        {type === IssueType.SUBTASK && (
          <div className="space-y-1.5">
            <Label htmlFor="issue-parent">Parent Issue (Sub-task of)</Label>
            <select
              id="issue-parent"
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
            >
              <option value="">Select Parent Issue</option>
              {parentCandidates
                .filter((p) => p.id !== initialData?.id)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.key} ({p.type}) — {p.summary}
                  </option>
                ))}
            </select>
          </div>
        )}
      </div>

      {/* Story Points, Start Date, Due Date, Fix Version, Original Time Estimate */}
      <div className="grid gap-4 sm:grid-cols-5">
        <div className="space-y-1.5">
          <Label htmlFor="issue-points">Story Points</Label>
          <Input
            id="issue-points"
            type="number"
            min={0}
            max={100}
            placeholder="e.g. 3, 5, 8"
            value={storyPoints}
            onChange={(e) => setStoryPoints(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="issue-startdate">Start Date</Label>
          <Input
            id="issue-startdate"
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="issue-duedate">Due Date</Label>
          <Input
            id="issue-duedate"
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="issue-fixversion">Fix Version</Label>
          <Input
            id="issue-fixversion"
            list="fix-versions-list"
            placeholder="e.g. v1.0.0"
            value={fixVersion}
            onChange={(e) => setFixVersion(e.target.value)}
          />
          <datalist id="fix-versions-list">
            {availableVersions.map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="issue-estimate">Original Estimate (mins)</Label>
          <Input
            id="issue-estimate"
            type="number"
            min={0}
            placeholder="e.g. 120 (2h)"
            value={originalEstimateMinutes}
            onChange={(e) => setOriginalEstimateMinutes(e.target.value)}
          />
        </div>
      </div>

      {/* Labels & Components */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="issue-labels">Labels (comma-separated)</Label>
          <Input
            id="issue-labels"
            placeholder="security, customer-reported, q4"
            value={labelsInput}
            onChange={(e) => setLabelsInput(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label>Components</Label>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {availableComponents.map((comp) => {
              const active = selectedComponents.includes(comp);
              return (
                <button
                  key={comp}
                  type="button"
                  onClick={() => toggleComponent(comp)}
                  className="focus:outline-none"
                >
                  <Badge variant={active ? "default" : "outline"}>{comp}</Badge>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Dynamic Per-Project Custom Fields */}
      {customFields.length > 0 && (
        <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Project Custom Fields
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            {customFields.map((cf) => {
              const val =
                customValues[cf.fieldKey] !== undefined &&
                customValues[cf.fieldKey] !== null
                  ? String(customValues[cf.fieldKey])
                  : "";

              return (
                <div key={cf.id} className="space-y-1.5">
                  <Label htmlFor={`cf-${cf.fieldKey}`}>
                    {cf.name} {cf.required && "*"}
                  </Label>
                  {cf.fieldType === "SELECT" ? (
                    <select
                      id={`cf-${cf.fieldKey}`}
                      required={cf.required}
                      value={val}
                      onChange={(e) =>
                        setCustomValues((prev) => ({
                          ...prev,
                          [cf.fieldKey]: e.target.value,
                        }))
                      }
                      className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
                    >
                      <option value="">Select {cf.name}...</option>
                      {cf.options.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <Input
                      id={`cf-${cf.fieldKey}`}
                      type={
                        cf.fieldType === "NUMBER"
                          ? "number"
                          : cf.fieldType === "DATE"
                          ? "date"
                          : "text"
                      }
                      required={cf.required}
                      value={val}
                      onChange={(e) =>
                        setCustomValues((prev) => ({
                          ...prev,
                          [cf.fieldKey]: e.target.value,
                        }))
                      }
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center justify-end gap-2 border-t pt-4">
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" disabled={loading}>
          {loading
            ? isEditing
              ? "Saving..."
              : "Creating..."
            : isEditing
            ? "Save Issue Changes"
            : "Create Issue"}
        </Button>
      </div>
    </form>
  );
}
