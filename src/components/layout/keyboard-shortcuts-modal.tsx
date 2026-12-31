"use client";

import * as React from "react";
import { useRouter, useParams } from "next/navigation";
import { Keyboard, X } from "lucide-react";
import { Button } from "@/components/ui/button";

export function KeyboardShortcutsModal() {
  const [isOpen, setIsOpen] = React.useState(false);
  const router = useRouter();
  const params = useParams();
  const orgSlug = params?.orgSlug as string | undefined;
  const projectKey = params?.projectKey as string | undefined;

  const dialogRef = React.useRef<HTMLDialogElement>(null);
  const pendingPrefix = React.useRef<string | null>(null);

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if user is currently typing in an input, textarea, or contentEditable
      const target = e.target as HTMLElement | null;
      if (
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }

      // Check for '?' to toggle shortcuts dialog
      if (e.key === "?" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setIsOpen((prev) => !prev);
        return;
      }

      // Jira sequence navigation: 'g' prefix
      if (e.key === "g" && !pendingPrefix.current) {
        pendingPrefix.current = "g";
        setTimeout(() => {
          pendingPrefix.current = null;
        }, 1200);
        return;
      }

      if (pendingPrefix.current === "g") {
        pendingPrefix.current = null;
        if (e.key === "s" && orgSlug) {
          router.push(`/${orgSlug}/settings`);
        } else if (e.key === "b" && orgSlug && projectKey) {
          router.push(`/${orgSlug}/projects/${projectKey}?view=backlog`);
        } else if (e.key === "k" && orgSlug && projectKey) {
          router.push(`/${orgSlug}/projects/${projectKey}?view=kanban`);
        } else if (e.key === "r" && orgSlug && projectKey) {
          router.push(`/${orgSlug}/projects/${projectKey}?view=roadmap`);
        } else if (e.key === "p" && orgSlug) {
          router.push(`/${orgSlug}/projects`);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [router, orgSlug, projectKey]);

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

  const shortcutGroups = [
    {
      title: "Global Navigation",
      shortcuts: [
        { key: "Cmd + K / Ctrl + K", desc: "Open Command Palette / Search" },
        { key: "?", desc: "Open Keyboard Shortcuts Help" },
        { key: "g then p", desc: "Go to Projects List" },
        { key: "g then s", desc: "Go to Workspace Settings" },
      ],
    },
    {
      title: "Project & Agile Views",
      shortcuts: [
        { key: "g then k", desc: "Switch to Kanban Board" },
        { key: "g then b", desc: "Switch to Scrum Backlog" },
        { key: "g then r", desc: "Switch to Roadmap Timeline" },
        { key: "c", desc: "Create New Issue" },
      ],
    },
  ];

  return (
    <>
      <dialog
        ref={dialogRef}
        closedby="any"
        aria-labelledby="shortcuts-title"
        className="w-full max-w-lg rounded-lg border bg-background p-0 shadow-2xl backdrop:bg-black/50"
      >
        <div className="p-6">
          <div className="flex items-center justify-between border-b pb-3">
            <div className="flex items-center gap-2">
              <Keyboard className="h-5 w-5 text-primary" />
              <h3 id="shortcuts-title" className="text-base font-semibold">
                Keyboard Shortcuts
              </h3>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setIsOpen(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          <div className="space-y-4 pt-4">
            {shortcutGroups.map((group, idx) => (
              <div key={idx} className="space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {group.title}
                </h4>
                <div className="divide-y rounded-md border text-xs">
                  {group.shortcuts.map((sc, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between p-2.5"
                    >
                      <span className="text-foreground">{sc.desc}</span>
                      <kbd className="rounded border bg-muted px-2 py-0.5 font-mono text-[11px] font-semibold text-muted-foreground shadow-sm">
                        {sc.key}
                      </kbd>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 flex justify-end border-t pt-3">
            <Button size="sm" onClick={() => setIsOpen(false)}>
              Got it
            </Button>
          </div>
        </div>
      </dialog>
    </>
  );
}

