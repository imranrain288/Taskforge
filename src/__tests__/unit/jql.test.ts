import { describe, it, expect } from "vitest";
import { parseJqlQuery, evaluateJqlOnIssues, JqlIssueRecord, JqlEvaluationContext } from "@/lib/jql";
import { IssuePriority, IssueType } from "@prisma/client";

const mockCtx: JqlEvaluationContext = {
  currentUserId: "user-123",
  currentUserEmail: "lead@example.com",
  currentUserName: "Alex Lead",
};

const sampleIssues: JqlIssueRecord[] = [
  {
    id: "1",
    number: 1,
    key: "TF-1",
    summary: "Critical crash on checkout page",
    description: "Database times out during payment processing",
    type: IssueType.BUG,
    status: "To Do",
    statusName: "To Do",
    priority: IssuePriority.HIGHEST,
    resolution: null,
    projectId: "proj-1",
    projectKey: "TF",
    projectName: "TaskForge Core",
    reporterId: "user-123",
    reporterName: "Alex Lead",
    reporterEmail: "lead@example.com",
    assigneeId: "user-123",
    assigneeName: "Alex Lead",
    assigneeEmail: "lead@example.com",
    epicId: "",
    epicKey: "",
    sprintId: "sprint-1",
    sprintName: "Sprint 1",
    labels: ["backend", "critical"],
    components: ["API"],
    fixVersion: "v1.0",
    storyPoints: 5,
    dueDate: "2026-12-01",
    createdAt: "2026-11-01T10:00:00.000Z",
    updatedAt: "2026-11-01T10:00:00.000Z",
  },
  {
    id: "2",
    number: 2,
    key: "TF-2",
    summary: "Add dark mode toggle to navigation",
    description: "Theme switch button in header",
    type: IssueType.STORY,
    status: "In Progress",
    statusName: "In Progress",
    priority: IssuePriority.MEDIUM,
    resolution: null,
    projectId: "proj-1",
    projectKey: "TF",
    projectName: "TaskForge Core",
    reporterId: "user-456",
    reporterName: "Bob Dev",
    reporterEmail: "bob@example.com",
    assigneeId: "user-456",
    assigneeName: "Bob Dev",
    assigneeEmail: "bob@example.com",
    epicId: "",
    epicKey: "",
    sprintId: "sprint-1",
    sprintName: "Sprint 1",
    labels: ["frontend", "ui"],
    components: ["Web"],
    fixVersion: "v1.1",
    storyPoints: 3,
    dueDate: "2026-12-15",
    createdAt: "2026-11-01T11:00:00.000Z",
    updatedAt: "2026-11-01T12:00:00.000Z",
  },
  {
    id: "3",
    number: 3,
    key: "TF-3",
    summary: "Unassigned technical debt item",
    description: "Refactor legacy logging module",
    type: IssueType.TASK,
    status: "Done",
    statusName: "Done",
    priority: IssuePriority.LOW,
    resolution: "DONE",
    projectId: "proj-1",
    projectKey: "TF",
    projectName: "TaskForge Core",
    reporterId: "user-456",
    reporterName: "Bob Dev",
    reporterEmail: "bob@example.com",
    assigneeId: "",
    assigneeName: "Unassigned",
    assigneeEmail: "",
    epicId: "",
    epicKey: "",
    sprintId: "",
    sprintName: "",
    labels: ["tech-debt"],
    components: ["Core"],
    fixVersion: "",
    storyPoints: 2,
    dueDate: "",
    createdAt: "2026-10-20T10:00:00.000Z",
    updatedAt: "2026-10-25T15:00:00.000Z",
  },
];

describe("JQL Query Parser & Evaluation Engine", () => {
  it("parses simple equality condition with ORDER BY", () => {
    const parsed = parseJqlQuery("status = 'In Progress' ORDER BY priority DESC");
    expect(parsed.valid).toBe(true);
    expect(parsed.conditions).toHaveLength(1);
    expect(parsed.conditions[0]).toEqual({
      field: "status",
      operator: "=",
      value: "In Progress",
    });
    expect(parsed.orderBy).toEqual({
      field: "priority",
      direction: "DESC",
    });
  });

  it("parses IN expressions and multiple conditions joined by AND", () => {
    const parsed = parseJqlQuery(
      "type = BUG AND priority IN (HIGH, HIGHEST) AND assignee = me"
    );
    expect(parsed.valid).toBe(true);
    expect(parsed.logicalJoin).toBe("AND");
    expect(parsed.conditions).toHaveLength(3);
    expect(parsed.conditions[1]).toEqual({
      field: "priority",
      operator: "IN",
      value: ["HIGH", "HIGHEST"],
    });
  });

  it("flags invalid syntax gracefully with user-friendly error message", () => {
    const parsed = parseJqlQuery("unknown_field = 123");
    expect(parsed.valid).toBe(false);
    expect(parsed.error).toContain("Unknown JQL field");
  });

  it("evaluates 'assignee = me' correctly using context user ID", () => {
    const { valid, results } = evaluateJqlOnIssues(
      sampleIssues,
      "assignee = me",
      mockCtx
    );
    expect(valid).toBe(true);
    expect(results).toHaveLength(1);
    expect(results[0].key).toBe("TF-1");
  });

  it("evaluates 'assignee = empty' finding unassigned issues", () => {
    const { valid, results } = evaluateJqlOnIssues(
      sampleIssues,
      "assignee = empty",
      mockCtx
    );
    expect(valid).toBe(true);
    expect(results).toHaveLength(1);
    expect(results[0].key).toBe("TF-3");
  });

  it("evaluates text containment '~' operator on summary", () => {
    const { valid, results } = evaluateJqlOnIssues(
      sampleIssues,
      "summary ~ checkout",
      mockCtx
    );
    expect(valid).toBe(true);
    expect(results).toHaveLength(1);
    expect(results[0].key).toBe("TF-1");
  });

  it("filters with priority IN operator", () => {
    const { valid, results } = evaluateJqlOnIssues(
      sampleIssues,
      "priority IN (MEDIUM, HIGHEST)",
      mockCtx
    );
    expect(valid).toBe(true);
    expect(results).toHaveLength(2);
    expect(results.map((r) => r.key)).toEqual(
      expect.arrayContaining(["TF-1", "TF-2"])
    );
  });
});

