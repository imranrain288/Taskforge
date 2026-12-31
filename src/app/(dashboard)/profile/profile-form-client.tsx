"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Globe, User, Building2, Plus, Bell } from "lucide-react";
import { Role } from "@prisma/client";
import { toast } from "sonner";
import { COMMON_TIMEZONES, slugify } from "@/lib/utils";
import { updateUserProfileAction } from "@/actions/user.actions";
import { createOrganizationAction } from "@/actions/org.actions";
import { NotificationSettingsModal } from "@/components/notifications/notification-settings-modal";
import { TwoFactorSetupModal } from "@/components/auth/two-factor-setup-modal";
import { ShieldCheck, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ThemeToggle } from "@/components/layout/theme-toggle";

interface ProfileFormClientProps {
  user: {
    id: string;
    name: string;
    email: string;
    image: string;
    timezone: string;
    twoFactorEnabled: boolean;
  };
  primaryOrgSlug?: string;
  workspaces: {
    id: string;
    name: string;
    slug: string;
    role: Role;
  }[];
}

export function ProfileFormClient({
  user,
  primaryOrgSlug,
  workspaces,
}: ProfileFormClientProps) {
  const router = useRouter();
  const [name, setName] = React.useState(user.name);
  const [image, setImage] = React.useState(user.image);
  const [timezone, setTimezone] = React.useState(user.timezone);
  const [saving, setSaving] = React.useState(false);
  const [notificationsModalOpen, setNotificationsModalOpen] = React.useState(false);
  const [twoFactorModalOpen, setTwoFactorModalOpen] = React.useState(false);
  const [is2FAEnabled, setIs2FAEnabled] = React.useState(user.twoFactorEnabled);

  const [newOrgName, setNewOrgName] = React.useState("");
  const [newOrgSlug, setNewOrgSlug] = React.useState("");
  const [creatingOrg, setCreatingOrg] = React.useState(false);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await updateUserProfileAction({ name, image, timezone });
    setSaving(false);

    if (!res.success) {
      toast.error(res.error || "Could not update profile.");
      return;
    }

    toast.success("Profile updated!");
    router.refresh();
  };

  const handleCreateFirstOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingOrg(true);
    const res = await createOrganizationAction({
      name: newOrgName,
      slug: newOrgSlug,
    });
    setCreatingOrg(false);

    if (!res.success || !res.data) {
      toast.error(res.error || "Failed to create workspace");
      return;
    }

    toast.success("Workspace created!");
    router.push(`/${res.data.slug}`);
  };

  const initials = (name || user.email)
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  return (
    <div className="min-h-screen bg-muted/20">
      <header className="flex h-14 items-center justify-between border-b bg-background px-6">
        <div className="flex items-center gap-3">
          {primaryOrgSlug && (
            <Button variant="ghost" size="sm" asChild>
              <Link href={`/${primaryOrgSlug}`}>
                <ArrowLeft className="mr-2 h-4 w-4" />
                Back to Workspace
              </Link>
            </Button>
          )}
          <span className="text-sm font-semibold">User Profile & Settings</span>
        </div>
        <ThemeToggle />
      </header>

      <main className="mx-auto max-w-4xl space-y-6 p-6">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-4">
              <Avatar className="h-16 w-16 border">
                {image && <AvatarImage src={image} alt={name} />}
                <AvatarFallback className="text-lg">{initials}</AvatarFallback>
              </Avatar>
              <div>
                <CardTitle className="text-xl">Personal Profile</CardTitle>
                <CardDescription>
                  Update your display name, avatar URL, and local timezone
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="profile-name">Display Name</Label>
                  <div className="relative">
                    <User className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="profile-name"
                      className="pl-9"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="profile-email">Email Address (Read-only)</Label>
                  <Input id="profile-email" value={user.email} disabled />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="profile-avatar">Avatar Image URL</Label>
                  <Input
                    id="profile-avatar"
                    type="url"
                    placeholder="https://images.unsplash.com/..."
                    value={image}
                    onChange={(e) => setImage(e.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="profile-timezone">Timezone</Label>
                  <div className="relative">
                    <Globe className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                    <select
                      id="profile-timezone"
                      value={timezone}
                      onChange={(e) => setTimezone(e.target.value)}
                      className="flex h-9 w-full rounded-md border border-input bg-background pl-9 pr-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {COMMON_TIMEZONES.map((tz) => (
                        <option key={tz} value={tz}>
                          {tz}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <Button type="submit" disabled={saving}>
                  {saving ? "Saving changes..." : "Save Profile"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-lg">Notification Preferences</CardTitle>
                <CardDescription>
                  Configure email, in-app badges, and browser desktop notifications
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setNotificationsModalOpen(true)}
              >
                <Bell className="mr-1.5 h-4 w-4" />
                Configure Preferences
              </Button>
            </div>
          </CardHeader>
        </Card>

        {/* Two-Factor Authentication (2FA) */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <CardTitle className="text-lg">Two-Factor Authentication</CardTitle>
                  <Badge variant={is2FAEnabled ? "default" : "secondary"}>
                    {is2FAEnabled ? "Enabled" : "Disabled"}
                  </Badge>
                </div>
                <CardDescription>
                  Protect your account with Time-based One-Time Password (TOTP) verification
                </CardDescription>
              </div>
              <Button
                type="button"
                variant={is2FAEnabled ? "outline" : "default"}
                size="sm"
                onClick={() => setTwoFactorModalOpen(true)}
              >
                {is2FAEnabled ? (
                  <>
                    <ShieldCheck className="mr-1.5 h-4 w-4 text-emerald-500" />
                    Manage 2FA
                  </>
                ) : (
                  <>
                    <ShieldAlert className="mr-1.5 h-4 w-4" />
                    Enable 2FA
                  </>
                )}
              </Button>
            </div>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Your Workspaces</CardTitle>
            <CardDescription>
              Organizations you belong to and your server-enforced RBAC role
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {workspaces.length === 0 ? (
              <form
                onSubmit={handleCreateFirstOrg}
                className="space-y-4 rounded-lg border p-4"
              >
                <p className="text-sm font-medium">
                  Create your first workspace to start managing projects:
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="first-org-name">Workspace Name</Label>
                    <Input
                      id="first-org-name"
                      placeholder="Acme Corp"
                      value={newOrgName}
                      onChange={(e) => {
                        setNewOrgName(e.target.value);
                        setNewOrgSlug(slugify(e.target.value));
                      }}
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="first-org-slug">Slug</Label>
                    <Input
                      id="first-org-slug"
                      placeholder="acme-corp"
                      value={newOrgSlug}
                      onChange={(e) => setNewOrgSlug(slugify(e.target.value))}
                      required
                    />
                  </div>
                </div>
                <Button type="submit" size="sm" disabled={creatingOrg}>
                  <Plus className="mr-1.5 h-4 w-4" />
                  {creatingOrg ? "Creating..." : "Create Workspace"}
                </Button>
              </form>
            ) : (
              <div className="divide-y rounded-lg border">
                {workspaces.map((ws) => (
                  <div
                    key={ws.id}
                    className="flex items-center justify-between p-3.5"
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Building2 className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-sm font-medium">{ws.name}</p>
                        <p className="text-xs text-muted-foreground">
                          /{ws.slug}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <Badge variant="secondary">{ws.role}</Badge>
                      <Button size="sm" variant="outline" asChild>
                        <Link href={`/${ws.slug}`}>Open</Link>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </main>

      <NotificationSettingsModal
        isOpen={notificationsModalOpen}
        onClose={() => setNotificationsModalOpen(false)}
      />

      <TwoFactorSetupModal
        isOpen={twoFactorModalOpen}
        onClose={() => setTwoFactorModalOpen(false)}
        onSuccess={() => {
          setIs2FAEnabled(true);
          router.refresh();
        }}
      />
    </div>
  );
}

