"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  Sparkles,
  ListTodo,
  UserCheck,
  FileText,
  CheckCircle2,
  X,
  ArrowRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  summarizeIssueAction,
  suggestAssigneeAction,
  generateSubtasksAction,
} from "@/actions/ai.actions";

interface AiAssistModalProps {
  issueKey: string;
  summary: string;
  description?: string | null;
  onApplyAssignee?: (userId: string) => void;
  onApplySubtasks?: (subtasks: Array<{ summary: string }>) => void;
}

export function AiAssistModal({
  issueKey,
  summary,
  description,
  onApplyAssignee,
  onApplySubtasks,
}: AiAssistModalProps) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [activeTab, setActiveTab] = React.useState<
    "summary" | "assignee" | "subtasks"
  >("summary");

  const [loadingSummary, setLoadingSummary] = React.useState(false);
  const [summaryData, setSummaryData] = React.useState<any>(null);

  const [loadingAssignee, setLoadingAssignee] = React.useState(false);
  const [assigneeData, setAssigneeData] = React.useState<any>(null);

  const [loadingSubtasks, setLoadingSubtasks] = React.useState(false);
  const [subtasksData, setSubtasksData] = React.useState<any[]>([]);

  const dialogRef = React.useRef<HTMLDialogElement>(null);

  React.useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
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
        if (!isInDialog) setIsOpen(false);
      }
    };

    dialog.addEventListener("click", handleBackdropClick);
    return () => dialog.removeEventListener("click", handleBackdropClick);
  }, [isOpen]);

  const handleRunSummarize = async () => {
    setLoadingSummary(true);
    const res = await summarizeIssueAction(issueKey);
    setLoadingSummary(false);
    if (res.success && res.data) {
      setSummaryData(res.data);
    } else {
      toast.error(res.error || "Failed to summarize.");
    }
  };

  const handleRunAssignee = async () => {
    setLoadingAssignee(true);
    const res = await suggestAssigneeAction(issueKey);
    setLoadingAssignee(false);
    if (res.success && res.data) {
      setAssigneeData(res.data);
    } else {
      toast.error(res.error || "Failed to suggest assignee.");
    }
  };

  const handleRunSubtasks = async () => {
    setLoadingSubtasks(true);
    const res = await generateSubtasksAction(summary, description);
    setLoadingSubtasks(false);
    if (res.success && res.data) {
      setSubtasksData(res.data.subtasks);
    } else {
      toast.error(res.error || "Failed to generate subtasks.");
    }
  };

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          setIsOpen(true);
          if (!summaryData) handleRunSummarize();
        }}
        className="gap-1.5 border-primary/30 text-primary hover:bg-primary/5"
      >
        <Sparkles className="h-3.5 w-3.5" />
        AI Assist
      </Button>

      <dialog
        ref={dialogRef}
        closedby="any"
        aria-labelledby="ai-title"
        className="w-full max-w-lg rounded-lg border bg-background p-0 shadow-2xl backdrop:bg-black/50"
      >
        <div className="p-6">
          <div className="flex items-center justify-between border-b pb-3">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <h3 id="ai-title" className="text-base font-semibold">
                  TaskForge AI Assistant
                </h3>
                <p className="text-xs text-muted-foreground">{issueKey}</p>
              </div>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setIsOpen(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          {/* Navigation */}
          <div className="flex border-b pt-2">
            {[
              { id: "summary", label: "Summarize", icon: FileText },
              { id: "assignee", label: "Smart Assignee", icon: UserCheck },
              { id: "subtasks", label: "Decompose Sub-tasks", icon: ListTodo },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id as any);
                    if (tab.id === "assignee" && !assigneeData) handleRunAssignee();
                    if (tab.id === "subtasks" && subtasksData.length === 0) handleRunSubtasks();
                  }}
                  className={`flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium ${
                    isActive
                      ? "border-primary text-primary"
                      : "border-transparent text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="py-4">
            {/* TAB: SUMMARY */}
            {activeTab === "summary" && (
              <div className="space-y-3">
                {loadingSummary ? (
                  <p className="py-8 text-center text-xs text-muted-foreground">
                    Analyzing issue context and discussion...
                  </p>
                ) : summaryData ? (
                  <div className="space-y-3 text-xs">
                    <div className="rounded-md border bg-muted/40 p-3">
                      <p className="font-medium text-foreground">{summaryData.summary}</p>
                    </div>
                    <div className="space-y-1.5">
                      <span className="font-semibold text-muted-foreground">Key Takeaways:</span>
                      <ul className="list-inside list-disc space-y-1 text-muted-foreground">
                        {summaryData.keyPoints.map((pt: string, i: number) => (
                          <li key={i}>{pt}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded border border-primary/20 bg-primary/5 p-2.5">
                      <span className="font-semibold text-primary">Recommended Next Step:</span>
                      <p className="text-foreground">{summaryData.suggestedAction}</p>
                    </div>
                  </div>
                ) : null}
              </div>
            )}

            {/* TAB: ASSIGNEE */}
            {activeTab === "assignee" && (
              <div className="space-y-3">
                {loadingAssignee ? (
                  <p className="py-8 text-center text-xs text-muted-foreground">
                    Evaluating team workload and past project activity...
                  </p>
                ) : assigneeData ? (
                  <div className="space-y-3 text-xs">
                    <div className="rounded-md border p-3.5 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-sm">{assigneeData.recommendedName}</span>
                        <Badge variant="outline" className="text-emerald-600 border-emerald-500/30">
                          {Math.round(assigneeData.confidence * 100)}% Match
                        </Badge>
                      </div>
                      <p className="text-muted-foreground">{assigneeData.reason}</p>
                    </div>
                    {onApplyAssignee && (
                      <Button
                        size="sm"
                        className="w-full"
                        onClick={() => {
                          onApplyAssignee(assigneeData.recommendedUserId);
                          setIsOpen(false);
                          toast.success(`Assigned to ${assigneeData.recommendedName}`);
                        }}
                      >
                        Apply Recommended Assignee
                      </Button>
                    )}
                  </div>
                ) : null}
              </div>
            )}

            {/* TAB: SUBTASKS */}
            {activeTab === "subtasks" && (
              <div className="space-y-3">
                {loadingSubtasks ? (
                  <p className="py-8 text-center text-xs text-muted-foreground">
                    Decomposing story criteria into structured sub-tasks...
                  </p>
                ) : subtasksData.length > 0 ? (
                  <div className="space-y-2.5 text-xs">
                    <div className="divide-y rounded-md border">
                      {subtasksData.map((st, i) => (
                        <div key={i} className="flex items-center justify-between p-2.5">
                          <div className="flex items-center gap-2">
                            <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
                            <span>{st.summary}</span>
                          </div>
                          <Badge variant="secondary">{st.priority}</Badge>
                        </div>
                      ))}
                    </div>
                    {onApplySubtasks && (
                      <Button
                        size="sm"
                        className="w-full"
                        onClick={() => {
                          onApplySubtasks(subtasksData);
                          setIsOpen(false);
                          toast.success(`Generated ${subtasksData.length} sub-tasks!`);
                        }}
                      >
                        Create Generated Sub-tasks
                      </Button>
                    )}
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}

