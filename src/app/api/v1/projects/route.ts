import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authenticateApiToken } from "@/lib/api-tokens";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await authenticateApiToken(req.headers.get("authorization"));
  if (!auth.success || !auth.organization) {
    return NextResponse.json({ error: auth.error }, { status: 401 });
  }

  if (auth.scopes && !auth.scopes.includes("read:projects") && !auth.scopes.includes("admin")) {
    return NextResponse.json(
      { error: "Insufficient scope: requires 'read:projects'" },
      { status: 403 }
    );
  }

  const projects = await db.project.findMany({
    where: { organizationId: auth.organization.id },
    select: {
      id: true,
      name: true,
      key: true,
      description: true,
      status: true,
      issueCounter: true,
      createdAt: true,
      updatedAt: true,
      lead: {
        select: { id: true, name: true, email: true },
      },
      _count: {
        select: { issues: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({
    data: projects,
    total: projects.length,
  });
}

