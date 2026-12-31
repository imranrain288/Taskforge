import { describe, it, expect } from "vitest";
import { evaluateConditions, AutomationCondition } from "@/lib/automation";
import { IssuePriority, IssueType } from "@prisma/client";

describe("Automation Condition Matcher", () => {
  const sampleIssue = {
    summary: "Fix memory leak in websocket server",
    priority: IssuePriority.HIGH,
    type: IssueType.BUG,
    labels: ["backend", "perf", "urgent"],
    assigneeId: null,
    storyPoints: null,
    fixVersion: "v2.0",
  };

  it("passes when conditions list is empty", () => {
    expect(evaluateConditions(sampleIssue, [])).toBe(true);
  });

  it("matches EQUALS operator case-insensitively for string fields", () => {
    const conditions: AutomationCondition[] = [
      { field: "priority", operator: "EQUALS", value: "high" },
      { field: "type", operator: "EQUALS", value: "BUG" },
    ];
    expect(evaluateConditions(sampleIssue, conditions)).toBe(true);

    const nonMatching: AutomationCondition[] = [
      { field: "priority", operator: "EQUALS", value: "LOW" },
    ];
    expect(evaluateConditions(sampleIssue, nonMatching)).toBe(false);
  });

  it("matches NOT_EQUALS operator", () => {
    const conditions: AutomationCondition[] = [
      { field: "type", operator: "NOT_EQUALS", value: "STORY" },
    ];
    expect(evaluateConditions(sampleIssue, conditions)).toBe(true);
  });

  it("matches CONTAINS operator on array fields (labels)", () => {
    const conditions: AutomationCondition[] = [
      { field: "labels", operator: "CONTAINS", value: "urgent" },
    ];
    expect(evaluateConditions(sampleIssue, conditions)).toBe(true);

    const nonMatching: AutomationCondition[] = [
      { field: "labels", operator: "CONTAINS", value: "frontend" },
    ];
    expect(evaluateConditions(sampleIssue, nonMatching)).toBe(false);
  });

  it("matches CONTAINS operator on string substrings", () => {
    const conditions: AutomationCondition[] = [
      { field: "summary", operator: "CONTAINS", value: "memory leak" },
    ];
    expect(evaluateConditions(sampleIssue, conditions)).toBe(true);
  });

  it("matches IS_EMPTY and IS_NOT_EMPTY on null/undefined/empty string/array", () => {
    const emptyConditions: AutomationCondition[] = [
      { field: "assigneeId", operator: "IS_EMPTY" },
      { field: "storyPoints", operator: "IS_EMPTY" },
    ];
    expect(evaluateConditions(sampleIssue, emptyConditions)).toBe(true);

    const notEmptyConditions: AutomationCondition[] = [
      { field: "labels", operator: "IS_NOT_EMPTY" },
      { field: "summary", operator: "IS_NOT_EMPTY" },
    ];
    expect(evaluateConditions(sampleIssue, notEmptyConditions)).toBe(true);

    const failingCheck: AutomationCondition[] = [
      { field: "assigneeId", operator: "IS_NOT_EMPTY" },
    ];
    expect(evaluateConditions(sampleIssue, failingCheck)).toBe(false);
  });
});

