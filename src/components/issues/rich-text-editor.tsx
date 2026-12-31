"use client";

import * as React from "react";
import {
  Bold,
  Italic,
  Heading2,
  List,
  Code,
  Quote,
  Eye,
  Edit3,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

interface RichTextEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  rows?: number;
  id?: string;
}

/**
 * Rich-text toolbar editor with Write / Preview tabs.
 * Renders formatted blocks via safe React JSX elements (RichTextRenderer).
 */
export function RichTextEditor({
  value,
  onChange,
  placeholder = "Add a detailed description... Supports **bold**, *italic*, ## headings, - lists, `code`, and > quotes.",
  rows = 5,
  id,
}: RichTextEditorProps) {
  const [mode, setMode] = React.useState<"write" | "preview">("write");
  const textareaRef = React.useRef<HTMLTextAreaElement | null>(null);

  const insertFormat = (prefix: string, suffix = "") => {
    const el = textareaRef.current;
    if (!el) {
      onChange(`${value}${prefix}${suffix}`);
      return;
    }

    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = value.slice(start, end) || "text";
    const updated =
      value.slice(0, start) + prefix + selected + suffix + value.slice(end);
    onChange(updated);

    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(
        start + prefix.length,
        start + prefix.length + selected.length
      );
    });
  };

  return (
    <div className="rounded-md border border-input bg-background">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1 border-b bg-muted/40 px-2 py-1.5">
        <div className="flex items-center gap-0.5">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            title="Heading"
            onClick={() => insertFormat("\n## ", "\n")}
          >
            <Heading2 className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            title="Bold"
            onClick={() => insertFormat("**", "**")}
          >
            <Bold className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            title="Italic"
            onClick={() => insertFormat("*", "*")}
          >
            <Italic className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            title="Bullet List"
            onClick={() => insertFormat("\n- ", "")}
          >
            <List className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            title="Inline Code"
            onClick={() => insertFormat("`", "`")}
          >
            <Code className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            title="Quote"
            onClick={() => insertFormat("\n> ", "")}
          >
            <Quote className="h-3.5 w-3.5" />
          </Button>
        </div>

        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant={mode === "write" ? "secondary" : "ghost"}
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={() => setMode("write")}
          >
            <Edit3 className="mr-1 h-3 w-3" />
            Write
          </Button>
          <Button
            type="button"
            variant={mode === "preview" ? "secondary" : "ghost"}
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={() => setMode("preview")}
          >
            <Eye className="mr-1 h-3 w-3" />
            Preview
          </Button>
        </div>
      </div>

      {/* Body */}
      {mode === "write" ? (
        <Textarea
          id={id}
          ref={textareaRef}
          rows={rows}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="border-0 focus-visible:ring-0"
        />
      ) : (
        <div className="min-h-[110px] p-3">
          {value.trim() ? (
            <RichTextRenderer content={value} />
          ) : (
            <p className="text-xs italic text-muted-foreground">
              Nothing to preview yet.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Safe React-based Rich Text & @mention renderer (never uses dangerouslySetInnerHTML).
 */
export function RichTextRenderer({
  content,
  className,
}: {
  content: string | null | undefined;
  className?: string;
}) {
  if (!content || !content.trim()) {
    return (
      <p className="text-sm italic text-muted-foreground">
        No description provided.
      </p>
    );
  }

  const lines = content.split("\n");

  const renderInline = (text: string): React.ReactNode[] => {
    // Tokenize inline **bold**, `code`, *italic*, and @mentions safely into React nodes
    const tokens = text.split(
      /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*|@[a-zA-Z0-9._+-]+(?:@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})?)/g
    );
    return tokens.map((token, idx) => {
      if (token.startsWith("**") && token.endsWith("**") && token.length > 4) {
        return (
          <strong key={idx} className="font-semibold text-foreground">
            {token.slice(2, -2)}
          </strong>
        );
      }
      if (token.startsWith("`") && token.endsWith("`") && token.length > 2) {
        return (
          <code
            key={idx}
            className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-primary"
          >
            {token.slice(1, -1)}
          </code>
        );
      }
      if (token.startsWith("*") && token.endsWith("*") && token.length > 2) {
        return (
          <em key={idx} className="italic">
            {token.slice(1, -1)}
          </em>
        );
      }
      if (token.startsWith("@") && token.length > 1) {
        return (
          <span
            key={idx}
            className="inline-flex items-center rounded bg-primary/15 px-1.5 py-0.5 text-xs font-semibold text-primary"
          >
            {token}
          </span>
        );
      }
      return <React.Fragment key={idx}>{token}</React.Fragment>;
    });
  };

  return (
    <div className={cn("space-y-1.5 text-sm leading-relaxed", className)}>
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <div key={i} className="h-1.5" />;
        }
        if (trimmed.startsWith("### ")) {
          return (
            <h4 key={i} className="pt-1 text-sm font-bold text-foreground">
              {renderInline(trimmed.slice(4))}
            </h4>
          );
        }
        if (trimmed.startsWith("## ")) {
          return (
            <h3 key={i} className="pt-1 text-base font-bold text-foreground">
              {renderInline(trimmed.slice(3))}
            </h3>
          );
        }
        if (trimmed.startsWith("# ")) {
          return (
            <h2 key={i} className="pt-1 text-lg font-bold text-foreground">
              {renderInline(trimmed.slice(2))}
            </h2>
          );
        }
        if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
          return (
            <div key={i} className="flex items-start gap-2 pl-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
              <span>{renderInline(trimmed.slice(2))}</span>
            </div>
          );
        }
        if (trimmed.startsWith("> ")) {
          return (
            <blockquote
              key={i}
              className="border-l-2 border-primary/50 pl-3 italic text-muted-foreground"
            >
              {renderInline(trimmed.slice(2))}
            </blockquote>
          );
        }
        return <p key={i}>{renderInline(line)}</p>;
      })}
    </div>
  );
}

