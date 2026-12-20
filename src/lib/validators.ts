import { z } from "zod";
import {
  Role,
  ProjectStatus,
  IssueType,
  IssuePriority,
  IssueLinkType,
  CustomFieldType,
  StatusCategory,
  IssueResolution,
  FilterSubscriptionFrequency,
  DashboardGadgetType,
  DashboardGadgetSize,
} from "@prisma/client";

/**
 * Validates a 24-character hexadecimal MongoDB ObjectId string.
 */
export const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[0-9a-fA-F]{24}$/, "Invalid MongoDB ObjectId");

export const optionalObjectIdSchema = objectIdSchema
  .optional()
  .nullable()
  .or(z.literal(""));

// -----------------------------------------------------------------------------
// AUTH VALIDATORS
// -----------------------------------------------------------------------------

export const signUpSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(80, "Name cannot exceed 80 characters"),
  email: z.string().trim().email("Please enter a valid email address").toLowerCase(),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(100, "Password cannot exceed 100 characters"),
});

export const signInSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address").toLowerCase(),
  password: z.string().min(1, "Password is required"),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address").toLowerCase(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(10, "Invalid reset token"),
  password: z
    .string()
    .min(8, "New password must be at least 8 characters")
    .max(100, "Password cannot exceed 100 characters"),
});

// -----------------------------------------------------------------------------
// USER PROFILE VALIDATORS
// -----------------------------------------------------------------------------

export const updateProfileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(80, "Name cannot exceed 80 characters"),
  image: z
    .string()
    .trim()
    .url("Avatar must be a valid URL")
    .optional()
    .or(z.literal("")),
  timezone: z.string().min(1, "Timezone is required"),
});

// -----------------------------------------------------------------------------
// ORGANIZATION / WORKSPACE VALIDATORS
// -----------------------------------------------------------------------------

export const createOrganizationSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Organization name must be at least 2 characters")
    .max(60, "Organization name cannot exceed 60 characters"),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2, "Slug must be at least 2 characters")
    .max(40, "Slug cannot exceed 40 characters")
    .regex(
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      "Slug can only contain lowercase letters, numbers, and hyphens"
    ),
  description: z.string().trim().max(300).optional().or(z.literal("")),
});

export const updateOrganizationSchema = z.object({
  organizationId: objectIdSchema,
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(300).optional().or(z.literal("")),
});

export const inviteMemberSchema = z.object({
  organizationId: objectIdSchema,
  email: z.string().trim().email("Please enter a valid email address").toLowerCase(),
  role: z.nativeEnum(Role).refine((r) => r !== Role.OWNER, {
    message: "Cannot invite directly as Owner. Assign Admin or Member first.",
  }),
});

export const updateMemberRoleSchema = z.object({
  organizationId: objectIdSchema,
  memberId: objectIdSchema,
  role: z.nativeEnum(Role),
});

export const removeMemberSchema = z.object({
  organizationId: objectIdSchema,
  memberId: objectIdSchema,
});

// -----------------------------------------------------------------------------
// PROJECT VALIDATORS
// -----------------------------------------------------------------------------

export const createProjectSchema = z.object({
  organizationId: objectIdSchema,
  name: z
    .string()
    .trim()
    .min(2, "Project name must be at least 2 characters")
    .max(80, "Project name cannot exceed 80 characters"),
  key: z
    .string()
    .trim()
    .toUpperCase()
    .min(2, "Project key must be 2–10 uppercase characters")
    .max(10, "Project key must be 2–10 uppercase characters")
    .regex(
      /^[A-Z][A-Z0-9]{1,9}$/,
      "Project key must start with a letter and contain only uppercase letters and numbers (e.g. PROJ)"
    ),
  description: z.string().trim().max(500).optional().or(z.literal("")),
  leadId: optionalObjectIdSchema,
});

export const updateProjectSchema = z.object({
  projectId: objectIdSchema,
  name: z.string().trim().min(2).max(80),
  key: z
    .string()
    .trim()
    .toUpperCase()
    .min(2)
    .max(10)
    .regex(/^[A-Z][A-Z0-9]{1,9}$/, "Invalid project key format"),
  description: z.string().trim().max(500).optional().or(z.literal("")),
  leadId: optionalObjectIdSchema,
  status: z.nativeEnum(ProjectStatus).optional(),
});

// -----------------------------------------------------------------------------
// PHASE 2 & 3: ISSUE TRACKING VALIDATORS
// -----------------------------------------------------------------------------

export const createIssueSchema = z.object({
  projectId: objectIdSchema,
  summary: z
    .string()
    .trim()
    .min(2, "Issue summary must be at least 2 characters")
    .max(200, "Summary cannot exceed 200 characters"),
  description: z.string().max(20000).optional().or(z.literal("")),
  type: z.nativeEnum(IssueType).default(IssueType.TASK),
  status: z.string().trim().min(1).max(40).default("TODO"),
  priority: z.nativeEnum(IssuePriority).default(IssuePriority.MEDIUM),
  resolution: z.nativeEnum(IssueResolution).optional().nullable(),
  assigneeId: optionalObjectIdSchema,
  epicId: optionalObjectIdSchema,
  parentId: optionalObjectIdSchema,
  sprintId: optionalObjectIdSchema,
  labels: z.array(z.string().trim().min(1).max(40)).default([]),
  components: z.array(z.string().trim().min(1).max(60)).default([]),
  fixVersion: z.string().trim().max(50).optional().or(z.literal("")),
  startDate: z.string().optional().nullable().or(z.literal("")),
  dueDate: z.string().optional().nullable().or(z.literal("")),
  storyPoints: z
    .union([z.number().int().min(0).max(100), z.nan(), z.null()])
    .optional()
    .transform((v) => (typeof v === "number" && !Number.isNaN(v) ? v : null)),
  originalEstimateMinutes: z
    .union([z.number().int().min(0).max(100000), z.nan(), z.null()])
    .optional()
    .transform((v) => (typeof v === "number" && !Number.isNaN(v) ? v : null)),
  remainingEstimateMinutes: z
    .union([z.number().int().min(0).max(100000), z.nan(), z.null()])
    .optional()
    .transform((v) => (typeof v === "number" && !Number.isNaN(v) ? v : null)),
  customFieldValues: z.record(z.string(), z.any()).optional().default({}),
});

export const updateIssueSchema = z.object({
  issueId: objectIdSchema,
  summary: z
    .string()
    .trim()
    .min(2, "Issue summary must be at least 2 characters")
    .max(200)
    .optional(),
  description: z.string().max(20000).optional().nullable(),
  type: z.nativeEnum(IssueType).optional(),
  status: z.string().trim().min(1).max(40).optional(),
  priority: z.nativeEnum(IssuePriority).optional(),
  resolution: z.nativeEnum(IssueResolution).optional().nullable(),
  assigneeId: optionalObjectIdSchema,
  epicId: optionalObjectIdSchema,
  parentId: optionalObjectIdSchema,
  sprintId: optionalObjectIdSchema,
  labels: z.array(z.string().trim().min(1).max(40)).optional(),
  components: z.array(z.string().trim().min(1).max(60)).optional(),
  fixVersion: z.string().trim().max(50).optional().nullable(),
  startDate: z.string().optional().nullable(),
  dueDate: z.string().optional().nullable(),
  storyPoints: z
    .union([z.number().int().min(0).max(100), z.nan(), z.null()])
    .optional()
    .transform((v) => (typeof v === "number" && !Number.isNaN(v) ? v : null)),
  originalEstimateMinutes: z
    .union([z.number().int().min(0).max(100000), z.nan(), z.null()])
    .optional()
    .transform((v) => (typeof v === "number" && !Number.isNaN(v) ? v : null)),
  remainingEstimateMinutes: z
    .union([z.number().int().min(0).max(100000), z.nan(), z.null()])
    .optional()
    .transform((v) => (typeof v === "number" && !Number.isNaN(v) ? v : null)),
  customFieldValues: z.record(z.string(), z.any()).optional(),
});

export const createIssueLinkSchema = z.object({
  sourceIssueId: objectIdSchema,
  targetIssueId: objectIdSchema,
  linkType: z.nativeEnum(IssueLinkType),
});

export const createCommentSchema = z.object({
  issueId: objectIdSchema,
  body: z
    .string()
    .trim()
    .min(1, "Comment cannot be empty")
    .max(5000, "Comment cannot exceed 5000 characters"),
});

export const updateCommentSchema = z.object({
  commentId: objectIdSchema,
  body: z
    .string()
    .trim()
    .min(1, "Comment cannot be empty")
    .max(5000, "Comment cannot exceed 5000 characters"),
});

export const logWorkSchema = z.object({
  issueId: objectIdSchema,
  timeSpentMinutes: z
    .number()
    .int()
    .min(1, "Logged time must be at least 1 minute")
    .max(10000),
  remainingEstimateMinutes: z
    .number()
    .int()
    .min(0)
    .max(100000)
    .optional()
    .nullable(),
  startedAt: z.string().optional(),
  description: z.string().trim().max(1000).optional().or(z.literal("")),
});

export const addAttachmentSchema = z.object({
  issueId: objectIdSchema,
  fileName: z.string().trim().min(1, "File name is required").max(200),
  fileUrl: z.string().trim().min(1, "File URL or Data URI is required"),
  fileSize: z.number().int().min(0).default(0),
  mimeType: z.string().trim().default("application/octet-stream"),
});

export const createCustomFieldSchema = z.object({
  projectId: objectIdSchema,
  name: z
    .string()
    .trim()
    .min(2, "Field name must be at least 2 characters")
    .max(60),
  fieldType: z.nativeEnum(CustomFieldType),
  options: z.array(z.string().trim().min(1)).default([]),
  required: z.boolean().default(false),
});

// -----------------------------------------------------------------------------
// PHASE 3: WORKFLOW & TRANSITION VALIDATORS
// -----------------------------------------------------------------------------

export const createWorkflowStatusSchema = z.object({
  projectId: objectIdSchema,
  name: z
    .string()
    .trim()
    .min(2, "Status name must be at least 2 characters")
    .max(40, "Status name cannot exceed 40 characters"),
  key: z
    .string()
    .trim()
    .toUpperCase()
    .min(2, "Status key must be 2–30 characters")
    .max(30, "Status key cannot exceed 30 characters")
    .regex(
      /^[A-Z][A-Z0-9_]{1,29}$/,
      "Status key must contain only uppercase letters, numbers, and underscores"
    ),
  category: z.nativeEnum(StatusCategory).default(StatusCategory.TODO),
  color: z.string().trim().default("slate"),
  order: z.number().int().min(0).max(100).optional(),
  wipLimit: z
    .union([z.number().int().min(1).max(200), z.nan(), z.null()])
    .optional()
    .transform((v) => (typeof v === "number" && !Number.isNaN(v) ? v : null)),
});

export const updateWorkflowStatusSchema = z.object({
  statusId: objectIdSchema,
  name: z.string().trim().min(2).max(40),
  category: z.nativeEnum(StatusCategory),
  color: z.string().trim().min(2).max(20),
  order: z.number().int().min(0).max(100),
  wipLimit: z
    .union([z.number().int().min(1).max(200), z.nan(), z.null()])
    .optional()
    .transform((v) => (typeof v === "number" && !Number.isNaN(v) ? v : null)),
});

export const createWorkflowTransitionSchema = z.object({
  projectId: objectIdSchema,
  name: z
    .string()
    .trim()
    .min(2, "Transition name must be at least 2 characters")
    .max(60, "Transition name cannot exceed 60 characters"),
  fromStatusKey: z.string().trim().min(1, "Source status is required"),
  toStatusKey: z.string().trim().min(1, "Target status is required"),
  allowedRoles: z
    .array(z.nativeEnum(Role))
    .min(1, "At least one role must be allowed to execute this transition"),
  onlyAssignee: z.boolean().default(false),
  onlyReporter: z.boolean().default(false),
  requiredFields: z.array(z.string().trim()).default([]),
  requireSubtasksClosed: z.boolean().default(false),
  requireNoBlockerLinks: z.boolean().default(false),
  autoAssignTo: z
    .enum(["NONE", "CURRENT_USER", "PROJECT_LEAD", "UNASSIGN"])
    .default("NONE"),
  autoSetResolution: z.nativeEnum(IssueResolution).optional().nullable(),
  clearResolution: z.boolean().default(false),
  clearRemainingEstimate: z.boolean().default(false),
});

export const updateWorkflowTransitionSchema = createWorkflowTransitionSchema
  .omit({ projectId: true })
  .extend({
    transitionId: objectIdSchema,
  });

export const executeTransitionSchema = z.object({
  issueId: objectIdSchema,
  transitionId: objectIdSchema,
  // Optional fields provided by user in the transition dialog to satisfy requiredFields
  assigneeId: optionalObjectIdSchema,
  resolution: z.nativeEnum(IssueResolution).optional().nullable(),
  storyPoints: z
    .union([z.number().int().min(0).max(100), z.nan(), z.null()])
    .optional()
    .transform((v) => (typeof v === "number" && !Number.isNaN(v) ? v : null)),
  dueDate: z.string().optional().nullable().or(z.literal("")),
  fixVersion: z.string().trim().max(50).optional().nullable().or(z.literal("")),
  description: z.string().max(20000).optional().nullable(),
  comment: z.string().trim().max(5000).optional().or(z.literal("")),
});

// -----------------------------------------------------------------------------
// PHASE 4: BOARDS, SPRINTS, BACKLOG & ROADMAP VALIDATORS
// -----------------------------------------------------------------------------

export const createSprintSchema = z.object({
  projectId: objectIdSchema,
  name: z
    .string()
    .trim()
    .min(2, "Sprint name must be at least 2 characters")
    .max(80, "Sprint name cannot exceed 80 characters"),
  goal: z.string().trim().max(500).optional().or(z.literal("")),
  startDate: z.string().optional().nullable().or(z.literal("")),
  endDate: z.string().optional().nullable().or(z.literal("")),
});

export const updateSprintSchema = z.object({
  sprintId: objectIdSchema,
  name: z
    .string()
    .trim()
    .min(2, "Sprint name must be at least 2 characters")
    .max(80, "Sprint name cannot exceed 80 characters"),
  goal: z.string().trim().max(500).optional().or(z.literal("")),
  startDate: z.string().optional().nullable().or(z.literal("")),
  endDate: z.string().optional().nullable().or(z.literal("")),
});

export const startSprintSchema = z.object({
  sprintId: objectIdSchema,
  name: z
    .string()
    .trim()
    .min(2, "Sprint name must be at least 2 characters")
    .max(80, "Sprint name cannot exceed 80 characters"),
  goal: z.string().trim().max(500).optional().or(z.literal("")),
  startDate: z.string().min(1, "Start date is required to start a sprint"),
  endDate: z.string().min(1, "End date is required to start a sprint"),
});

export const completeSprintSchema = z.object({
  sprintId: objectIdSchema,
  moveUnfinishedTo: z
    .string()
    .trim()
    .min(1, "Select where to move unfinished issues"),
});

export const updateColumnWipLimitSchema = z.object({
  statusId: objectIdSchema,
  wipLimit: z
    .union([z.number().int().min(1).max(200), z.nan(), z.null()])
    .optional()
    .transform((v) => (typeof v === "number" && !Number.isNaN(v) ? v : null)),
});

export const moveKanbanCardSchema = z.object({
  issueId: objectIdSchema,
  targetStatusKey: z.string().trim().min(1).max(40),
  orderedIssueIds: z.array(objectIdSchema).default([]),
});

export const reorderBacklogIssuesSchema = z.object({
  projectId: objectIdSchema,
  sprintId: optionalObjectIdSchema,
  orderedIssueIds: z.array(objectIdSchema),
});

export const assignIssueSprintSchema = z.object({
  issueId: objectIdSchema,
  sprintId: optionalObjectIdSchema,
});

export const updateRoadmapDatesSchema = z.object({
  issueId: objectIdSchema,
  startDate: z.string().optional().nullable().or(z.literal("")),
  dueDate: z.string().optional().nullable().or(z.literal("")),
});

// ==========================================
// PHASE 5: SEARCH & SAVED FILTERS VALIDATORS
// ==========================================

export const globalSearchSchema = z.object({
  organizationId: objectIdSchema,
  query: z.string().trim().max(200, "Search query cannot exceed 200 characters"),
});

export const createSavedFilterSchema = z.object({
  organizationId: objectIdSchema,
  projectId: optionalObjectIdSchema,
  name: z
    .string()
    .trim()
    .min(2, "Filter name must be at least 2 characters")
    .max(80, "Filter name cannot exceed 80 characters"),
  description: z
    .string()
    .trim()
    .max(300, "Description cannot exceed 300 characters")
    .optional()
    .or(z.literal("")),
  jql: z
    .string()
    .trim()
    .min(1, "JQL query is required")
    .max(1000, "JQL query cannot exceed 1000 characters"),
  isShared: z.boolean().default(false),
  isStarred: z.boolean().default(false),
});

export const updateSavedFilterSchema = z.object({
  filterId: objectIdSchema,
  name: z
    .string()
    .trim()
    .min(2, "Filter name must be at least 2 characters")
    .max(80, "Filter name cannot exceed 80 characters"),
  description: z
    .string()
    .trim()
    .max(300, "Description cannot exceed 300 characters")
    .optional()
    .or(z.literal("")),
  jql: z
    .string()
    .trim()
    .min(1, "JQL query is required")
    .max(1000, "JQL query cannot exceed 1000 characters"),
  isShared: z.boolean().default(false),
  isStarred: z.boolean().default(false),
});

export const upsertFilterSubscriptionSchema = z.object({
  filterId: objectIdSchema,
  frequency: z.nativeEnum(FilterSubscriptionFrequency),
});

// ==========================================
// PHASE 6: DASHBOARDS & GADGETS VALIDATORS
// ==========================================

export const createDashboardSchema = z.object({
  organizationId: objectIdSchema,
  name: z
    .string()
    .trim()
    .min(2, "Dashboard name must be at least 2 characters")
    .max(80, "Dashboard name cannot exceed 80 characters"),
  description: z
    .string()
    .trim()
    .max(300, "Description cannot exceed 300 characters")
    .optional()
    .or(z.literal("")),
  isShared: z.boolean().default(true),
  isDefault: z.boolean().default(false),
});

export const updateDashboardSchema = z.object({
  dashboardId: objectIdSchema,
  name: z
    .string()
    .trim()
    .min(2, "Dashboard name must be at least 2 characters")
    .max(80, "Dashboard name cannot exceed 80 characters"),
  description: z
    .string()
    .trim()
    .max(300, "Description cannot exceed 300 characters")
    .optional()
    .or(z.literal("")),
  isShared: z.boolean().default(true),
});

export const addDashboardGadgetSchema = z.object({
  dashboardId: objectIdSchema,
  title: z
    .string()
    .trim()
    .min(2, "Gadget title must be at least 2 characters")
    .max(80, "Gadget title cannot exceed 80 characters"),
  gadgetType: z.nativeEnum(DashboardGadgetType),
  size: z.nativeEnum(DashboardGadgetSize).default(DashboardGadgetSize.HALF),
  projectId: optionalObjectIdSchema,
  sprintId: optionalObjectIdSchema,
  daysRange: z.coerce.number().int().min(7).max(90).default(14),
});

export const updateDashboardGadgetSchema = z.object({
  gadgetId: objectIdSchema,
  title: z
    .string()
    .trim()
    .min(2, "Gadget title must be at least 2 characters")
    .max(80, "Gadget title cannot exceed 80 characters"),
  size: z.nativeEnum(DashboardGadgetSize),
  projectId: optionalObjectIdSchema,
  sprintId: optionalObjectIdSchema,
  daysRange: z.coerce.number().int().min(7).max(90).default(14),
});

export const reorderDashboardGadgetsSchema = z.object({
  dashboardId: objectIdSchema,
  orderedGadgetIds: z.array(objectIdSchema).min(1),
});

// ==========================================
// PHASE 7: NOTIFICATIONS & REAL-TIME VALIDATORS
// ==========================================

export const markNotificationReadSchema = z.object({
  notificationId: objectIdSchema,
});

export const updateNotificationSettingsSchema = z.object({
  emailOnAssigned: z.boolean().default(true),
  emailOnMentioned: z.boolean().default(true),
  emailOnStatusChange: z.boolean().default(true),
  emailOnComment: z.boolean().default(true),
  inAppOnAssigned: z.boolean().default(true),
  inAppOnMentioned: z.boolean().default(true),
  inAppOnStatusChange: z.boolean().default(true),
  inAppOnComment: z.boolean().default(true),
  browserPushEnabled: z.boolean().default(false),
});

// ==========================================
// PHASE 8: AUTOMATION & INTEGRATIONS VALIDATORS
// ==========================================

export const automationRuleTriggerSchema = z.enum([
  "ISSUE_CREATED",
  "ISSUE_UPDATED",
  "ISSUE_TRANSITIONED",
  "COMMENT_ADDED",
]);

export const automationConditionSchema = z.object({
  field: z.string().trim().min(1, "Field is required"), // "type", "priority", "status", "labels", "assigneeId", "summary"
  operator: z.enum(["EQUALS", "NOT_EQUALS", "CONTAINS", "IS_EMPTY", "IS_NOT_EMPTY"]),
  value: z.any().optional(),
});

export const automationActionSchema = z.object({
  type: z.enum([
    "SET_PRIORITY",
    "SET_ASSIGNEE",
    "SET_STATUS",
    "ADD_LABEL",
    "ADD_COMMENT",
    "SEND_SLACK",
    "TRIGGER_WEBHOOK",
  ]),
  value: z.any(), // e.g. "HIGH", "user-id", "DONE", "bugfix", "Auto-assigned by bot", or Slack message
});

export const createAutomationRuleSchema = z.object({
  organizationId: objectIdSchema,
  projectId: optionalObjectIdSchema,
  name: z.string().trim().min(2, "Rule name must be at least 2 characters").max(100),
  description: z.string().trim().max(300).optional().nullable(),
  trigger: automationRuleTriggerSchema,
  conditions: z.array(automationConditionSchema).default([]),
  actions: z.array(automationActionSchema).min(1, "At least one action is required"),
  enabled: z.boolean().default(true),
});

export const updateAutomationRuleSchema = z.object({
  ruleId: objectIdSchema,
  name: z.string().trim().min(2, "Rule name must be at least 2 characters").max(100).optional(),
  description: z.string().trim().max(300).optional().nullable(),
  trigger: automationRuleTriggerSchema.optional(),
  conditions: z.array(automationConditionSchema).optional(),
  actions: z.array(automationActionSchema).min(1, "At least one action is required").optional(),
  enabled: z.boolean().optional(),
});

export const createWebhookSchema = z.object({
  organizationId: objectIdSchema,
  projectId: optionalObjectIdSchema,
  name: z.string().trim().min(2, "Webhook name must be at least 2 characters").max(80),
  url: z.string().trim().url("Please enter a valid webhook URL"),
  secret: z.string().trim().optional(),
  events: z.array(z.string().trim()).min(1, "Select at least one event to subscribe"),
  isActive: z.boolean().default(true),
});

export const updateWebhookSchema = z.object({
  webhookId: objectIdSchema,
  name: z.string().trim().min(2).max(80).optional(),
  url: z.string().trim().url("Please enter a valid webhook URL").optional(),
  secret: z.string().trim().optional(),
  events: z.array(z.string().trim()).min(1).optional(),
  isActive: z.boolean().optional(),
});

export const createIncomingWebhookSchema = z.object({
  organizationId: objectIdSchema,
  projectId: objectIdSchema,
  name: z.string().trim().min(2, "Webhook name must be at least 2 characters").max(80),
  defaultIssueType: z.nativeEnum(IssueType).default(IssueType.TASK),
  defaultPriority: z.nativeEnum(IssuePriority).default(IssuePriority.MEDIUM),
});

export const createApiTokenSchema = z.object({
  organizationId: objectIdSchema,
  name: z.string().trim().min(2, "Token name must be at least 2 characters").max(80),
  scopes: z.array(z.string().trim()).min(1, "Select at least one scope"),
  expiresInDays: z.coerce.number().int().min(0).max(365).default(90), // 0 = never
});

export const updateIntegrationConfigSchema = z.object({
  organizationId: objectIdSchema,
  projectId: optionalObjectIdSchema,
  provider: z.enum(["SLACK", "GITHUB"]),
  enabled: z.boolean(),
  config: z.record(z.any()),
});

// ==========================================
// PHASE 9: ADMIN, SECURITY, 2FA & DATA MIGRATION
// ==========================================

export const enableTwoFactorSchema = z.object({
  secret: z.string().trim().min(16, "Invalid 2FA secret"),
  token: z
    .string()
    .trim()
    .length(6, "Verification code must be 6 digits")
    .regex(/^\d+$/, "Verification code must only contain digits"),
});

export const disableTwoFactorSchema = z.object({
  password: z.string().min(1, "Password is required to disable 2FA"),
});

export const verifyTwoFactorTokenSchema = z.object({
  token: z
    .string()
    .trim()
    .min(6, "Code must be at least 6 characters")
    .max(10, "Code too long"),
});

export const updateProjectAdminStatusSchema = z.object({
  projectId: objectIdSchema,
  status: z.nativeEnum(ProjectStatus),
});

export const exportIssuesSchema = z.object({
  organizationId: objectIdSchema,
  projectId: optionalObjectIdSchema,
  format: z.enum(["csv", "json"]).default("csv"),
});

export const importIssuesCsvSchema = z.object({
  organizationId: objectIdSchema,
  projectId: objectIdSchema,
  csvData: z.string().min(10, "CSV data cannot be empty"),
});





