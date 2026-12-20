"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  FileText,
  FolderKanban,
  Users,
  Filter,
  Sparkles,
  ArrowRight,
  Star,
  Globe,
  Loader2,
  X,
  CornerDownLeft,
} from "lucide-react";
import { globalSearchAction, GlobalSearchResult } from "@/actions/search.actions";
import { Badge } from "@/components/ui/badge";

interface CommandPaletteProps {
  organizationId: string;
  orgSlug: string;
  orgName: string;
}

interface FlatCommandItem {
  id: string;
  category: "ISSUES" | "PROJECTS" | "PEOPLE" | "FILTERS" | "ACTIONS";
  title: string;
  subtitle?: string;
  badge?: string;
  secondaryBadge?: string;
  href: string;
  isStarred?: boolean;
  isShared?: boolean;
}

export function CommandPalette({
  organizationId,
  orgSlug,
  orgName,
}: CommandPaletteProps) {
  const router = useRouter();
  const dialogRef = React.useRef<HTMLDialogElement | null>(null);
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  const [isOpen, setIsOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [results, setResults] = React.useState<GlobalSearchResult>({
    issues: [],
    projects: [],
    people: [],
    filters: [],
  });
  const [selectedIndex, setSelectedIndex] = React.useState(0);

  const openModal = React.useCallback(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) {
      dialog.showModal();
    }
    setIsOpen(true);
    setSelectedIndex(0);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  }, []);

  const closeModal = React.useCallback(() => {
    const dialog = dialogRef.current;
    if (dialog && dialog.open) {
      dialog.close();
    }
    setIsOpen(false);
  }, []);

  // Global keyboard shortcut: Cmd+K / Ctrl+K
  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        const dialog = dialogRef.current;
        if (dialog?.open) {
          closeModal();
        } else {
          openModal();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [openModal, closeModal]);

  // Native <dialog> close listener & closedby="any" fallback for browsers without native closedBy support
  React.useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = "";
      setIsOpen(false);
    };

    dialog.addEventListener("close", handleClose);

    // Fallback for browsers without closedby support (light-dismiss-a-dialog & dialog guides)
    let cleanupFallback: (() => void) | undefined;
    if (
      typeof HTMLDialogElement !== "undefined" &&
      !("closedBy" in HTMLDialogElement.prototype)
    ) {
      let pressedOutside = false;
      const outside = (e: PointerEvent | MouseEvent) => {
        const r = dialog.getBoundingClientRect();
        return (
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        );
      };

      const onPointerDown = (e: PointerEvent) => {
        pressedOutside = outside(e);
      };

      const onPointerUp = (e: PointerEvent) => {
        if (pressedOutside && outside(e)) {
          dialog.close();
        }
      };

      dialog.addEventListener("pointerdown", onPointerDown);
      dialog.addEventListener("pointerup", onPointerUp);

      cleanupFallback = () => {
        dialog.removeEventListener("pointerdown", onPointerDown);
        dialog.removeEventListener("pointerup", onPointerUp);
      };
    }

    return () => {
      dialog.removeEventListener("close", handleClose);
      cleanupFallback?.();
    };
  }, []);

  // Fetch search results whenever the palette opens or query changes
  React.useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      const res = await globalSearchAction({
        organizationId,
        query,
      });
      if (!cancelled) {
        if (res.data) {
          setResults(res.data);
          setSelectedIndex(0);
        }
        setLoading(false);
      }
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, query, organizationId]);

  const flatItems = React.useMemo<FlatCommandItem[]>(() => {
    const items: FlatCommandItem[] = [];

    // 1. Quick JQL action if user typed a query
    if (query.trim()) {
      const looksLikeJql =
        query.includes("=") ||
        query.includes("~") ||
        /\b(AND|OR|ORDER BY|IN)\b/i.test(query);
      const targetJql = looksLikeJql
        ? query.trim()
        : `text ~ "${query.trim().replace(/"/g, "")}" ORDER BY updated DESC`;

      items.push({
        id: "action-jql-run",
        category: "ACTIONS",
        title: looksLikeJql
          ? `Run JQL Query: ${targetJql}`
          : `Advanced Search for "${query.trim()}" in JQL Explorer`,
        subtitle: "Open Advanced Search & JQL Query Builder",
        badge: "JQL",
        href: `/${orgSlug}/search?jql=${encodeURIComponent(targetJql)}`,
      });
    }

    // 2. Issues
    for (const issue of results.issues) {
      items.push({
        id: `issue-${issue.id}`,
        category: "ISSUES",
        title: `${issue.key} — ${issue.summary}`,
        subtitle: `${issue.projectName}${
          issue.assigneeName ? ` • Assigned to ${issue.assigneeName}` : " • Unassigned"
        }`,
        badge: issue.status.replace(/_/g, " "),
        secondaryBadge: issue.priority,
        href: `/${orgSlug}/projects/${issue.projectKey}/issues/${issue.key}`,
      });
    }

    // 3. Projects
    for (const project of results.projects) {
      items.push({
        id: `project-${project.id}`,
        category: "PROJECTS",
        title: `${project.name} (${project.key})`,
        subtitle: project.description || `${project.issueCount} issues`,
        badge: `${project.issueCount} issues`,
        href: `/${orgSlug}/projects/${project.key}`,
      });
    }

    // 4. People
    for (const person of results.people) {
      items.push({
        id: `person-${person.id}`,
        category: "PEOPLE",
        title: person.name,
        subtitle: `${person.email} • Filter issues assigned to ${person.name}`,
        badge: person.role,
        href: `/${orgSlug}/search?jql=${encodeURIComponent(
          `assignee = "${person.name}" ORDER BY priority DESC`
        )}`,
      });
    }

    // 5. Saved Filters
    for (const filter of results.filters) {
      items.push({
        id: `filter-${filter.id}`,
        category: "FILTERS",
        title: filter.name,
        subtitle: filter.jql,
        isStarred: filter.isStarred,
        isShared: filter.isShared,
        href: `/${orgSlug}/search?filterId=${filter.id}`,
      });
    }

    // 6. Default quick navigation actions when query is empty
    if (!query.trim()) {
      items.push(
        {
          id: "action-adv-search",
          category: "ACTIONS",
          title: "Open Advanced JQL Search & Saved Filters",
          subtitle: "Query issues with JQL, save filters, and manage email subscriptions",
          badge: "Phase 5",
          href: `/${orgSlug}/search`,
        },
        {
          id: "action-my-open-issues",
          category: "ACTIONS",
          title: "My Open Issues (JQL)",
          subtitle: "assignee = me AND status != DONE ORDER BY priority DESC",
          badge: "Preset",
          href: `/${orgSlug}/search?jql=${encodeURIComponent(
            "assignee = me AND status != DONE ORDER BY priority DESC"
          )}`,
        }
      );
    }

    return items;
  }, [query, results, orgSlug]);

  const handleSelectItem = React.useCallback(
    (item: FlatCommandItem) => {
      closeModal();
      router.push(item.href);
    },
    [closeModal, router]
  );

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (flatItems.length > 0) {
        setSelectedIndex((prev) => (prev + 1) % flatItems.length);
      }
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (flatItems.length > 0) {
        setSelectedIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length);
      }
    } else if (event.key === "Enter" && flatItems[selectedIndex]) {
      event.preventDefault();
      handleSelectItem(flatItems[selectedIndex]);
    }
  };

  const renderSection = (
    category: FlatCommandItem["category"],
    label: string,
    icon: React.ReactNode
  ) => {
    const sectionItems = flatItems
      .map((item, index) => ({ item, index }))
      .filter((entry) => entry.item.category === category);

    if (sectionItems.length === 0) return null;

    return (
      <div className="mb-3 last:mb-0">
        <div className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {icon}
          <span>{label}</span>
        </div>
        <div className="space-y-0.5">
          {sectionItems.map(({ item, index }) => {
            const isSelected = index === selectedIndex;
            return (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setSelectedIndex(index)}
                onClick={() => handleSelectItem(item)}
                className={`flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm transition-colors ${
                  isSelected
                    ? "bg-primary text-primary-foreground"
                    : "text-foreground hover:bg-accent"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 truncate font-medium">
                    {item.isStarred && (
                      <Star className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-400" />
                    )}
                    <span className="truncate">{item.title}</span>
                    {item.isShared && (
                      <Globe className="h-3 w-3 shrink-0 opacity-75" />
                    )}
                  </div>
                  {item.subtitle && (
                    <p
                      className={`truncate text-xs ${
                        isSelected
                          ? "text-primary-foreground/80"
                          : "text-muted-foreground"
                      }`}
                    >
                      {item.subtitle}
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {item.secondaryBadge && (
                    <Badge
                      variant={isSelected ? "secondary" : "outline"}
                      className="text-[10px] font-normal"
                    >
                      {item.secondaryBadge}
                    </Badge>
                  )}
                  {item.badge && (
                    <Badge
                      variant={isSelected ? "secondary" : "outline"}
                      className="text-[10px]"
                    >
                      {item.badge}
                    </Badge>
                  )}
                  <CornerDownLeft
                    className={`h-3.5 w-3.5 ${
                      isSelected ? "opacity-100" : "opacity-0"
                    }`}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Trigger button in Topbar */}
      <button
        type="button"
        onClick={openModal}
        aria-label="Open global search command palette"
        className="flex h-9 w-48 items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 text-xs text-muted-foreground transition-colors hover:bg-muted sm:w-64 md:w-80"
      >
        <span className="flex items-center gap-2 truncate">
          <Search className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">Search issues, projects, people...</span>
        </span>
        <kbd className="pointer-events-none hidden select-none items-center gap-0.5 rounded border bg-background px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground sm:inline-flex">
          <span>⌘</span>K
        </kbd>
      </button>

      {/* Native <dialog> opened with showModal() and closedby="any" for declarative light-dismiss */}
      <dialog
        ref={dialogRef}
        id="command-palette-dialog"
        {...({ closedby: "any" } as any)}
        aria-labelledby="command-palette-title"
        className="m-auto w-[min(680px,94vw)] rounded-xl border bg-card p-0 text-card-foreground shadow-2xl open:flex open:flex-col"
      >
        <h2 id="command-palette-title" className="sr-only">
          Global Search and Command Palette for {orgName}
        </h2>

        {/* Search Input Header */}
        <div className="flex items-center gap-2 border-b px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            ref={inputRef}
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder={`Search issues, projects, people, or type JQL in ${orgName}...`}
            className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          {loading && (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" />
          )}
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
              aria-label="Clear search query"
              className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <form method="dialog">
            <button
              type="submit"
              value="close"
              aria-label="Close command palette"
              className="rounded border px-2 py-0.5 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              Esc
            </button>
          </form>
        </div>

        {/* Categorized Results */}
        <div className="max-h-[65vh] overflow-y-auto p-3">
          {flatItems.length === 0 && !loading ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-foreground">
                No matching issues, projects, or people found
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Try searching by issue key (e.g. PROJ-1), summary keyword, or open the Advanced JQL Explorer.
              </p>
            </div>
          ) : (
            <>
              {renderSection(
                "ACTIONS",
                "Quick JQL & Actions",
                <Sparkles className="h-3.5 w-3.5 text-primary" />
              )}
              {renderSection(
                "ISSUES",
                "Issues",
                <FileText className="h-3.5 w-3.5 text-blue-500" />
              )}
              {renderSection(
                "PROJECTS",
                "Projects",
                <FolderKanban className="h-3.5 w-3.5 text-emerald-500" />
              )}
              {renderSection(
                "PEOPLE",
                "People",
                <Users className="h-3.5 w-3.5 text-purple-500" />
              )}
              {renderSection(
                "FILTERS",
                "Saved Filters",
                <Filter className="h-3.5 w-3.5 text-amber-500" />
              )}
            </>
          )}
        </div>

        {/* Footer with keyboard hints and direct link to Advanced Search */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-muted/30 px-4 py-2.5 text-xs text-muted-foreground">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <kbd className="rounded border bg-background px-1.5 py-0.5 font-mono text-[10px]">
                ↑↓
              </kbd>
              Navigate
            </span>
            <span className="flex items-center gap-1">
              <kbd className="rounded border bg-background px-1.5 py-0.5 font-mono text-[10px]">
                ↵
              </kbd>
              Open
            </span>
            <span className="flex items-center gap-1">
              <kbd className="rounded border bg-background px-1.5 py-0.5 font-mono text-[10px]">
                Esc
              </kbd>
              Dismiss
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              closeModal();
              router.push(
                query.trim()
                  ? `/${orgSlug}/search?jql=${encodeURIComponent(
                      `text ~ "${query.trim().replace(/"/g, "")}"`
                    )}`
                  : `/${orgSlug}/search`
              );
            }}
            className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
          >
            <span>Advanced JQL Search</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </dialog>
    </>
  );
}

