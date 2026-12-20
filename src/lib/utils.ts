import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function generateProjectKey(name: string): string {
  const words = name
    .trim()
    .replace(/[^a-zA-Z0-9\s]/g, "")
    .split(/\s+/)
    .filter(Boolean);

  if (words.length === 0) return "PROJ";
  if (words.length === 1) {
    return words[0].substring(0, 4).toUpperCase().padEnd(2, "X");
  }
  return words
    .map((w) => w[0])
    .join("")
    .substring(0, 5)
    .toUpperCase();
}

/**
 * Formats minutes into a Jira-style readable duration string (e.g. 150 -> "2h 30m").
 */
export function formatDurationMinutes(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || minutes <= 0) {
    return "0m";
  }
  const days = Math.floor(minutes / (8 * 60)); // 8h work day
  const remAfterDays = minutes % (8 * 60);
  const hours = Math.floor(remAfterDays / 60);
  const mins = remAfterDays % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (mins > 0) parts.push(`${mins}m`);
  return parts.join(" ") || "0m";
}

export const ISSUE_STATUS_OPTIONS = [
  { value: "TODO", label: "To Do" },
  { value: "IN_PROGRESS", label: "In Progress" },
  { value: "IN_REVIEW", label: "In Review" },
  { value: "DONE", label: "Done" },
] as const;

export const ISSUE_RESOLUTION_OPTIONS = [
  { value: "DONE", label: "Done" },
  { value: "WONT_DO", label: "Won't Do" },
  { value: "DUPLICATE", label: "Duplicate" },
] as const;

export const WORKFLOW_REQUIRED_FIELD_OPTIONS = [
  { key: "assigneeId", label: "Assignee" },
  { key: "resolution", label: "Resolution (Done / Won't Do / Duplicate)" },
  { key: "storyPoints", label: "Story Points" },
  { key: "dueDate", label: "Due Date" },
  { key: "fixVersion", label: "Fix Version" },
  { key: "description", label: "Description" },
  { key: "comment", label: "Transition Comment" },
] as const;

export const STATUS_COLORS = [
  "slate",
  "blue",
  "amber",
  "purple",
  "emerald",
  "rose",
] as const;

export const COMMON_TIMEZONES = [
  "UTC",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Toronto",
  "America/Sao_Paulo",
  "Europe/London",
  "Europe/Paris",
  "Europe/Berlin",
  "Europe/Amsterdam",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Asia/Kathmandu",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Asia/Seoul",
  "Australia/Sydney",
  "Pacific/Auckland",
] as const;
