import { redirect } from "next/navigation";
import Link from "next/link";
import { Hammer, Building2, ArrowRight } from "lucide-react";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { acceptInvitationAction } from "@/actions/org.actions";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default async function AcceptInvitePage({
  params,
}: {
  params: { token: string };
}) {
  const session = await auth();

  if (!session?.user?.id) {
    redirect(`/login?callbackUrl=/invite/${params.token}`);
  }

  // Look up invitation or workspace inviteCode to show details
  const emailInvite = await db.invitation.findUnique({
    where: { token: params.token },
    include: { organization: true, invitedBy: true },
  });

  const codeOrg = !emailInvite
    ? await db.organization.findUnique({
        where: { inviteCode: params.token },
      })
    : null;

  const targetOrg = emailInvite?.organization || codeOrg;

  async function handleJoin() {
    "use server";
    const res = await acceptInvitationAction(params.token);
    if (res.success && res.data) {
      redirect(`/${res.data.orgSlug}`);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
      <Card className="w-full max-w-md shadow-md">
        <CardHeader className="text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Building2 className="h-6 w-6" />
          </div>
          <CardTitle className="text-xl font-bold">
            {targetOrg ? `Join ${targetOrg.name}` : "Workspace Invitation"}
          </CardTitle>
          <CardDescription>
            {emailInvite
              ? `You were invited by ${
                  emailInvite.invitedBy.name || emailInvite.invitedBy.email
                } as ${emailInvite.role}`
              : targetOrg
              ? `You have been invited to collaborate in ${targetOrg.name}`
              : "This invitation link is invalid or has expired."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {targetOrg ? (
            <form action={handleJoin}>
              <Button type="submit" className="w-full">
                <span>Accept & Join Workspace</span>
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </form>
          ) : (
            <Button asChild variant="outline" className="w-full">
              <Link href="/">Return to Dashboard</Link>
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

