import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireOrgPermission, AuthorizationError } from "@/lib/permissions";
import { getAdminOverviewAction } from "@/actions/admin.actions";
import { AdminPanelClient } from "./admin-client";

export default async function AdminPanelPage({
  params,
}: {
  params: { orgSlug: string };
}) {
  const org = await db.organization.findUnique({
    where: { slug: params.orgSlug },
    select: { id: true, name: true, slug: true },
  });

  if (!org) notFound();

  try {
    const { membership } = await requireOrgPermission(org.id, "org:update");

    const res = await getAdminOverviewAction(org.slug);
    if (!res.success || !res.data) {
      return (
        <div className="p-8 text-center text-sm text-destructive">
          {res.error || "Failed to load admin overview."}
        </div>
      );
    }

    return (
      <AdminPanelClient
        organization={org}
        userRole={membership.role}
        initialData={res.data}
      />
    );
  } catch (error) {
    if (error instanceof AuthorizationError) {
      redirect(`/${org.slug}`);
    }
    throw error;
  }
}

