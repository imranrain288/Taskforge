"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Search,
  Filter,
  Star,
  Mail,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  BookOpen,
  Sparkles,
  Copy,
  Check,
  Send,
  Download,
  SlidersHorizontal,
  Globe,
  Lock,
  Bell,
  BellOff,
  Play,
  RotateCcw,
  Save,
} from "lucide-react";
import {
  parseJqlQuery,
  evaluateJqlOnIssues,
  JqlIssueRecord,
  JQL_PRESET_EXAMPLES,
} from "@/lib/jql";
import {
  createSavedFilterAction,
  updateSavedFilterAction,
  toggleStarSavedFilterAction,
  deleteSavedFilterAction,
  upsertFilterSubscriptionAction,
  unsubscribeFilterAction,
  sendFilterDigestEmailNowAction,
} from "@/actions/search.actions";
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

interface SavedFilterItem {
  id: string;
  name: string;
  description: string | null;
  jql: string;
  isShared: boolean;
  isStarred: boolean;
  ownerId: string;
  ownerName: string;
  projectId: string | null;
  projectKey: string | null;
  updatedAt: string;
  subscriberCount: number;
  mySubscription: {
    id: string;
    frequency: "DAILY" | "WEEKLY" | "INSTANT";
    isActive: boolean;
    lastSentAt: string | null;
  } | null;
}

interface SearchClientProps {
  organization: {
    id: string;
    name: string;
    slug: string;
  };
  currentUser: {
    id: string;
    name: string;
    email: string;
  };
  projects: Array<{
    id: string;
    key: string;
    name: string;
  }>;
  members: Array<{
    id: string;
    name: string;
    email: string;
    image: string | null;
    role: string;
  }>;
  issues: JqlIssueRecord[];
  initialSavedFilters: SavedFilterItem[];
  initialJql: string;
  initialFilterId: string;
  permissions: {
    canCreateFilter: boolean;
    canShareFilter: boolean;
    isAdmin: boolean;
  };
}

export function SearchClient({
  organization,
  currentUser,
  projects,
  issues,
  initialSavedFilters,
  initialJql,
  initialFilterId,
  permissions,
}: SearchClientProps) {
  const router = useRouter();

  const [savedFilters, setSavedFilters] =
    React.useState<SavedFilterItem[]>(initialSavedFilters);

  const initialSelectedFilter = React.useMemo(
    () => initialSavedFilters.find((f) => f.id === initialFilterId) || null,
    [initialSavedFilters, initialFilterId]
  );

  const [activeFilterId, setActiveFilterId] = React.useState<string | null>(
    initialSelectedFilter?.id || null
  );

  const [jqlInput, setJqlInput] = React.useState<string>(
    initialSelectedFilter?.jql ||
      initialJql ||
      "assignee = me AND status != Done ORDER BY priority DESC"
  );

  const [executedJql, setExecutedJql] = React.useState<string>(
    initialSelectedFilter?.jql ||
      initialJql ||
      "assignee = me AND status != Done ORDER BY priority DESC"
  );

  const [showSyntaxHelp, setShowSyntaxHelp] = React.useState(false);
  const [showBuilder, setShowBuilder] = React.useState(false);

  // Visual Clause Builder state
  const [builderJoiner, setBuilderJoiner] = React.useState<"AND" | "OR">("AND");
  const [builderField, setBuilderField] = React.useState<string>("assignee");
  const [builderOp, setBuilderOp] = React.useState<string>("=");
  const [builderValue, setBuilderValue] = React.useState<string>("me");

  // Save / Edit Filter Modal state
  const [saveModalOpen, setSaveModalOpen] = React.useState(false);
  const [saveMode, setSaveMode] = React.useState<"CREATE" | "EDIT">("CREATE");
  const [filterName, setFilterName] = React.useState("");
  const [filterDesc, setFilterDesc] = React.useState("");
  const [filterProjectId, setFilterProjectId] = React.useState<string>("");
  const [filterShared, setFilterShared] = React.useState(false);
  const [filterStarred, setFilterStarred] = React.useState(false);

  // Subscription Modal state
  const [subModalOpen, setSubModalOpen] = React.useState(false);
  const [subFrequency, setSubFrequency] = React.useState<
    "DAILY" | "WEEKLY" | "INSTANT"
  >("DAILY");

  // Status feedback
  const [busy, setBusy] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [copiedLink, setCopiedLink] = React.useState(false);

  React.useEffect(() => {
    setSavedFilters(initialSavedFilters);
  }, [initialSavedFilters]);

  // Synchronize if URL searchParams change
  React.useEffect(() => {
    if (initialFilterId) {
      const found = savedFilters.find((f) => f.id === initialFilterId);
      if (found) {
        setActiveFilterId(found.id);
        setJqlInput(found.jql);
        setExecutedJql(found.jql);
        return;
      }
    }
    if (initialJql) {
      setActiveFilterId(null);
      setJqlInput(initialJql);
      setExecutedJql(initialJql);
    }
  }, [initialFilterId, initialJql, savedFilters]);

  const activeFilter = React.useMemo(
    () => savedFilters.find((f) => f.id === activeFilterId) || null,
    [savedFilters, activeFilterId]
  );

  // Parse live JQL input for real-time syntax feedback
  const liveParsed = React.useMemo(() => parseJqlQuery(jqlInput), [jqlInput]);

  // Evaluate executed JQL against workspace issues
  const matchedIssues = React.useMemo(() => {
    const evalResult = evaluateJqlOnIssues(issues, executedJql, {
      currentUserId: currentUser.id,
      currentUserName: currentUser.name,
      currentUserEmail: currentUser.email,
    });
    return evalResult.results;
  }, [issues, executedJql, currentUser]);

  const handleRunQuery = (e?: React.FormEvent) => {
    e?.preventDefault();
    setExecutedJql(jqlInput);
  };

  const handleSelectFilter = (filter: SavedFilterItem) => {
    setActiveFilterId(filter.id);
    setJqlInput(filter.jql);
    setExecutedJql(filter.jql);
    setFeedback(null);
  };

  const handleAppendClause = () => {
    const valTrimmed = builderValue.trim();
    if (!valTrimmed) return;

    let formattedVal = valTrimmed;
    if (builderOp === "IN" || builderOp === "NOT IN") {
      if (!valTrimmed.startsWith("(")) {
        formattedVal = `(${valTrimmed})`;
      }
    } else if (valTrimmed.includes(" ") && !valTrimmed.startsWith('"')) {
      formattedVal = `"${valTrimmed}"`;
    }

    const clauseStr = `${builderField} ${builderOp} ${formattedVal}`;

    // Preserve ORDER BY at the end if present
    const orderByMatch = /\bORDER\s+BY\s+.+$/i.exec(jqlInput.trim());
    if (orderByMatch && orderByMatch.index !== undefined) {
      const beforeOrder = jqlInput.slice(0, orderByMatch.index).trim();
      const orderPart = orderByMatch[0];
      const nextJql = beforeOrder
        ? `${beforeOrder} ${builderJoiner} ${clauseStr} ${orderPart}`
        : `${clauseStr} ${orderPart}`;
      setJqlInput(nextJql);
      setExecutedJql(nextJql);
    } else {
      const trimmed = jqlInput.trim();
      const nextJql = trimmed
        ? `${trimmed} ${builderJoiner} ${clauseStr}`
        : clauseStr;
      setJqlInput(nextJql);
      setExecutedJql(nextJql);
    }
  };

  const openCreateFilterModal = () => {
    setSaveMode("CREATE");
    setFilterName("");
    setFilterDesc("");
    setFilterProjectId("");
    setFilterShared(false);
    setFilterStarred(false);
    setSaveModalOpen(true);
  };

  const openEditFilterModal = () => {
    if (!activeFilter) return;
    setSaveMode("EDIT");
    setFilterName(activeFilter.name);
    setFilterDesc(activeFilter.description || "");
    setFilterProjectId(activeFilter.projectId || "");
    setFilterShared(activeFilter.isShared);
    setFilterStarred(activeFilter.isStarred);
    setSaveModalOpen(true);
  };

  const handleSaveFilterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);

    if (saveMode === "CREATE") {
      const res = await createSavedFilterAction({
        organizationId: organization.id,
        projectId: filterProjectId || null,
        name: filterName,
        description: filterDesc,
        jql: jqlInput,
        isShared: filterShared,
        isStarred: filterStarred,
      });

      setBusy(false);
      if (res.error) {
        setFeedback({ type: "error", message: res.error });
        return;
      }

      setSaveModalOpen(false);
      setFeedback({
        type: "success",
        message: `Saved filter "${filterName}" created.`,
      });
      if (res.filter) {
        setActiveFilterId(res.filter.id);
      }
      router.refresh();
    } else if (saveMode === "EDIT" && activeFilter) {
      const res = await updateSavedFilterAction({
        filterId: activeFilter.id,
        name: filterName,
        description: filterDesc,
        jql: jqlInput,
        isShared: filterShared,
        isStarred: filterStarred,
      });

      setBusy(false);
      if (res.error) {
        setFeedback({ type: "error", message: res.error });
        return;
      }

      setSaveModalOpen(false);
      setFeedback({
        type: "success",
        message: `Filter "${filterName}" updated.`,
      });
      router.refresh();
    }
  };

  const handleToggleStar = async (filterId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const res = await toggleStarSavedFilterAction(filterId);
    if (res.error) {
      setFeedback({ type: "error", message: res.error });
      return;
    }
    setSavedFilters((prev) =>
      prev.map((f) =>
        f.id === filterId ? { ...f, isStarred: Boolean(res.isStarred) } : f
      )
    );
    router.refresh();
  };

  const handleDeleteFilter = async (filterId: string) => {
    setBusy(true);
    const res = await deleteSavedFilterAction(filterId);
    setBusy(false);
    if (res.error) {
      setFeedback({ type: "error", message: res.error });
      return;
    }
    if (activeFilterId === filterId) {
      setActiveFilterId(null);
    }
    setFeedback({ type: "success", message: "Saved filter deleted." });
    router.refresh();
  };

  const handleCopyShareLink = async () => {
    const origin =
      typeof window !== "undefined" ? window.location.origin : "";
    const url = activeFilter
      ? `${origin}/${organization.slug}/search?filterId=${activeFilter.id}`
      : `${origin}/${organization.slug}/search?jql=${encodeURIComponent(
          executedJql
        )}`;

    await navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
    setFeedback({
      type: "success",
      message: "Shareable filter link copied to clipboard!",
    });
  };

  const handleOpenSubscriptionModal = () => {
    if (!activeFilter) return;
    setSubFrequency(activeFilter.mySubscription?.frequency || "DAILY");
    setSubModalOpen(true);
  };

  const handleSaveSubscription = async () => {
    if (!activeFilter) return;
    setBusy(true);
    const res = await upsertFilterSubscriptionAction({
      filterId: activeFilter.id,
      frequency: subFrequency,
    });
    setBusy(false);

    if (res.error) {
      setFeedback({ type: "error", message: res.error });
      return;
    }

    setSubModalOpen(false);
    setFeedback({
      type: "success",
      message: `Subscribed to "${activeFilter.name}" (${subFrequency} email digest).`,
    });
    router.refresh();
  };

  const handleUnsubscribe = async () => {
    if (!activeFilter) return;
    setBusy(true);
    const res = await unsubscribeFilterAction(activeFilter.id);
    setBusy(false);

    if (res.error) {
      setFeedback({ type: "error", message: res.error });
      return;
    }

    setSubModalOpen(false);
    setFeedback({
      type: "success",
      message: `Unsubscribed from "${activeFilter.name}".`,
    });
    router.refresh();
  };

  const handleSendDigestNow = async () => {
    if (!activeFilter) return;
    setBusy(true);
    setFeedback(null);
    const res = await sendFilterDigestEmailNowAction(activeFilter.id);
    setBusy(false);

    if (res.error) {
      setFeedback({ type: "error", message: res.error });
      return;
    }

    setFeedback({
      type: "success",
      message: `Email digest sent to ${res.recipient} with ${res.matchCount} matching issue(s)${
        res.simulated ? " (logged to server console in dev mode)" : ""
      }.`,
    });
    router.refresh();
  };

  const handleExportCsv = () => {
    const headers = [
      "Key",
      "Type",
      "Summary",
      "Project",
      "Status",
      "Priority",
      "Assignee",
      "Reporter",
      "StoryPoints",
      "DueDate",
    ];
    const rows = matchedIssues.map((i) => [
      i.key,
      i.type,
      `"${i.summary.replace(/"/g, '""')}"`,
      i.projectKey,
      i.status,
      i.priority,
      `"${(i.assigneeName || "Unassigned").replace(/"/g, '""')}"`,
      `"${i.reporterName.replace(/"/g, '""')}"`,
      i.storyPoints ?? "",
      i.dueDate ? i.dueDate.slice(0, 10) : "",
    ]);

    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `taskforge-issues-${organization.slug}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const myFilters = savedFilters.filter((f) => f.ownerId === currentUser.id);
  const sharedFilters = savedFilters.filter(
    (f) => f.isShared && f.ownerId !== currentUser.id
  );

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Advanced Search & Saved Filters
          </h1>
          <p className="text-sm text-muted-foreground">
            Query issues across {organization.name} using TaskForge JQL, share filters, and subscribe to email digests.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowBuilder((v) => !v)}
          >
            <SlidersHorizontal className="mr-1.5 h-4 w-4" />
            {showBuilder ? "Hide Clause Builder" : "Visual JQL Builder"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowSyntaxHelp((v) => !v)}
          >
            <BookOpen className="mr-1.5 h-4 w-4" />
            JQL Syntax Guide
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleCopyShareLink}
          >
            {copiedLink ? (
              <Check className="mr-1.5 h-4 w-4 text-emerald-500" />
            ) : (
              <Copy className="mr-1.5 h-4 w-4" />
            )}
            Share Query Link
          </Button>
          {permissions.canCreateFilter && (
            <Button type="button" size="sm" onClick={openCreateFilterModal}>
              <Save className="mr-1.5 h-4 w-4" />
              Save as Filter
            </Button>
          )}
        </div>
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
            className="text-xs underline opacity-80 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Grid: Saved Filters Sidebar + JQL Query Explorer & Results */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Saved Filters Panel */}
        <div className="space-y-4 lg:col-span-3">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Filter className="h-4 w-4 text-primary" />
                  Saved Filters
                </CardTitle>
                <Badge variant="secondary" className="text-xs">
                  {savedFilters.length}
                </Badge>
              </div>
              <CardDescription className="text-xs">
                Click a saved filter to run its JQL or manage email subscriptions.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* All Issues Reset */}
              <button
                type="button"
                onClick={() => {
                  setActiveFilterId(null);
                  const defaultQ = "ORDER BY updated DESC";
                  setJqlInput(defaultQ);
                  setExecutedJql(defaultQ);
                }}
                className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-xs font-medium transition-colors ${
                  activeFilterId === null
                    ? "bg-primary text-primary-foreground"
                    : "hover:bg-muted"
                }`}
              >
                <span>All Workspace Issues</span>
                <Badge
                  variant={activeFilterId === null ? "secondary" : "outline"}
                  className="text-[10px]"
                >
                  {issues.length}
                </Badge>
              </button>

              {/* My Filters */}
              <div>
                <p className="mb-1.5 px-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  My Filters ({myFilters.length})
                </p>
                {myFilters.length === 0 ? (
                  <p className="px-1 text-xs text-muted-foreground">
                    No personal filters saved yet.
                  </p>
                ) : (
                  <div className="space-y-1">
                    {myFilters.map((filter) => {
                      const isActive = activeFilterId === filter.id;
                      return (
                        <div
                          key={filter.id}
                          onClick={() => handleSelectFilter(filter)}
                          className={`group flex cursor-pointer items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-xs transition-colors ${
                            isActive
                              ? "border-primary bg-primary/10 font-medium text-foreground"
                              : "border-transparent hover:border-border hover:bg-muted/60"
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              {filter.isShared ? (
                                <Globe className="h-3 w-3 shrink-0 text-blue-500" />
                              ) : (
                                <Lock className="h-3 w-3 shrink-0 text-muted-foreground" />
                              )}
                              <span className="truncate">{filter.name}</span>
                            </div>
                            <p className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">
                              {filter.jql}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-1">
                            {filter.mySubscription?.isActive && (
                              <span
                                title={`Subscribed (${filter.mySubscription.frequency})`}
                              >
                                <Mail className="h-3 w-3 text-emerald-500" />
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={(e) => handleToggleStar(filter.id, e)}
                              aria-label="Toggle star filter"
                              className="rounded p-0.5 hover:bg-muted"
                            >
                              <Star
                                className={`h-3.5 w-3.5 ${
                                  filter.isStarred
                                    ? "fill-amber-400 text-amber-400"
                                    : "text-muted-foreground"
                                }`}
                              />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Shared Filters from Teammates */}
              <div>
                <p className="mb-1.5 px-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Shared Filters ({sharedFilters.length})
                </p>
                {sharedFilters.length === 0 ? (
                  <p className="px-1 text-xs text-muted-foreground">
                    No shared filters from teammates yet.
                  </p>
                ) : (
                  <div className="space-y-1">
                    {sharedFilters.map((filter) => {
                      const isActive = activeFilterId === filter.id;
                      return (
                        <div
                          key={filter.id}
                          onClick={() => handleSelectFilter(filter)}
                          className={`group flex cursor-pointer items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-xs transition-colors ${
                            isActive
                              ? "border-primary bg-primary/10 font-medium text-foreground"
                              : "border-transparent hover:border-border hover:bg-muted/60"
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <Globe className="h-3 w-3 shrink-0 text-blue-500" />
                              <span className="truncate">{filter.name}</span>
                            </div>
                            <p className="mt-0.5 truncate text-[10px] text-muted-foreground">
                              by {filter.ownerName}
                            </p>
                          </div>
                          {filter.mySubscription?.isActive && (
                            <Mail className="h-3 w-3 shrink-0 text-emerald-500" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Active Saved Filter Details & Email Subscription Card */}
          {activeFilter && (
            <Card className="border-primary/30 bg-primary/5">
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle className="text-sm font-semibold">
                      {activeFilter.name}
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Owner: {activeFilter.ownerName} •{" "}
                      {activeFilter.isShared ? "Shared with Workspace" : "Private"}
                    </CardDescription>
                  </div>
                  <Badge variant="outline" className="text-[10px]">
                    {activeFilter.subscriberCount} subscriber
                    {activeFilter.subscriberCount === 1 ? "" : "s"}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {activeFilter.description && (
                  <p className="text-muted-foreground">
                    {activeFilter.description}
                  </p>
                )}

                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant={
                      activeFilter.mySubscription?.isActive
                        ? "secondary"
                        : "default"
                    }
                    className="h-7 text-xs"
                    onClick={handleOpenSubscriptionModal}
                  >
                    <Bell className="mr-1 h-3.5 w-3.5" />
                    {activeFilter.mySubscription?.isActive
                      ? `Subscribed (${activeFilter.mySubscription.frequency})`
                      : "Subscribe via Email"}
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    disabled={busy}
                    onClick={handleSendDigestNow}
                  >
                    <Send className="mr-1 h-3.5 w-3.5" />
                    Email Digest Now
                  </Button>

                  {(activeFilter.ownerId === currentUser.id ||
                    permissions.isAdmin) && (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={openEditFilterModal}
                      >
                        Edit Filter
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 text-xs text-destructive hover:text-destructive"
                        disabled={busy}
                        onClick={() => handleDeleteFilter(activeFilter.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </>
                  )}
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Right Column: JQL Bar, Builder, Syntax Reference & Results Table */}
        <div className="space-y-4 lg:col-span-9">
          {/* JQL Query Bar Card */}
          <Card>
            <CardContent className="space-y-3 pt-5">
              <form onSubmit={handleRunQuery} className="space-y-2">
                <div className="flex flex-col gap-2 sm:flex-row">
                  <div className="relative flex-1">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[11px] font-bold text-primary">
                      JQL
                    </span>
                    <Input
                      value={jqlInput}
                      onChange={(e) => setJqlInput(e.target.value)}
                      placeholder="e.g. assignee = me AND status != Done ORDER BY priority DESC"
                      className="pl-14 font-mono text-xs sm:text-sm"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <Button type="submit" size="sm" className="h-10 px-4">
                      <Play className="mr-1.5 h-3.5 w-3.5" />
                      Search
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-10"
                      onClick={() => {
                        setJqlInput("");
                        setExecutedJql("");
                      }}
                    >
                      <RotateCcw className="mr-1 h-3.5 w-3.5" />
                      Clear
                    </Button>
                  </div>
                </div>

                {/* Live JQL Validation Status & Parsed Clauses */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                  {liveParsed.valid ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Valid JQL
                      </span>
                      {liveParsed.conditions.map((c, idx) => (
                        <Badge
                          key={idx}
                          variant="secondary"
                          className="font-mono text-[11px]"
                        >
                          {idx > 0 ? `${liveParsed.logicalJoin} ` : ""}
                          {c.field} {c.operator}{" "}
                          {Array.isArray(c.value)
                            ? `(${c.value.join(", ")})`
                            : c.value}
                        </Badge>
                      ))}
                      {liveParsed.orderBy && (
                        <Badge
                          variant="outline"
                          className="font-mono text-[11px]"
                        >
                          ORDER BY {liveParsed.orderBy.field}{" "}
                          {liveParsed.orderBy.direction}
                        </Badge>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 text-destructive">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>{liveParsed.error}</span>
                    </div>
                  )}

                  <span className="text-muted-foreground">
                    Showing <strong>{matchedIssues.length}</strong> of{" "}
                    {issues.length} issues
                  </span>
                </div>
              </form>

              {/* Preset JQL Chips */}
              <div className="flex flex-wrap items-center gap-1.5 border-t pt-3">
                <span className="mr-1 flex items-center gap-1 text-xs font-medium text-muted-foreground">
                  <Sparkles className="h-3.5 w-3.5 text-primary" />
                  Presets:
                </span>
                {JQL_PRESET_EXAMPLES.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setActiveFilterId(null);
                      setJqlInput(preset.jql);
                      setExecutedJql(preset.jql);
                    }}
                    className="rounded-full border bg-muted/40 px-2.5 py-1 text-xs transition-colors hover:border-primary hover:bg-primary/10"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {/* Visual JQL Clause Builder */}
              {showBuilder && (
                <div className="rounded-lg border bg-muted/30 p-3">
                  <p className="mb-2 text-xs font-semibold text-foreground">
                    Visual JQL Clause Builder
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
                    <select
                      aria-label="Logical joiner"
                      value={builderJoiner}
                      onChange={(e) =>
                        setBuilderJoiner(e.target.value as "AND" | "OR")
                      }
                      className="h-9 rounded-md border bg-background px-2.5 text-xs"
                    >
                      <option value="AND">AND</option>
                      <option value="OR">OR</option>
                    </select>

                    <select
                      aria-label="JQL field"
                      value={builderField}
                      onChange={(e) => setBuilderField(e.target.value)}
                      className="h-9 rounded-md border bg-background px-2.5 text-xs"
                    >
                      <option value="assignee">assignee</option>
                      <option value="reporter">reporter</option>
                      <option value="status">status</option>
                      <option value="priority">priority</option>
                      <option value="type">type</option>
                      <option value="project">project</option>
                      <option value="resolution">resolution</option>
                      <option value="labels">labels</option>
                      <option value="sprint">sprint</option>
                      <option value="points">points</option>
                      <option value="text">text</option>
                    </select>

                    <select
                      aria-label="JQL operator"
                      value={builderOp}
                      onChange={(e) => setBuilderOp(e.target.value)}
                      className="h-9 rounded-md border bg-background px-2.5 text-xs"
                    >
                      <option value="=">= (equals)</option>
                      <option value="!=">!= (not equals)</option>
                      <option value="~">~ (contains)</option>
                      <option value="!~">!~ (does not contain)</option>
                      <option value="IN">IN (list)</option>
                      <option value="NOT IN">NOT IN (list)</option>
                      <option value=">=">&gt;=</option>
                      <option value="<=">&lt;=</option>
                    </select>

                    <Input
                      value={builderValue}
                      onChange={(e) => setBuilderValue(e.target.value)}
                      placeholder="Value (e.g. me, Done, HIGH)"
                      className="h-9 text-xs"
                    />

                    <Button
                      type="button"
                      size="sm"
                      className="h-9"
                      onClick={handleAppendClause}
                    >
                      <Plus className="mr-1 h-3.5 w-3.5" />
                      Add Clause
                    </Button>
                  </div>
                </div>
              )}

              {/* Collapsible JQL Syntax Reference */}
              {showSyntaxHelp && (
                <div className="rounded-lg border bg-muted/20 p-4 text-xs">
                  <h3 className="mb-2 font-semibold text-foreground">
                    TaskForge JQL Reference
                  </h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <p className="font-medium text-muted-foreground">
                        Supported Fields
                      </p>
                      <p className="mt-1 font-mono text-[11px]">
                        assignee, reporter, status, priority, type, project,
                        key, summary, description, text, labels, resolution,
                        sprint, epic, points, due, created, updated
                      </p>
                    </div>
                    <div>
                      <p className="font-medium text-muted-foreground">
                        Operators & Keywords
                      </p>
                      <p className="mt-1 font-mono text-[11px]">
                        =, !=, ~, !~, &gt;, &gt;=, &lt;, &lt;=, IN (...), NOT IN
                        (...)
                        <br />
                        Special values: me, currentUser(), Empty, Unassigned,
                        Unresolved
                      </p>
                    </div>
                    <div>
                      <p className="font-medium text-muted-foreground">
                        Sorting (ORDER BY)
                      </p>
                      <p className="mt-1 font-mono text-[11px]">
                        ORDER BY priority DESC
                        <br />
                        ORDER BY updated DESC
                        <br />
                        ORDER BY due ASC
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Results Table Card */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <div>
                <CardTitle className="text-base">
                  Matching Issues ({matchedIssues.length})
                </CardTitle>
                <CardDescription className="font-mono text-xs">
                  {executedJql || "All issues"}
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={matchedIssues.length === 0}
                onClick={handleExportCsv}
              >
                <Download className="mr-1.5 h-3.5 w-3.5" />
                Export CSV
              </Button>
            </CardHeader>
            <CardContent>
              {matchedIssues.length === 0 ? (
                <div className="rounded-lg border border-dashed py-12 text-center">
                  <Search className="mx-auto h-8 w-8 text-muted-foreground" />
                  <p className="mt-2 text-sm font-medium">
                    No issues match this JQL query
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Try adjusting your JQL conditions or selecting one of the preset queries above.
                  </p>
                </div>
              ) : (
                <div className="table-wrapper rounded-lg border">
                  <table className="responsive-issues-table text-left text-xs">
                    <thead>
                      <tr className="border-b text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        <th className="px-3 py-2.5">Key</th>
                        <th className="px-3 py-2.5">Type</th>
                        <th className="px-3 py-2.5">Summary</th>
                        <th className="px-3 py-2.5">Status</th>
                        <th className="px-3 py-2.5">Priority</th>
                        <th className="px-3 py-2.5">Assignee</th>
                        <th className="px-3 py-2.5">Points / Due</th>
                        <th className="px-3 py-2.5">Project</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {matchedIssues.map((issue) => (
                        <tr
                          key={issue.id}
                          className="transition-colors hover:bg-muted/40"
                        >
                          <th className="whitespace-nowrap px-3 py-2.5 font-mono font-semibold">
                            <Link
                              href={`/${organization.slug}/projects/${issue.projectKey}/issues/${issue.key}`}
                              className="text-primary hover:underline"
                            >
                              {issue.key}
                            </Link>
                          </th>
                          <td className="whitespace-nowrap px-3 py-2.5">
                            <Badge variant="outline" className="text-[10px]">
                              {issue.type}
                            </Badge>
                          </td>
                          <td className="max-w-md px-3 py-2.5">
                            <Link
                              href={`/${organization.slug}/projects/${issue.projectKey}/issues/${issue.key}`}
                              className="font-medium text-foreground hover:text-primary hover:underline"
                            >
                              {issue.summary}
                            </Link>
                            {issue.labels.length > 0 && (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {issue.labels.map((lbl) => (
                                  <span
                                    key={lbl}
                                    className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground"
                                  >
                                    #{lbl}
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5">
                            <Badge variant="secondary" className="text-[10px]">
                              {issue.status.replace(/_/g, " ")}
                            </Badge>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5">
                            <Badge
                              variant={
                                issue.priority === "HIGHEST" ||
                                issue.priority === "HIGH"
                                  ? "destructive"
                                  : "outline"
                              }
                              className="text-[10px]"
                            >
                              {issue.priority}
                            </Badge>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5">
                            {issue.assigneeName ? (
                              <span className="font-medium">
                                {issue.assigneeName}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">
                                Unassigned
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-muted-foreground">
                            {issue.storyPoints !== null && (
                              <span className="mr-2 rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary">
                                {issue.storyPoints} pts
                              </span>
                            )}
                            {issue.dueDate
                              ? new Date(issue.dueDate).toLocaleDateString()
                              : "—"}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5">
                            <Link
                              href={`/${organization.slug}/projects/${issue.projectKey}`}
                              className="text-xs font-medium text-muted-foreground hover:text-foreground hover:underline"
                            >
                              {issue.projectName} ({issue.projectKey})
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Save / Edit Filter Modal */}
      {saveModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-xl border bg-card p-6 text-card-foreground shadow-xl">
            <h2 className="text-lg font-semibold">
              {saveMode === "CREATE" ? "Save JQL Filter" : "Edit Saved Filter"}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Save this JQL query for quick access, workspace sharing, and scheduled email digests.
            </p>

            <form onSubmit={handleSaveFilterSubmit} className="mt-4 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="filter-name">Filter Name</Label>
                <Input
                  id="filter-name"
                  required
                  minLength={2}
                  maxLength={80}
                  value={filterName}
                  onChange={(e) => setFilterName(e.target.value)}
                  placeholder="e.g. High Priority Open Bugs"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="filter-desc">Description (optional)</Label>
                <Input
                  id="filter-desc"
                  maxLength={300}
                  value={filterDesc}
                  onChange={(e) => setFilterDesc(e.target.value)}
                  placeholder="Brief description for teammates"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="filter-jql">JQL Query</Label>
                <Input
                  id="filter-jql"
                  required
                  value={jqlInput}
                  onChange={(e) => setJqlInput(e.target.value)}
                  className="font-mono text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="filter-project">Project Scope (optional)</Label>
                <select
                  id="filter-project"
                  value={filterProjectId}
                  onChange={(e) => setFilterProjectId(e.target.value)}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="">All Projects in {organization.name}</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.key})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-2 pt-1">
                {permissions.canShareFilter && (
                  <label className="flex cursor-pointer items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={filterShared}
                      onChange={(e) => setFilterShared(e.target.checked)}
                      className="h-4 w-4 rounded border-input"
                    />
                    <span>
                      Share this filter with all members of{" "}
                      <strong>{organization.name}</strong>
                    </span>
                  </label>
                )}

                <label className="flex cursor-pointer items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={filterStarred}
                    onChange={(e) => setFilterStarred(e.target.checked)}
                    className="h-4 w-4 rounded border-input"
                  />
                  <span>Add to Starred Filters</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSaveModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={busy || !liveParsed.valid}>
                  {busy
                    ? "Saving..."
                    : saveMode === "CREATE"
                    ? "Save Filter"
                    : "Update Filter"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Email Subscription Modal */}
      {subModalOpen && activeFilter && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-xl border bg-card p-6 text-card-foreground shadow-xl">
            <h2 className="text-lg font-semibold">
              Email Subscription: {activeFilter.name}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Receive automated email digests of issues matching{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono">
                {activeFilter.jql}
              </code>{" "}
              at <strong>{currentUser.email}</strong>.
            </p>

            <div className="mt-4 space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="sub-frequency">Delivery Schedule</Label>
                <select
                  id="sub-frequency"
                  value={subFrequency}
                  onChange={(e) =>
                    setSubFrequency(
                      e.target.value as "DAILY" | "WEEKLY" | "INSTANT"
                    )
                  }
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="DAILY">
                    Daily Digest (Every morning at 8:00 AM)
                  </option>
                  <option value="WEEKLY">
                    Weekly Digest (Every Monday at 8:00 AM)
                  </option>
                  <option value="INSTANT">
                    Instant Notification (When matching issues change)
                  </option>
                </select>
              </div>

              {activeFilter.mySubscription?.lastSentAt && (
                <p className="text-xs text-muted-foreground">
                  Last digest sent:{" "}
                  {new Date(
                    activeFilter.mySubscription.lastSentAt
                  ).toLocaleString()}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
                {activeFilter.mySubscription?.isActive ? (
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    disabled={busy}
                    onClick={handleUnsubscribe}
                  >
                    <BellOff className="mr-1.5 h-3.5 w-3.5" />
                    Unsubscribe
                  </Button>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setSubModalOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={handleSaveSubscription}
                  >
                    <Mail className="mr-1.5 h-3.5 w-3.5" />
                    {activeFilter.mySubscription?.isActive
                      ? "Update Subscription"
                      : "Subscribe"}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
