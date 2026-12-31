import { IssuePriority, IssueType, SprintStatus } from "@prisma/client";

export interface AnalyticsIssue {
  id: string;
  key: string;
  summary: string;
  type: IssueType;
  status: string;
  priority: IssuePriority;
  storyPoints: number | null;
  projectId: string;
  projectKey: string;
  projectName: string;
  sprintId: string | null;
  sprintName: string | null;
  assigneeId: string | null;
  assigneeName: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
}

export interface AnalyticsSprint {
  id: string;
  name: string;
  goal: string | null;
  status: SprintStatus;
  projectId: string;
  projectKey: string;
  projectName: string;
  startDate: string | null;
  endDate: string | null;
  completedAt: string | null;
}

export interface AnalyticsMember {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface BurndownPoint {
  date: string;
  label: string;
  idealRemaining: number;
  actualRemaining: number;
  remainingIssues: number;
}

export interface BurnupPoint {
  date: string;
  label: string;
  totalScope: number;
  completedScope: number;
  completedIssues: number;
}

export interface VelocityPoint {
  sprintId: string;
  sprintName: string;
  status: string;
  committedPoints: number;
  completedPoints: number;
  committedIssues: number;
  completedIssues: number;
  completionRate: number;
}

export interface CumulativeFlowPoint {
  date: string;
  label: string;
  todo: number;
  inProgress: number;
  inReview: number;
  done: number;
}

export interface CreatedVsResolvedPoint {
  date: string;
  label: string;
  created: number;
  resolved: number;
  cumulativeCreated: number;
  cumulativeResolved: number;
}

export interface WorkloadUserPoint {
  userId: string;
  name: string;
  todo: number;
  inProgress: number;
  inReview: number;
  done: number;
  openIssues: number;
  openPoints: number;
  completedPoints: number;
}

export interface SprintReportData {
  sprint: AnalyticsSprint | null;
  totalIssues: number;
  completedIssuesCount: number;
  incompleteIssuesCount: number;
  committedPoints: number;
  completedPoints: number;
  incompletePoints: number;
  completionPercentage: number;
  completedIssues: AnalyticsIssue[];
  incompleteIssues: AnalyticsIssue[];
}

function isDoneStatus(status: string): boolean {
  const norm = status.trim().toUpperCase().replace(/[\s-]+/g, "_");
  return norm === "DONE" || norm === "CLOSED" || norm === "RESOLVED";
}

function isInReviewStatus(status: string): boolean {
  const norm = status.trim().toUpperCase().replace(/[\s-]+/g, "_");
  return norm === "IN_REVIEW" || norm === "REVIEW" || norm === "QA";
}

function isInProgressStatus(status: string): boolean {
  const norm = status.trim().toUpperCase().replace(/[\s-]+/g, "_");
  return norm === "IN_PROGRESS" || norm === "DOING" || norm === "ACTIVE";
}

/**
 * Returns story points for an issue, falling back to 1 weight unit if storyPoints is null
 * so burndown/burnup/velocity charts still render meaningful curves when teams track by issue count.
 */
function effectivePoints(issue: AnalyticsIssue): number {
  return issue.storyPoints !== null && issue.storyPoints > 0
    ? issue.storyPoints
    : 1;
}

function getEffectiveResolvedDate(issue: AnalyticsIssue): Date | null {
  if (issue.resolvedAt) {
    return new Date(issue.resolvedAt);
  }
  if (isDoneStatus(issue.status)) {
    return new Date(issue.updatedAt);
  }
  return null;
}

function generateDateBuckets(startDate: Date, endDate: Date): Date[] {
  const dates: Date[] = [];
  const cursor = new Date(startDate);
  cursor.setHours(23, 59, 59, 999);

  const end = new Date(endDate);
  end.setHours(23, 59, 59, 999);

  let guard = 0;
  while (cursor <= end && guard < 120) {
    dates.push(new Date(cursor));
    cursor.setDate(cursor.getDate() + 1);
    guard++;
  }

  if (dates.length === 0) {
    dates.push(end);
  }
  return dates;
}

function formatShortDate(d: Date): string {
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function pickTargetSprint(
  sprints: AnalyticsSprint[],
  projectId?: string | null,
  sprintId?: string | null
): AnalyticsSprint | null {
  const scoped = projectId
    ? sprints.filter((s) => s.projectId === projectId)
    : sprints;

  if (sprintId) {
    const exact = scoped.find((s) => s.id === sprintId);
    if (exact) return exact;
  }

  const active = scoped.find((s) => s.status === "ACTIVE");
  if (active) return active;

  const completed = scoped.find((s) => s.status === "COMPLETED");
  if (completed) return completed;

  return scoped[0] || null;
}

/**
 * 1. Sprint Burndown Data (Ideal vs Actual Remaining Points)
 */
export function computeBurndownData(
  issues: AnalyticsIssue[],
  sprints: AnalyticsSprint[],
  projectId?: string | null,
  sprintId?: string | null,
  daysRange = 14
): { sprint: AnalyticsSprint | null; data: BurndownPoint[] } {
  const targetSprint = pickTargetSprint(sprints, projectId, sprintId);

  let scopedIssues = projectId
    ? issues.filter((i) => i.projectId === projectId)
    : issues;

  if (targetSprint) {
    const sprintIssues = scopedIssues.filter(
      (i) => i.sprintId === targetSprint.id
    );
    if (sprintIssues.length > 0) {
      scopedIssues = sprintIssues;
    }
  }

  const now = new Date();
  const start =
    targetSprint?.startDate
      ? new Date(targetSprint.startDate)
      : new Date(now.getTime() - (daysRange - 1) * 86400000);
  const end =
    targetSprint?.endDate
      ? new Date(targetSprint.endDate)
      : now;

  const buckets = generateDateBuckets(start, end);
  const totalPoints = scopedIssues.reduce(
    (sum, i) => sum + effectivePoints(i),
    0
  );
  const totalSteps = Math.max(1, buckets.length - 1);

  const data: BurndownPoint[] = buckets.map((bucketDate, index) => {
    const idealRemaining = Math.max(
      0,
      Number((totalPoints * (1 - index / totalSteps)).toFixed(1))
    );

    let completedByDate = 0;
    let remainingCount = 0;

    for (const issue of scopedIssues) {
      const resolvedDate = getEffectiveResolvedDate(issue);
      if (resolvedDate && resolvedDate <= bucketDate) {
        completedByDate += effectivePoints(issue);
      } else {
        remainingCount += 1;
      }
    }

    const actualRemaining = Math.max(
      0,
      Number((totalPoints - completedByDate).toFixed(1))
    );

    return {
      date: bucketDate.toISOString().slice(0, 10),
      label: formatShortDate(bucketDate),
      idealRemaining,
      actualRemaining,
      remainingIssues: remainingCount,
    };
  });

  return { sprint: targetSprint, data };
}

/**
 * 2. Sprint Burnup Data (Total Scope vs Completed Scope over time)
 */
export function computeBurnupData(
  issues: AnalyticsIssue[],
  sprints: AnalyticsSprint[],
  projectId?: string | null,
  sprintId?: string | null,
  daysRange = 14
): { sprint: AnalyticsSprint | null; data: BurnupPoint[] } {
  const targetSprint = pickTargetSprint(sprints, projectId, sprintId);

  let scopedIssues = projectId
    ? issues.filter((i) => i.projectId === projectId)
    : issues;

  if (targetSprint) {
    const sprintIssues = scopedIssues.filter(
      (i) => i.sprintId === targetSprint.id
    );
    if (sprintIssues.length > 0) {
      scopedIssues = sprintIssues;
    }
  }

  const now = new Date();
  const start =
    targetSprint?.startDate
      ? new Date(targetSprint.startDate)
      : new Date(now.getTime() - (daysRange - 1) * 86400000);
  const end =
    targetSprint?.endDate
      ? new Date(targetSprint.endDate)
      : now;

  const buckets = generateDateBuckets(start, end);
  const totalFullScope = scopedIssues.reduce(
    (sum, i) => sum + effectivePoints(i),
    0
  );

  const data: BurnupPoint[] = buckets.map((bucketDate) => {
    let scopePoints = 0;
    let completedPoints = 0;
    let completedCount = 0;

    for (const issue of scopedIssues) {
      const createdDate = new Date(issue.createdAt);
      if (createdDate <= bucketDate) {
        scopePoints += effectivePoints(issue);
      }
      const resolvedDate = getEffectiveResolvedDate(issue);
      if (resolvedDate && resolvedDate <= bucketDate) {
        completedPoints += effectivePoints(issue);
        completedCount += 1;
      }
    }

    return {
      date: bucketDate.toISOString().slice(0, 10),
      label: formatShortDate(bucketDate),
      totalScope: Math.max(scopePoints, totalFullScope),
      completedScope: completedPoints,
      completedIssues: completedCount,
    };
  });

  return { sprint: targetSprint, data };
}

/**
 * 3. Velocity Chart Data (Committed vs Completed Points across Sprints)
 */
export function computeVelocityData(
  issues: AnalyticsIssue[],
  sprints: AnalyticsSprint[],
  projectId?: string | null
): VelocityPoint[] {
  const scopedSprints = projectId
    ? sprints.filter((s) => s.projectId === projectId)
    : sprints;

  const scopedIssues = projectId
    ? issues.filter((i) => i.projectId === projectId)
    : issues;

  const points: VelocityPoint[] = scopedSprints.map((sprint) => {
    const sprintIssues = scopedIssues.filter((i) => i.sprintId === sprint.id);
    const committedPoints = sprintIssues.reduce(
      (sum, i) => sum + effectivePoints(i),
      0
    );
    const doneIssues = sprintIssues.filter((i) => isDoneStatus(i.status));
    const completedPoints = doneIssues.reduce(
      (sum, i) => sum + effectivePoints(i),
      0
    );

    const completionRate =
      committedPoints > 0
        ? Math.round((completedPoints / committedPoints) * 100)
        : 0;

    return {
      sprintId: sprint.id,
      sprintName: sprint.name,
      status: sprint.status,
      committedPoints,
      completedPoints,
      committedIssues: sprintIssues.length,
      completedIssues: doneIssues.length,
      completionRate,
    };
  });

  // Also include a summary bar for non-sprint / Kanban issues if no sprints exist or alongside sprints
  const unassignedSprintIssues = scopedIssues.filter((i) => !i.sprintId);
  if (points.length === 0 || unassignedSprintIssues.length > 0) {
    const committedPoints = unassignedSprintIssues.reduce(
      (sum, i) => sum + effectivePoints(i),
      0
    );
    const doneIssues = unassignedSprintIssues.filter((i) =>
      isDoneStatus(i.status)
    );
    const completedPoints = doneIssues.reduce(
      (sum, i) => sum + effectivePoints(i),
      0
    );
    points.push({
      sprintId: "kanban-flow",
      sprintName: points.length === 0 ? "Continuous Flow" : "Backlog / Kanban",
      status: "ACTIVE",
      committedPoints,
      completedPoints,
      committedIssues: unassignedSprintIssues.length,
      completedIssues: doneIssues.length,
      completionRate:
        committedPoints > 0
          ? Math.round((completedPoints / committedPoints) * 100)
          : 0,
    });
  }

  return points;
}

/**
 * 4. Sprint Report Data (Completed vs Incomplete issues & completion KPIs)
 */
export function computeSprintReportData(
  issues: AnalyticsIssue[],
  sprints: AnalyticsSprint[],
  projectId?: string | null,
  sprintId?: string | null
): SprintReportData {
  const targetSprint = pickTargetSprint(sprints, projectId, sprintId);

  let scopedIssues = projectId
    ? issues.filter((i) => i.projectId === projectId)
    : issues;

  if (targetSprint) {
    const sprintIssues = scopedIssues.filter(
      (i) => i.sprintId === targetSprint.id
    );
    if (sprintIssues.length > 0) {
      scopedIssues = sprintIssues;
    }
  }

  const completedIssues = scopedIssues.filter((i) => isDoneStatus(i.status));
  const incompleteIssues = scopedIssues.filter((i) => !isDoneStatus(i.status));

  const committedPoints = scopedIssues.reduce(
    (sum, i) => sum + effectivePoints(i),
    0
  );
  const completedPoints = completedIssues.reduce(
    (sum, i) => sum + effectivePoints(i),
    0
  );
  const incompletePoints = Math.max(0, committedPoints - completedPoints);
  const completionPercentage =
    committedPoints > 0
      ? Math.round((completedPoints / committedPoints) * 100)
      : 0;

  return {
    sprint: targetSprint,
    totalIssues: scopedIssues.length,
    completedIssuesCount: completedIssues.length,
    incompleteIssuesCount: incompleteIssues.length,
    committedPoints,
    completedPoints,
    incompletePoints,
    completionPercentage,
    completedIssues,
    incompleteIssues,
  };
}

/**
 * 5. Cumulative Flow Diagram (CFD) Data over lookback days
 */
export function computeCumulativeFlowData(
  issues: AnalyticsIssue[],
  projectId?: string | null,
  daysRange = 14
): CumulativeFlowPoint[] {
  const scopedIssues = projectId
    ? issues.filter((i) => i.projectId === projectId)
    : issues;

  const now = new Date();
  const start = new Date(now.getTime() - (daysRange - 1) * 86400000);
  const buckets = generateDateBuckets(start, now);

  return buckets.map((bucketDate) => {
    let todo = 0;
    let inProgress = 0;
    let inReview = 0;
    let done = 0;

    for (const issue of scopedIssues) {
      const createdDate = new Date(issue.createdAt);
      if (createdDate > bucketDate) continue;

      const resolvedDate = getEffectiveResolvedDate(issue);
      if (resolvedDate && resolvedDate <= bucketDate) {
        done += 1;
      } else if (isInReviewStatus(issue.status)) {
        inReview += 1;
      } else if (isInProgressStatus(issue.status)) {
        inProgress += 1;
      } else {
        todo += 1;
      }
    }

    return {
      date: bucketDate.toISOString().slice(0, 10),
      label: formatShortDate(bucketDate),
      todo,
      inProgress,
      inReview,
      done,
    };
  });
}

/**
 * 6. Created vs. Resolved Issues Data over lookback days
 */
export function computeCreatedVsResolvedData(
  issues: AnalyticsIssue[],
  projectId?: string | null,
  daysRange = 14
): CreatedVsResolvedPoint[] {
  const scopedIssues = projectId
    ? issues.filter((i) => i.projectId === projectId)
    : issues;

  const now = new Date();
  const start = new Date(now.getTime() - (daysRange - 1) * 86400000);
  const buckets = generateDateBuckets(start, now);

  let cumulativeCreated = 0;
  let cumulativeResolved = 0;

  // Count issues created/resolved prior to the lookback window for baseline cumulative totals
  const startDayZero = new Date(start);
  startDayZero.setHours(0, 0, 0, 0);

  for (const issue of scopedIssues) {
    const cDate = new Date(issue.createdAt);
    if (cDate < startDayZero) {
      cumulativeCreated += 1;
    }
    const rDate = getEffectiveResolvedDate(issue);
    if (rDate && rDate < startDayZero) {
      cumulativeResolved += 1;
    }
  }

  return buckets.map((bucketDate) => {
    const dayKey = bucketDate.toISOString().slice(0, 10);
    let createdToday = 0;
    let resolvedToday = 0;

    for (const issue of scopedIssues) {
      if (issue.createdAt.slice(0, 10) === dayKey) {
        createdToday += 1;
      }
      const rDate = getEffectiveResolvedDate(issue);
      if (rDate && rDate.toISOString().slice(0, 10) === dayKey) {
        resolvedToday += 1;
      }
    }

    cumulativeCreated += createdToday;
    cumulativeResolved += resolvedToday;

    return {
      date: dayKey,
      label: formatShortDate(bucketDate),
      created: createdToday,
      resolved: resolvedToday,
      cumulativeCreated,
      cumulativeResolved,
    };
  });
}

/**
 * 7. Workload per User Data (Assigned Issues & Story Points per Member)
 */
export function computeWorkloadPerUserData(
  issues: AnalyticsIssue[],
  members: AnalyticsMember[],
  projectId?: string | null
): WorkloadUserPoint[] {
  const scopedIssues = projectId
    ? issues.filter((i) => i.projectId === projectId)
    : issues;

  const map = new Map<string, WorkloadUserPoint>();

  for (const member of members) {
    map.set(member.id, {
      userId: member.id,
      name: member.name,
      todo: 0,
      inProgress: 0,
      inReview: 0,
      done: 0,
      openIssues: 0,
      openPoints: 0,
      completedPoints: 0,
    });
  }

  map.set("unassigned", {
    userId: "unassigned",
    name: "Unassigned",
    todo: 0,
    inProgress: 0,
    inReview: 0,
    done: 0,
    openIssues: 0,
    openPoints: 0,
    completedPoints: 0,
  });

  for (const issue of scopedIssues) {
    const key = issue.assigneeId && map.has(issue.assigneeId)
      ? issue.assigneeId
      : "unassigned";
    const entry = map.get(key)!;
    const pts = effectivePoints(issue);

    if (isDoneStatus(issue.status)) {
      entry.done += 1;
      entry.completedPoints += pts;
    } else if (isInReviewStatus(issue.status)) {
      entry.inReview += 1;
      entry.openIssues += 1;
      entry.openPoints += pts;
    } else if (isInProgressStatus(issue.status)) {
      entry.inProgress += 1;
      entry.openIssues += 1;
      entry.openPoints += pts;
    } else {
      entry.todo += 1;
      entry.openIssues += 1;
      entry.openPoints += pts;
    }
  }

  return Array.from(map.values()).filter(
    (u) => u.userId !== "unassigned" || u.openIssues > 0 || u.done > 0
  );
}

