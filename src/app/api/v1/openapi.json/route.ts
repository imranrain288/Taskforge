import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const spec = {
    openapi: "3.0.3",
    info: {
      title: "TaskForge REST API",
      version: "1.0.0",
      description:
        "Comprehensive public REST API for programmatic issue tracking, agile project management, comments, and automations.",
      contact: {
        name: "TaskForge API Support",
        url: "https://taskforge.dev",
      },
    },
    servers: [
      {
        url: "/api/v1",
        description: "TaskForge v1 API Server",
      },
    ],
    components: {
      securitySchemes: {
        BearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "tf_live_...",
          description:
            "Provide your secret TaskForge API token generated in Workspace Settings.",
        },
      },
      schemas: {
        Project: {
          type: "object",
          properties: {
            id: { type: "string" },
            name: { type: "string" },
            key: { type: "string", example: "PROJ" },
            description: { type: "string", nullable: true },
            status: { type: "string", enum: ["ACTIVE", "ARCHIVED"] },
            issueCounter: { type: "integer" },
          },
        },
        Issue: {
          type: "object",
          properties: {
            id: { type: "string" },
            key: { type: "string", example: "PROJ-12" },
            number: { type: "integer" },
            summary: { type: "string" },
            description: { type: "string", nullable: true },
            type: {
              type: "string",
              enum: ["EPIC", "STORY", "TASK", "BUG", "SUBTASK"],
            },
            status: { type: "string", example: "IN_PROGRESS" },
            priority: {
              type: "string",
              enum: ["LOWEST", "LOW", "MEDIUM", "HIGH", "HIGHEST"],
            },
            resolution: {
              type: "string",
              nullable: true,
              enum: ["DONE", "WONT_DO", "DUPLICATE"],
            },
            storyPoints: { type: "integer", nullable: true },
            dueDate: { type: "string", format: "date-time", nullable: true },
            labels: { type: "array", items: { type: "string" } },
            components: { type: "array", items: { type: "string" } },
            assignee: {
              type: "object",
              nullable: true,
              properties: {
                id: { type: "string" },
                name: { type: "string" },
                email: { type: "string" },
              },
            },
            reporter: {
              type: "object",
              properties: {
                id: { type: "string" },
                name: { type: "string" },
                email: { type: "string" },
              },
            },
            createdAt: { type: "string", format: "date-time" },
            updatedAt: { type: "string", format: "date-time" },
          },
        },
        Comment: {
          type: "object",
          properties: {
            id: { type: "string" },
            body: { type: "string" },
            createdAt: { type: "string", format: "date-time" },
            author: {
              type: "object",
              properties: {
                id: { type: "string" },
                name: { type: "string" },
                email: { type: "string" },
              },
            },
          },
        },
        ErrorResponse: {
          type: "object",
          properties: {
            error: { type: "string" },
          },
        },
      },
    },
    security: [{ BearerAuth: [] }],
    paths: {
      "/projects": {
        get: {
          summary: "List all accessible projects",
          description: "Returns all projects in the authenticated workspace.",
          responses: {
            200: {
              description: "List of projects",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      data: {
                        type: "array",
                        items: { $ref: "#/components/schemas/Project" },
                      },
                      total: { type: "integer" },
                    },
                  },
                },
              },
            },
            401: { $ref: "#/components/responses/Unauthorized" },
          },
        },
      },
      "/projects/{key}/issues": {
        get: {
          summary: "List issues in a project",
          description:
            "Fetches issues with optional status, priority, and type filtering and pagination.",
          parameters: [
            {
              name: "key",
              in: "path",
              required: true,
              schema: { type: "string" },
              description: "Project key e.g. PROJ",
            },
            {
              name: "status",
              in: "query",
              schema: { type: "string" },
              description: "Filter by status e.g. TODO, IN_PROGRESS, DONE",
            },
            {
              name: "type",
              in: "query",
              schema: { type: "string" },
              description: "Filter by issue type (BUG, TASK, STORY...)",
            },
            {
              name: "priority",
              in: "query",
              schema: { type: "string" },
              description: "Filter by priority",
            },
            {
              name: "limit",
              in: "query",
              schema: { type: "integer", default: 50 },
            },
            {
              name: "offset",
              in: "query",
              schema: { type: "integer", default: 0 },
            },
          ],
          responses: {
            200: {
              description: "Issues list with pagination metadata",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      data: {
                        type: "array",
                        items: { $ref: "#/components/schemas/Issue" },
                      },
                      pagination: {
                        type: "object",
                        properties: {
                          total: { type: "integer" },
                          limit: { type: "integer" },
                          offset: { type: "integer" },
                          hasMore: { type: "boolean" },
                        },
                      },
                    },
                  },
                },
              },
            },
            404: { description: "Project not found" },
          },
        },
        post: {
          summary: "Create a new issue in a project",
          parameters: [
            {
              name: "key",
              in: "path",
              required: true,
              schema: { type: "string" },
            },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["summary"],
                  properties: {
                    summary: { type: "string", example: "Implement OAuth login" },
                    description: { type: "string", example: "Support GitHub & Google" },
                    type: {
                      type: "string",
                      enum: ["EPIC", "STORY", "TASK", "BUG", "SUBTASK"],
                      default: "TASK",
                    },
                    priority: {
                      type: "string",
                      enum: ["LOWEST", "LOW", "MEDIUM", "HIGH", "HIGHEST"],
                      default: "MEDIUM",
                    },
                    assigneeId: { type: "string" },
                    storyPoints: { type: "integer" },
                    dueDate: { type: "string", format: "date-time" },
                    labels: { type: "array", items: { type: "string" } },
                  },
                },
              },
            },
          },
          responses: {
            201: {
              description: "Issue created successfully",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      data: { $ref: "#/components/schemas/Issue" },
                    },
                  },
                },
              },
            },
          },
        },
      },
      "/issues/{key}": {
        get: {
          summary: "Get an issue by key",
          parameters: [
            {
              name: "key",
              in: "path",
              required: true,
              schema: { type: "string" },
              example: "PROJ-1",
            },
          ],
          responses: {
            200: {
              description: "Full issue details",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      data: { $ref: "#/components/schemas/Issue" },
                    },
                  },
                },
              },
            },
            404: { description: "Issue not found" },
          },
        },
        patch: {
          summary: "Update an issue",
          parameters: [
            {
              name: "key",
              in: "path",
              required: true,
              schema: { type: "string" },
            },
          ],
          requestBody: {
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    summary: { type: "string" },
                    description: { type: "string" },
                    status: { type: "string" },
                    priority: { type: "string" },
                    assigneeId: { type: "string" },
                    storyPoints: { type: "integer" },
                    labels: { type: "array", items: { type: "string" } },
                  },
                },
              },
            },
          },
          responses: {
            200: {
              description: "Updated issue",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      data: { $ref: "#/components/schemas/Issue" },
                    },
                  },
                },
              },
            },
          },
        },
      },
      "/issues/{key}/comments": {
        post: {
          summary: "Post a comment on an issue",
          parameters: [
            {
              name: "key",
              in: "path",
              required: true,
              schema: { type: "string" },
            },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["content"],
                  properties: {
                    content: {
                      type: "string",
                      example: "Fix deployed to staging environment.",
                    },
                  },
                },
              },
            },
          },
          responses: {
            201: {
              description: "Comment posted",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      data: { $ref: "#/components/schemas/Comment" },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  };

  return NextResponse.json(spec);
}

