"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Role } from "@prisma/client";
import { toast } from "sonner";
import {
  Building2,
  Zap,
  Webhook,
  Share2,
  Key,
} from "lucide-react";
import { updateOrganizationAction } from "@/actions/org.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { AutomationRulesTab } from "@/components/automation/automation-rules-tab";
import { WebhooksTab } from "@/components/automation/webhooks-tab";
import { IntegrationsTab } from "@/components/automation/integrations-tab";
import { ApiTokensTab } from "@/components/automation/api-tokens-tab";

interface WorkspaceSettingsClientProps {
  organization: {
    id: string;
    name: string;
    slug: string;
    description: string;
  };
  userRole: Role;
  canUpdate: boolean;
  projects: Array<{ id: string; name: string; key: string }>;
  members: Array<{ id: string; name: string | null; email: string }>;
}

export function WorkspaceSettingsClient({
  organization,
  userRole,
  canUpdate,
  projects,
  members,
}: WorkspaceSettingsClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = React.useState<
    "general" | "automation" | "webhooks" | "integrations" | "api-tokens"
  >("general");

  const [name, setName] = React.useState(organization.name);
  const [description, setDescription] = React.useState(
    organization.description
  );
  const [saving, setSaving] = React.useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await updateOrganizationAction({
      organizationId: organization.id,
      name,
      description,
    });
    setSaving(false);

    if (!res.success) {
      toast.error(res.error || "Could not update workspace.");
      return;
    }

    toast.success(res.message);
    router.refresh();
  };

  const tabs = [
    { id: "general", label: "General", icon: Building2 },
    { id: "automation", label: "Automation Rules", icon: Zap },
    { id: "webhooks", label: "Webhooks", icon: Webhook },
    { id: "integrations", label: "Integrations", icon: Share2 },
    { id: "api-tokens", label: "API & Tokens", icon: Key },
  ] as const;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Workspace Settings
        </h1>
        <p className="text-sm text-muted-foreground">
          Configure metadata, automation workflows, webhooks, third-party integrations, and API tokens.
        </p>
      </div>

      {/* Tabs navigation */}
      <div className="flex border-b">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
                isActive
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: General */}
      {activeTab === "general" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">General Details</CardTitle>
            <CardDescription>
              {canUpdate
                ? "Update your workspace display name and description."
                : "Only Workspace Owners and Admins can modify these settings."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="ws-name">Workspace Name</Label>
                <Input
                  id="ws-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={!canUpdate}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="ws-slug">Workspace Slug (Read-only)</Label>
                <Input id="ws-slug" value={organization.slug} disabled />
              </div>

              <div className="space-y-2">
                <Label htmlFor="ws-desc">Description</Label>
                <Input
                  id="ws-desc"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  disabled={!canUpdate}
                  placeholder="Product, design, and engineering workspace"
                />
              </div>

              {canUpdate && (
                <div className="flex justify-end">
                  <Button type="submit" disabled={saving}>
                    {saving ? "Saving..." : "Save Workspace Settings"}
                  </Button>
                </div>
              )}
            </form>
          </CardContent>
        </Card>
      )}

      {/* Tab 2: Automation */}
      {activeTab === "automation" && (
        <AutomationRulesTab
          organizationId={organization.id}
          orgSlug={organization.slug}
          projects={projects}
          members={members}
          canManage={canUpdate}
        />
      )}

      {/* Tab 3: Webhooks */}
      {activeTab === "webhooks" && (
        <WebhooksTab
          organizationId={organization.id}
          orgSlug={organization.slug}
          projects={projects}
          canManage={canUpdate}
        />
      )}

      {/* Tab 4: Integrations */}
      {activeTab === "integrations" && (
        <IntegrationsTab
          organizationId={organization.id}
          orgSlug={organization.slug}
          canManage={canUpdate}
        />
      )}

      {/* Tab 5: API Tokens */}
      {activeTab === "api-tokens" && (
        <ApiTokensTab
          organizationId={organization.id}
          orgSlug={organization.slug}
          canManage={canUpdate}
        />
      )}
    </div>
  );
}
