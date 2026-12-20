import { redirect, notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { KeyboardShortcutsModal } from "@/components/layout/keyboard-shortcuts-modal";

export default async function WorkspaceLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: { orgSlug: string };
}) {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login");
  }

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    include: {
      memberships: {
        include: {
          organization: true,
        },
        orderBy: { joinedAt: "asc" },
      },
    },
  });

  if (!user) {
    redirect("/login");
  }

  const currentMembership = user.memberships.find(
    (m) => m.organization.slug === params.orgSlug
  );

  if (!currentMembership) {
    notFound();
  }

  const projects = await db.project.findMany({
    where: { organizationId: currentMembership.organizationId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      key: true,
      status: true,
    },
  });

  const workspaces = user.memberships.map((m) => ({
    id: m.organization.id,
    name: m.organization.name,
    slug: m.organization.slug,
    role: m.role,
  }));

  const currentWorkspace = {
    id: currentMembership.organization.id,
    name: currentMembership.organization.name,
    slug: currentMembership.organization.slug,
    role: currentMembership.role,
  };

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <div className="hidden md:flex">
        <Sidebar
          currentWorkspace={currentWorkspace}
          workspaces={workspaces}
          projects={projects}
        />
      </div>
      <div className="flex flex-1 flex-col overflow-hidden">
        <Topbar
          user={{
            id: user.id,
            name: user.name,
            email: user.email,
            image: user.image,
            timezone: user.timezone,
          }}
          currentWorkspace={currentWorkspace}
          workspaces={workspaces}
          projects={projects}
        />
        <main className="flex-1 overflow-y-auto p-6">{children}</main>
        <KeyboardShortcutsModal />
      </div>
    </div>
  );
}

