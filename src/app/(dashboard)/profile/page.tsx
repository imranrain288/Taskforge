import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { ProfileFormClient } from "./profile-form-client";

export default async function ProfilePage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login");
  }

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    include: {
      memberships: {
        include: { organization: true },
        orderBy: { joinedAt: "asc" },
      },
    },
  });

  if (!user) {
    redirect("/login");
  }

  const primaryOrgSlug = user.memberships[0]?.organization.slug;

  return (
    <ProfileFormClient
      user={{
        id: user.id,
        name: user.name || "",
        email: user.email,
        image: user.image || "",
        timezone: user.timezone,
        twoFactorEnabled: user.twoFactorEnabled,
      }}
      primaryOrgSlug={primaryOrgSlug}
      workspaces={user.memberships.map((m) => ({
        id: m.organization.id,
        name: m.organization.name,
        slug: m.organization.slug,
        role: m.role,
      }))}
    />
  );
}

