import { IssuePriority, IssueType } from "@prisma/client";

export type JqlOperator =
  | "="
  | "!="
  | "~"
  | "!~"
  | ">"
  | ">="
  | "<"
  | "<="
  | "IN"
  | "NOT IN";

export interface JqlCondition {
  field: string;
  operator: JqlOperator;
  value: string | string[];
}

export interface JqlOrderBy {
  field: string;
  direction: "ASC" | "DESC";
}

export interface ParsedJqlQuery {
  valid: boolean;
  error?: string;
  logicalJoin: "AND" | "OR";
  conditions: JqlCondition[];
  orderBy?: JqlOrderBy;
}

export interface JqlIssueRecord {
  id: string;
  number: number;
  key: string;
  summary: string;
  description: string;
  type: IssueType;
  status: string;
  statusName?: string;
  priority: IssuePriority;
  resolution: string | null;
  projectId: string;
  projectKey: string;
  projectName: string;
  reporterId: string;
  reporterName: string;
  reporterEmail: string;
  assigneeId: string;
  assigneeName: string;
  assigneeEmail: string;
  epicId: string;
  epicKey: string;
  sprintId: string;
  sprintName: string;
  labels: string[];
  components: string[];
  fixVersion: string;
  storyPoints: number | null;
  dueDate: string;
  createdAt: string;
  updatedAt: string;
}

export interface JqlEvaluationContext {
  currentUserId: string;
  currentUserEmail: string;
  currentUserName: string;
}

export const PRIORITY_WEIGHT: Record<string, number> = {
  LOWEST: 1,
  LOW: 2,
  MEDIUM: 3,
  HIGH: 4,
  HIGHEST: 5,
};

const SUPPORTED_FIELDS = new Set([
  "assignee",
  "reporter",
  "status",
  "priority",
  "type",
  "issuetype",
  "project",
  "resolution",
  "sprint",
  "epic",
  "label",
  "labels",
  "component",
  "components",
  "fixversion",
  "version",
  "summary",
  "description",
  "text",
  "key",
  "points",
  "storypoints",
  "due",
  "duedate",
  "created",
  "createdat",
  "updated",
  "updatedat",
]);

const SUPPORTED_ORDER_FIELDS = new Set([
  "priority",
  "status",
  "type",
  "key",
  "number",
  "summary",
  "assignee",
  "project",
  "points",
  "storypoints",
  "due",
  "duedate",
  "created",
  "createdat",
  "updated",
  "updatedat",
]);

function stripQuotes(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function normalizeStatusToken(val: string): string {
  return val
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
}

/**
 * Parses a JQL-like query string such as:
 *   assignee = me AND status != Done ORDER BY priority
 *   project = PROJ AND priority IN (HIGH, HIGHEST) ORDER BY created DESC
 */
export function parseJqlQuery(rawQuery: string): ParsedJqlQuery {
  const query = rawQuery.trim();
  if (!query) {
    return {
      valid: true,
      logicalJoin: "AND",
      conditions: [],
    };
  }

  // 1. Extract optional ORDER BY clause at the end
  let filterPart = query;
  let orderBy: JqlOrderBy | undefined;

  const orderByMatch = query.match(/\bORDER\s+BY\s+(.+)$/i);
  if (orderByMatch && orderByMatch.index !== undefined) {
    filterPart = query.slice(0, orderByMatch.index).trim();
    const orderClause = orderByMatch[1].trim();
    const orderTokens = orderClause.split(/\s+/);
    const rawOrderField = (orderTokens[0] || "").toLowerCase();

    if (!SUPPORTED_ORDER_FIELDS.has(rawOrderField)) {
      return {
        valid: false,
        error: `Unknown ORDER BY field "${orderTokens[0]}". Try: priority, status, created, updated, due, points, key.`,
        logicalJoin: "AND",
        conditions: [],
      };
    }

    const dirToken = (orderTokens[1] || "").toUpperCase();
    if (dirToken && dirToken !== "ASC" && dirToken !== "DESC") {
      return {
        valid: false,
        error: `Invalid sort direction "${orderTokens[1]}". Expected ASC or DESC.`,
        logicalJoin: "AND",
        conditions: [],
      };
    }

    // Default sort direction: priority, created, updated, points default to DESC; others ASC
    const defaultDir = ["priority", "created", "createdat", "updated", "updatedat", "points", "storypoints"].includes(
      rawOrderField
    )
      ? "DESC"
      : "ASC";

    orderBy = {
      field: rawOrderField,
      direction: (dirToken as "ASC" | "DESC") || defaultDir,
    };
  }

  if (!filterPart) {
    return {
      valid: true,
      logicalJoin: "AND",
      conditions: [],
      orderBy,
    };
  }

  // 2. Determine logical join (AND vs OR)
  const hasOr = /\s+OR\s+/i.test(filterPart);
  const logicalJoin: "AND" | "OR" = hasOr ? "OR" : "AND";
  const rawClauses = filterPart
    .split(/\s+(?:AND|OR)\s+/i)
    .map((c) => c.trim())
    .filter(Boolean);

  const conditions: JqlCondition[] = [];

  for (const clause of rawClauses) {
    // Match IN / NOT IN first
    const inMatch = clause.match(
      /^([a-zA-Z_]+)\s+(NOT\s+IN|IN)\s*\(([^)]+)\)$/i
    );
    if (inMatch) {
      const field = inMatch[1].toLowerCase();
      if (!SUPPORTED_FIELDS.has(field)) {
        return {
          valid: false,
          error: `Unknown JQL field "${inMatch[1]}". Supported fields: assignee, reporter, status, priority, type, project, resolution, sprint, epic, labels, summary, points, due.`,
          logicalJoin,
          conditions: [],
        };
      }
      const op = inMatch[2].toUpperCase().replace(/\s+/g, " ") as JqlOperator;
      const listValues = inMatch[3]
        .split(",")
        .map((item) => stripQuotes(item))
        .filter(Boolean);

      if (listValues.length === 0) {
        return {
          valid: false,
          error: `Empty list in "${clause}". Provide at least one value inside parentheses.`,
          logicalJoin,
          conditions: [],
        };
      }

      conditions.push({
        field,
        operator: op,
        value: listValues,
      });
      continue;
    }

    // Match binary comparison operators: !=, !~, >=, <=, =, ~, >, <
    const binMatch = clause.match(
      /^([a-zA-Z_]+)\s*(!=|!~|>=|<=|=|~|>|<)\s*(.+)$/
    );
    if (!binMatch) {
      return {
        valid: false,
        error: `Could not parse JQL expression "${clause}". Example: assignee = me AND status != Done`,
        logicalJoin,
        conditions: [],
      };
    }

    const field = binMatch[1].toLowerCase();
    const operator = binMatch[2] as JqlOperator;
    const rawValue = stripQuotes(binMatch[3]);

    if (!SUPPORTED_FIELDS.has(field)) {
      return {
        valid: false,
        error: `Unknown JQL field "${binMatch[1]}". Supported fields: assignee, reporter, status, priority, type, project, resolution, sprint, epic, labels, summary, points, due.`,
        logicalJoin,
        conditions: [],
      };
    }

    if (!rawValue) {
      return {
        valid: false,
        error: `Missing value for field "${binMatch[1]}" in "${clause}".`,
        logicalJoin,
        conditions: [],
      };
    }

    conditions.push({
      field,
      operator,
      value: rawValue,
    });
  }

  return {
    valid: true,
    logicalJoin,
    conditions,
    orderBy,
  };
}

function isEmptyToken(val: string): boolean {
  const lower = val.trim().toLowerCase();
  return (
    lower === "empty" ||
    lower === "null" ||
    lower === "none" ||
    lower === "unassigned" ||
    lower === "unresolved"
  );
}

function isMeToken(val: string): boolean {
  const lower = val.trim().toLowerCase();
  return lower === "me" || lower === "currentuser()";
}

function matchesSingleCondition(
  issue: JqlIssueRecord,
  cond: JqlCondition,
  ctx: JqlEvaluationContext
): boolean {
  const { field, operator, value } = cond;
  const strVal = Array.isArray(value) ? value[0] || "" : value;
  const listVals = Array.isArray(value) ? value : [value];

  switch (field) {
    case "assignee": {
      const checkMatch = (v: string): boolean => {
        if (isMeToken(v)) {
          return issue.assigneeId === ctx.currentUserId;
        }
        if (isEmptyToken(v)) {
          return !issue.assigneeId;
        }
        const q = v.toLowerCase();
        return (
          issue.assigneeId.toLowerCase() === q ||
          issue.assigneeName.toLowerCase().includes(q) ||
          issue.assigneeEmail.toLowerCase() === q
        );
      };

      if (operator === "=") return checkMatch(strVal);
      if (operator === "!=") return !checkMatch(strVal);
      if (operator === "~") return checkMatch(strVal);
      if (operator === "IN") return listVals.some(checkMatch);
      if (operator === "NOT IN") return !listVals.some(checkMatch);
      return false;
    }

    case "reporter": {
      const checkMatch = (v: string): boolean => {
        if (isMeToken(v)) {
          return issue.reporterId === ctx.currentUserId;
        }
        const q = v.toLowerCase();
        return (
          issue.reporterId.toLowerCase() === q ||
          issue.reporterName.toLowerCase().includes(q) ||
          issue.reporterEmail.toLowerCase() === q
        );
      };

      if (operator === "=") return checkMatch(strVal);
      if (operator === "!=") return !checkMatch(strVal);
      if (operator === "~") return checkMatch(strVal);
      if (operator === "IN") return listVals.some(checkMatch);
      if (operator === "NOT IN") return !listVals.some(checkMatch);
      return false;
    }

    case "status": {
      const issueStatusKey = normalizeStatusToken(issue.status);
      const issueStatusName = normalizeStatusToken(
        issue.statusName || issue.status
      );

      const checkStatus = (v: string): boolean => {
        const target = normalizeStatusToken(v);
        return (
          issueStatusKey === target ||
          issueStatusName === target ||
          (target === "TO_DO" && issueStatusKey === "TODO") ||
          (target === "TODO" && issueStatusKey === "TO_DO")
        );
      };

      if (operator === "=") return checkStatus(strVal);
      if (operator === "!=") return !checkStatus(strVal);
      if (operator === "IN") return listVals.some(checkStatus);
      if (operator === "NOT IN") return !listVals.some(checkStatus);
      return false;
    }

    case "priority": {
      const issuePrio = issue.priority.toUpperCase();
      const issueWeight = PRIORITY_WEIGHT[issuePrio] || 0;
      const targetWeight = PRIORITY_WEIGHT[strVal.toUpperCase()] || 0;

      if (operator === "=") return issuePrio === strVal.toUpperCase();
      if (operator === "!=") return issuePrio !== strVal.toUpperCase();
      if (operator === ">") return issueWeight > targetWeight;
      if (operator === ">=") return issueWeight >= targetWeight;
      if (operator === "<") return issueWeight < targetWeight;
      if (operator === "<=") return issueWeight <= targetWeight;
      if (operator === "IN") {
        return listVals.some((v) => v.toUpperCase() === issuePrio);
      }
      if (operator === "NOT IN") {
        return !listVals.some((v) => v.toUpperCase() === issuePrio);
      }
      return false;
    }

    case "type":
    case "issuetype": {
      const normalizeType = (v: string) =>
        v.trim().toUpperCase().replace(/[\s-]+/g, "");
      const issueTypeNorm = normalizeType(issue.type);

      if (operator === "=") return issueTypeNorm === normalizeType(strVal);
      if (operator === "!=") return issueTypeNorm !== normalizeType(strVal);
      if (operator === "IN") {
        return listVals.some((v) => normalizeType(v) === issueTypeNorm);
      }
      if (operator === "NOT IN") {
        return !listVals.some((v) => normalizeType(v) === issueTypeNorm);
      }
      return false;
    }

    case "project": {
      const checkProj = (v: string) => {
        const q = v.trim().toLowerCase();
        return (
          issue.projectKey.toLowerCase() === q ||
          issue.projectName.toLowerCase() === q ||
          issue.projectId.toLowerCase() === q
        );
      };
      if (operator === "=") return checkProj(strVal);
      if (operator === "!=") return !checkProj(strVal);
      if (operator === "IN") return listVals.some(checkProj);
      if (operator === "NOT IN") return !listVals.some(checkProj);
      return false;
    }

    case "resolution": {
      const checkRes = (v: string) => {
        if (isEmptyToken(v)) return !issue.resolution;
        const norm = v
          .trim()
          .toUpperCase()
          .replace(/['\s-]+/g, "_");
        return (issue.resolution || "").toUpperCase() === norm;
      };
      if (operator === "=") return checkRes(strVal);
      if (operator === "!=") return !checkRes(strVal);
      if (operator === "IN") return listVals.some(checkRes);
      if (operator === "NOT IN") return !listVals.some(checkRes);
      return false;
    }

    case "sprint": {
      const checkSprint = (v: string) => {
        if (isEmptyToken(v)) return !issue.sprintId;
        const q = v.trim().toLowerCase();
        return (
          issue.sprintName.toLowerCase().includes(q) ||
          issue.sprintId.toLowerCase() === q
        );
      };
      if (operator === "=") return checkSprint(strVal);
      if (operator === "!=") return !checkSprint(strVal);
      if (operator === "~") return checkSprint(strVal);
      return false;
    }

    case "epic": {
      const checkEpic = (v: string) => {
        if (isEmptyToken(v)) return !issue.epicId;
        const q = v.trim().toLowerCase();
        return (
          issue.epicKey.toLowerCase() === q ||
          issue.epicId.toLowerCase() === q
        );
      };
      if (operator === "=") return checkEpic(strVal);
      if (operator === "!=") return !checkEpic(strVal);
      return false;
    }

    case "label":
    case "labels": {
      const lowerLabels = issue.labels.map((l) => l.toLowerCase());
      const checkLbl = (v: string) => {
        if (isEmptyToken(v)) return lowerLabels.length === 0;
        const q = v.trim().toLowerCase();
        return lowerLabels.some((l) => l === q || l.includes(q));
      };
      if (operator === "=" || operator === "~") return checkLbl(strVal);
      if (operator === "!=" || operator === "!~") return !checkLbl(strVal);
      if (operator === "IN") return listVals.some(checkLbl);
      if (operator === "NOT IN") return !listVals.some(checkLbl);
      return false;
    }

    case "component":
    case "components": {
      const lowerComps = issue.components.map((c) => c.toLowerCase());
      const checkComp = (v: string) => {
        if (isEmptyToken(v)) return lowerComps.length === 0;
        const q = v.trim().toLowerCase();
        return lowerComps.some((c) => c === q || c.includes(q));
      };
      if (operator === "=" || operator === "~") return checkComp(strVal);
      if (operator === "!=" || operator === "!~") return !checkComp(strVal);
      if (operator === "IN") return listVals.some(checkComp);
      return false;
    }

    case "fixversion":
    case "version": {
      if (isEmptyToken(strVal)) {
        return operator === "=" ? !issue.fixVersion : !!issue.fixVersion;
      }
      const match =
        issue.fixVersion.toLowerCase() === strVal.toLowerCase() ||
        issue.fixVersion.toLowerCase().includes(strVal.toLowerCase());
      return operator === "!=" || operator === "!~" ? !match : match;
    }

    case "summary":
    case "description":
    case "text": {
      const q = strVal.toLowerCase();
      const targetText =
        field === "summary"
          ? issue.summary.toLowerCase()
          : field === "description"
            ? issue.description.toLowerCase()
            : `${issue.key} ${issue.summary} ${issue.description}`.toLowerCase();
      const has = targetText.includes(q);
      if (operator === "!=" || operator === "!~") return !has;
      return has;
    }

    case "key": {
      const k = issue.key.toUpperCase();
      if (operator === "=") return k === strVal.toUpperCase();
      if (operator === "!=") return k !== strVal.toUpperCase();
      if (operator === "IN") {
        return listVals.some((v) => v.toUpperCase() === k);
      }
      return false;
    }

    case "points":
    case "storypoints": {
      if (isEmptyToken(strVal)) {
        return operator === "="
          ? issue.storyPoints === null
          : issue.storyPoints !== null;
      }
      if (issue.storyPoints === null) return false;
      const num = Number(strVal);
      if (Number.isNaN(num)) return false;
      if (operator === "=") return issue.storyPoints === num;
      if (operator === "!=") return issue.storyPoints !== num;
      if (operator === ">") return issue.storyPoints > num;
      if (operator === ">=") return issue.storyPoints >= num;
      if (operator === "<") return issue.storyPoints < num;
      if (operator === "<=") return issue.storyPoints <= num;
      return false;
    }

    case "due":
    case "duedate":
    case "created":
    case "createdat":
    case "updated":
    case "updatedat": {
      const rawDate =
        field.startsWith("due")
          ? issue.dueDate
          : field.startsWith("created")
            ? issue.createdAt
            : issue.updatedAt;

      if (isEmptyToken(strVal)) {
        return operator === "=" ? !rawDate : !!rawDate;
      }
      if (!rawDate) return false;

      const dIssue = rawDate.slice(0, 10);
      const dTarget = strVal.slice(0, 10);

      if (operator === "=") return dIssue === dTarget;
      if (operator === "!=") return dIssue !== dTarget;
      if (operator === ">") return dIssue > dTarget;
      if (operator === ">=") return dIssue >= dTarget;
      if (operator === "<") return dIssue < dTarget;
      if (operator === "<=") return dIssue <= dTarget;
      return false;
    }

    default:
      return true;
  }
}

function sortIssuesByJqlOrder(
  issues: JqlIssueRecord[],
  orderBy?: JqlOrderBy
): JqlIssueRecord[] {
  if (!orderBy) return issues;
  const { field, direction } = orderBy;
  const mult = direction === "ASC" ? 1 : -1;

  return [...issues].sort((a, b) => {
    switch (field) {
      case "priority": {
        const wa = PRIORITY_WEIGHT[a.priority] || 0;
        const wb = PRIORITY_WEIGHT[b.priority] || 0;
        return (wa - wb) * mult;
      }
      case "points":
      case "storypoints": {
        const pa = a.storyPoints ?? -1;
        const pb = b.storyPoints ?? -1;
        return (pa - pb) * mult;
      }
      case "due":
      case "duedate": {
        const da = a.dueDate || "9999-12-31";
        const db = b.dueDate || "9999-12-31";
        return da.localeCompare(db) * mult;
      }
      case "created":
      case "createdat":
        return a.createdAt.localeCompare(b.createdAt) * mult;
      case "updated":
      case "updatedat":
        return a.updatedAt.localeCompare(b.updatedAt) * mult;
      case "status":
        return a.status.localeCompare(b.status) * mult;
      case "type":
        return a.type.localeCompare(b.type) * mult;
      case "assignee":
        return a.assigneeName.localeCompare(b.assigneeName) * mult;
      case "project":
        return a.projectKey.localeCompare(b.projectKey) * mult;
      case "summary":
        return a.summary.localeCompare(b.summary) * mult;
      case "key":
      case "number":
      default:
        return (a.number - b.number) * mult;
    }
  });
}

/**
 * Evaluates a JQL-like query string against a collection of issues.
 */
export function evaluateJqlOnIssues(
  issues: JqlIssueRecord[],
  rawJql: string,
  ctx: JqlEvaluationContext
): {
  valid: boolean;
  error?: string;
  results: JqlIssueRecord[];
} {
  const parsed = parseJqlQuery(rawJql);
  if (!parsed.valid) {
    return {
      valid: false,
      error: parsed.error,
      results: [],
    };
  }

  const filtered = issues.filter((issue) => {
    if (parsed.conditions.length === 0) return true;
    if (parsed.logicalJoin === "OR") {
      return parsed.conditions.some((cond) =>
        matchesSingleCondition(issue, cond, ctx)
      );
    }
    return parsed.conditions.every((cond) =>
      matchesSingleCondition(issue, cond, ctx)
    );
  });

  const sorted = sortIssuesByJqlOrder(filtered, parsed.orderBy);

  return {
    valid: true,
    results: sorted,
  };
}

export const JQL_PRESET_EXAMPLES: { label: string; jql: string }[] = [
  {
    label: "Assigned to Me & Open",
    jql: "assignee = me AND status != Done ORDER BY priority DESC",
  },
  {
    label: "High-Priority Bugs",
    jql: "type = BUG AND priority IN (HIGH, HIGHEST) ORDER BY priority DESC",
  },
  {
    label: "Unassigned Work",
    jql: "assignee = Empty AND status != Done ORDER BY created DESC",
  },
  {
    label: "In Progress Items",
    jql: 'status = "In Progress" ORDER BY updated DESC',
  },
  {
    label: "Reported by Me",
    jql: "reporter = me ORDER BY created DESC",
  },
  {
    label: "Unresolved Epics",
    jql: "type = EPIC AND resolution = Unresolved ORDER BY created DESC",
  },
];

