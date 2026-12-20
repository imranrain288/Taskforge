"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Role, ProjectStatus } from "@prisma/client";
import { toast } from "sonner";
import {
  ShieldAlert,
  Users,
  FolderKanban,
  FileSpreadsheet,
  Download,
  Upload,
  History,
  Archive,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Lock,
  FileJson,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  updateMemberRoleAction,
  removeMemberAction,
  updateProjectStatusAction,
  exportIssuesAction,
  importIssuesCsvAction,
} from "@/actions/admin.actions";

interface AdminPanelClientProps {
  organization: {
    id: string;
    name: string;
    slug: string;
  };
  userRole: Role;
  initialData: {
    totalMembers: number;
    totalProjects: number;
    totalIssues: number;
    twoFactorAdoptionCount: number;
    members: any[];
    projects: any[];
    recentAuditLogs: any[];
  };
}

export function AdminPanelClient({
  organization,
  userRole,
  initialData,
}: AdminPanelClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = React.useState<
    "overview" | "members" | "projects" | "migration" | "audit"
  >("overview");

  const [members, setMembers] = React.useState(initialData.members);
  const [projects, setProjects] = React.useState(initialData.projects);
  const isOwner = userRole === Role.OWNER;

  // Data Export state
  const [exportingFormat, setExportingFormat] = React.useState<"csv" | "json" | null>(null);

  // Data Import state
  const [importProjectId, setImportProjectId] = React.useState(projects[0]?.id || "");
  const [csvContent, setCsvContent] = React.useState("");
  const [csvFilename, setCsvFilename] = React.useState("");
  const [importing, setImporting] = React.useState(false);
  const [importResult, setImportResult] = React.useState<{
    importedCount: number;
    errors: string[];
  } | null>(null);

  const handleRoleChange = async (memberId: string, newRole: Role) => {
    const res = await updateMemberRoleAction({
      organizationId: organization.id,
      memberId,
      role: newRole,
    });

    if (!res.success) {
      toast.error(res.error || "Failed to update role.");
      return;
    }

    toast.success(res.message);
    setMembers((prev) =>
      prev.map((m) => (m.id === memberId ? { ...m, role: newRole } : m))
    );
  };

  const handleRemoveMember = async (memberId: string) => {
    if (!confirm("Are you sure you want to remove this member from the workspace?")) return;

    const res = await removeMemberAction({
      organizationId: organization.id,
      memberId,
    });

    if (!res.success) {
      toast.error(res.error || "Failed to remove member.");
      return;
    }

    toast.success(res.message);
    setMembers((prev) => prev.filter((m) => m.id !== memberId));
  };

  const handleToggleProjectStatus = async (projectId: string, currentStatus: ProjectStatus) => {
    const nextStatus = currentStatus === ProjectStatus.ACTIVE ? ProjectStatus.ARCHIVED : ProjectStatus.ACTIVE;
    const res = await updateProjectStatusAction({
      projectId,
      status: nextStatus,
    });

    if (!res.success) {
      toast.error(res.error || "Failed to update project status.");
      return;
    }

    toast.success(res.message);
    setProjects((prev) =>
      prev.map((p) => (p.id === projectId ? { ...p, status: nextStatus } : p))
    );
  };

  const handleExport = async (format: "csv" | "json") => {
    setExportingFormat(format);
    const res = await exportIssuesAction({
      organizationId: organization.id,
      format,
    });
    setExportingFormat(null);

    if (!res.success || !res.data) {
      toast.error(res.error || "Failed to export data.");
      return;
    }

    // Trigger browser download
    const blob = new Blob([res.data.content], { type: res.data.mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = res.data.filename;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Export downloaded: ${res.data.filename}`);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setCsvFilename(file.name);
    const reader = new FileReader();
    reader.onload = (event) => {
      setCsvContent((event.target?.result as string) || "");
    };
    reader.readAsText(file);
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importProjectId) {
      toast.error("Please select a target project.");
      return;
    }
    if (!csvContent.trim()) {
      toast.error("Please select a CSV file to import.");
      return;
    }

    setImporting(true);
    setImportResult(null);

    const res = await importIssuesCsvAction({
      organizationId: organization.id,
      projectId: importProjectId,
      csvData: csvContent,
    });

    setImporting(false);

    if (!res.success || !res.data) {
      toast.error(res.error || "Import failed.");
      return;
    }

    setImportResult({
      importedCount: res.data.importedCount,
      errors: res.data.errors,
    });
    toast.success(`Imported ${res.data.importedCount} issues!`);
    router.refresh();
  };

  const tabs = [
    { id: "overview", label: "Overview", icon: ShieldAlert },
    { id: "members", label: "Members & Roles", icon: Users },
    { id: "projects", label: "Projects", icon: FolderKanban },
    { id: "migration", label: "Import & Export", icon: FileSpreadsheet },
    { id: "audit", label: "Audit Logs", icon: History },
  ] as const;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex items-center justify-between border-b pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Admin & Security Panel</h1>
          <p className="text-sm text-muted-foreground">
            Manage workspace security, members, RBAC permissions, audit trails, and data migration.
          </p>
        </div>
        <Badge variant={isOwner ? "default" : "secondary"}>
          {isOwner ? "Workspace Owner" : "Admin"}
        </Badge>
      </div>

      {/* Tabs */}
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

      {/* TAB 1: OVERVIEW */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-4">
            <Card>
              <CardHeader className="p-4 pb-2">
                <CardDescription>Total Members</CardDescription>
                <CardTitle className="text-2xl">{members.length}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="p-4 pb-2">
                <CardDescription>Active Projects</CardDescription>
                <CardTitle className="text-2xl">{projects.length}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="p-4 pb-2">
                <CardDescription>Total Issues</CardDescription>
                <CardTitle className="text-2xl">{initialData.totalIssues}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="p-4 pb-2">
                <CardDescription>2FA Adoption</CardDescription>
                <CardTitle className="text-2xl">
                  {Math.round((initialData.twoFactorAdoptionCount / Math.max(1, members.length)) * 100)}%
                </CardTitle>
              </CardHeader>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Recent Audit Events</CardTitle>
              <CardDescription>
                Latest high-privilege operations and security changes
              </CardDescription>
            </CardHeader>
            <CardContent>
              {initialData.recentAuditLogs.length === 0 ? (
                <p className="text-sm text-muted-foreground">No recent audit logs.</p>
              ) : (
                <div className="divide-y rounded-lg border text-xs">
                  {initialData.recentAuditLogs.slice(0, 5).map((log) => (
                    <div key={log.id} className="flex items-center justify-between p-3">
                      <div>
                        <span className="font-semibold text-foreground">{log.action}</span>
                        <p className="text-muted-foreground">{log.details}</p>
                      </div>
                      <div className="text-right text-muted-foreground">
                        <p>{log.user.name || log.user.email}</p>
                        <p className="text-[10px]">{new Date(log.createdAt).toLocaleString()}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 2: MEMBERS & ROLES */}
      {activeTab === "members" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Workspace Members & Permissions</CardTitle>
            <CardDescription>
              Assign roles across Owner, Admin, Member, and Viewer tiers. Server checks enforce RBAC.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="divide-y rounded-lg border">
              {members.map((m) => (
                <div key={m.id} className="flex items-center justify-between p-3.5">
                  <div className="flex items-center gap-3">
                    <Avatar className="h-9 w-9">
                      <AvatarImage src={m.user.image || ""} />
                      <AvatarFallback>
                        {(m.user.name || m.user.email)[0].toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium">{m.user.name || m.user.email}</p>
                        {m.user.twoFactorEnabled ? (
                          <Badge variant="outline" className="text-[10px] text-emerald-600 border-emerald-500/30">
                            2FA Protected
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="text-[10px]">
                            No 2FA
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">{m.user.email}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    {isOwner ? (
                      <select
                        value={m.role}
                        onChange={(e) => handleRoleChange(m.id, e.target.value as Role)}
                        className="h-8 rounded border bg-background px-2 text-xs font-medium"
                      >
                        <option value="OWNER">Owner</option>
                        <option value="ADMIN">Admin</option>
                        <option value="MEMBER">Member</option>
                        <option value="VIEWER">Viewer</option>
                      </select>
                    ) : (
                      <Badge variant="secondary">{m.role}</Badge>
                    )}

                    {isOwner && m.role !== Role.OWNER && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-destructive hover:bg-destructive/10"
                        onClick={() => handleRemoveMember(m.id)}
                        title="Remove member"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* TAB 3: PROJECTS */}
      {activeTab === "projects" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Workspace Projects</CardTitle>
            <CardDescription>
              Archive inactive projects to hide them from standard board views while preserving data.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3">
              {projects.map((p) => (
                <div key={p.id} className="flex items-center justify-between rounded-lg border p-3.5">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm">{p.name}</span>
                      <Badge variant="outline" className="font-mono text-xs">{p.key}</Badge>
                      <Badge variant={p.status === ProjectStatus.ACTIVE ? "default" : "secondary"}>
                        {p.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Lead: {p.lead?.name || p.lead?.email || "Unassigned"} • {p._count.issues} issues tracked
                    </p>
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleToggleProjectStatus(p.id, p.status)}
                  >
                    <Archive className="mr-1.5 h-3.5 w-3.5" />
                    {p.status === ProjectStatus.ACTIVE ? "Archive" : "Unarchive"}
                  </Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* TAB 4: DATA IMPORT & EXPORT */}
      {activeTab === "migration" && (
        <div className="grid gap-6 md:grid-cols-2">
          {/* Export Card */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Export Workspace Data</CardTitle>
              <CardDescription>
                Download issues, fields, work logs, and comments for backup or migration.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-md border bg-muted/40 p-4 space-y-2">
                <p className="text-xs font-semibold">CSV Spreadsheets</p>
                <p className="text-xs text-muted-foreground">
                  Includes key issue attributes, status, assignee, priority, resolution, and story points.
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleExport("csv")}
                  disabled={exportingFormat === "csv"}
                >
                  <Download className="mr-1.5 h-4 w-4" />
                  {exportingFormat === "csv" ? "Exporting..." : "Download CSV"}
                </Button>
              </div>

              <div className="rounded-md border bg-muted/40 p-4 space-y-2">
                <p className="text-xs font-semibold">Structured JSON Dump</p>
                <p className="text-xs text-muted-foreground">
                  Full relational dump with custom field values, sub-tasks, and metadata.
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleExport("json")}
                  disabled={exportingFormat === "json"}
                >
                  <FileJson className="mr-1.5 h-4 w-4" />
                  {exportingFormat === "json" ? "Exporting..." : "Download JSON"}
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Import Card */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Import Issues from CSV</CardTitle>
              <CardDescription>
                Bulk import issues into a project from Jira, GitHub, or Excel spreadsheets.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleImport} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="import-project" className="text-xs font-medium">Target Project</label>
                  <select
                    id="import-project"
                    value={importProjectId}
                    onChange={(e) => setImportProjectId(e.target.value)}
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
                    required
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.key})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="csv-file-input" className="text-xs font-medium">Select CSV File</label>
                  <input
                    id="csv-file-input"
                    type="file"
                    accept=".csv"
                    onChange={handleFileUpload}
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm file:border-0 file:bg-transparent file:text-sm file:font-medium"
                    required
                  />
                  {csvFilename && (
                    <p className="text-xs text-muted-foreground">
                      Loaded: {csvFilename}
                    </p>
                  )}
                </div>

                {importResult && (
                  <div className="rounded-md border p-3 text-xs space-y-1">
                    <p className="font-semibold text-emerald-600">
                      Successfully imported {importResult.importedCount} issues.
                    </p>
                    {importResult.errors.length > 0 && (
                      <div className="text-destructive">
                        {importResult.errors.map((err, i) => (
                          <p key={i}>{err}</p>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <Button type="submit" size="sm" disabled={importing || !csvContent}>
                  <Upload className="mr-1.5 h-4 w-4" />
                  {importing ? "Importing..." : "Execute Bulk Import"}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 5: AUDIT LOGS */}
      {activeTab === "audit" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">System Audit Trail</CardTitle>
            <CardDescription>
              Tamper-evident chronological logs of high-privilege workspace actions.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {initialData.recentAuditLogs.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No audit logs recorded yet.
              </p>
            ) : (
              <div className="divide-y rounded-lg border text-xs">
                {initialData.recentAuditLogs.map((log) => (
                  <div key={log.id} className="flex items-start justify-between p-3.5">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {log.action}
                        </Badge>
                        <Badge variant="secondary" className="text-[10px]">
                          {log.entityType}
                        </Badge>
                      </div>
                      <p className="text-foreground">{log.details}</p>
                      {log.ipAddress && (
                        <p className="text-muted-foreground text-[10px]">
                          IP: {log.ipAddress}
                        </p>
                      )}
                    </div>
                    <div className="text-right text-muted-foreground">
                      <p className="font-medium">{log.user.name || log.user.email}</p>
                      <p className="text-[10px]">{new Date(log.createdAt).toLocaleString()}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

