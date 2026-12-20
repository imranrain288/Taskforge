"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  Pencil,
  Archive,
  ArchiveRestore,
  FolderKanban,
  Search,
} from "lucide-react";
import { Role, ProjectStatus } from "@prisma/client";
import { toast } from "sonner";
import { generateProjectKey } from "@/lib/utils";
import {
  createProjectAction,
  updateProjectAction,
  toggleArchiveProjectAction,
} from "@/actions/project.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface ProjectItem {
  id: string;
  name: string;
  key: string;
  description: string;
  status: ProjectStatus;
  leadId: string;
  leadName: string;
  createdAt: string;
}

interface ProjectsClientProps {
  organization: {
    id: string;
    name: string;
    slug: string;
  };
  userRole: Role;
  canCreate: boolean;
  canUpdate: boolean;
  canArchive: boolean;
  projects: ProjectItem[];
  members: { userId: string; name: string }[];
}

export function ProjectsClient({
  organization,
  userRole,
  canCreate,
  canUpdate,
  canArchive,
  projects,
  members,
}: ProjectsClientProps) {
  const router = useRouter();
  const [search, setSearch] = React.useState("");
  const [filterStatus, setFilterStatus] = React.useState<
    "ALL" | "ACTIVE" | "ARCHIVED"
  >("ALL");

  // Create modal state
  const [createOpen, setCreateOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [key, setKey] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [leadId, setLeadId] = React.useState(members[0]?.userId || "");
  const [loading, setLoading] = React.useState(false);

  // Edit modal state
  const [editingProject, setEditingProject] =
    React.useState<ProjectItem | null>(null);

  const filteredProjects = projects.filter((p) => {
    const matchesSearch =
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.key.toLowerCase().includes(search.toLowerCase());
    const matchesStatus =
      filterStatus === "ALL" || p.status === filterStatus;
    return matchesSearch && matchesStatus;
  });

  const handleNameChange = (val: string) => {
    setName(val);
    setKey(generateProjectKey(val));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const res = await createProjectAction({
      organizationId: organization.id,
      name,
      key: key.toUpperCase(),
      description,
      leadId,
    });
    setLoading(false);

    if (!res.success) {
      toast.error(res.error || "Could not create project.");
      return;
    }

    toast.success(res.message);
    setCreateOpen(false);
    setName("");
    setKey("");
    setDescription("");
    router.refresh();
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProject) return;
    setLoading(true);
    const res = await updateProjectAction({
      projectId: editingProject.id,
      name: editingProject.name,
      key: editingProject.key.toUpperCase(),
      description: editingProject.description,
      leadId: editingProject.leadId,
      status: editingProject.status,
    });
    setLoading(false);

    if (!res.success) {
      toast.error(res.error || "Failed to update project.");
      return;
    }

    toast.success(res.message);
    setEditingProject(null);
    router.refresh();
  };

  const handleToggleArchive = async (project: ProjectItem) => {
    const res = await toggleArchiveProjectAction(project.id);
    if (!res.success) {
      toast.error(res.error || "Failed to update project status.");
      return;
    }
    toast.success(res.message);
    router.refresh();
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Projects</h1>
          <p className="text-sm text-muted-foreground">
            Create, edit, and archive projects in {organization.name}. Your role:{" "}
            <strong>{userRole}</strong>
          </p>
        </div>
        {canCreate && (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="mr-2 h-4 w-4" />
            New Project
          </Button>
        )}
      </div>

      {/* Search & Status Filter */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by project name or key..."
            className="pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-1.5">
          {(["ALL", "ACTIVE", "ARCHIVED"] as const).map((st) => (
            <Button
              key={st}
              size="sm"
              variant={filterStatus === st ? "default" : "outline"}
              onClick={() => setFilterStatus(st)}
            >
              {st === "ALL" ? "All" : st === "ACTIVE" ? "Active" : "Archived"}
            </Button>
          ))}
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Workspace Projects ({filteredProjects.length})
          </CardTitle>
          <CardDescription>
            Project keys are globally unique uppercase identifiers (e.g. PROJ)
          </CardDescription>
        </CardHeader>
        <CardContent>
          {filteredProjects.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <FolderKanban className="mb-2 h-8 w-8 text-muted-foreground" />
              <p className="text-sm font-medium">No matching projects found</p>
            </div>
          ) : (
            <div className="divide-y rounded-lg border">
              {filteredProjects.map((project) => (
                <div
                  key={project.id}
                  className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5">
                      <Badge variant="outline" className="font-mono font-bold">
                        {project.key}
                      </Badge>
                      <Link
                        href={`/${organization.slug}/projects/${project.key}`}
                        className="font-semibold hover:text-primary hover:underline"
                      >
                        {project.name}
                      </Link>
                      <Badge
                        variant={
                          project.status === "ACTIVE" ? "default" : "secondary"
                        }
                      >
                        {project.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {project.description || "No description"} • Lead:{" "}
                      <span className="font-medium text-foreground">
                        {project.leadName}
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" asChild>
                      <Link
                        href={`/${organization.slug}/projects/${project.key}`}
                      >
                        Open
                      </Link>
                    </Button>
                    {canUpdate && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditingProject(project)}
                      >
                        <Pencil className="mr-1.5 h-3.5 w-3.5" />
                        Edit
                      </Button>
                    )}
                    {canArchive && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleToggleArchive(project)}
                      >
                        {project.status === "ACTIVE" ? (
                          <>
                            <Archive className="mr-1.5 h-3.5 w-3.5" />
                            Archive
                          </>
                        ) : (
                          <>
                            <ArchiveRestore className="mr-1.5 h-3.5 w-3.5" />
                            Restore
                          </>
                        )}
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Create Project Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Project</DialogTitle>
            <DialogDescription>
              Define your project name and a unique uppercase key (2–10 chars).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="proj-name">Project Name</Label>
              <Input
                id="proj-name"
                placeholder="Platform Core"
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="proj-key">Unique Project Key</Label>
              <Input
                id="proj-key"
                placeholder="PLAT"
                value={key}
                maxLength={10}
                onChange={(e) =>
                  setKey(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))
                }
                required
                className="font-mono uppercase"
              />
              <p className="text-xs text-muted-foreground">
                Issues in Phase 2 will be numbered {key || "PROJ"}-1,{" "}
                {key || "PROJ"}-2, etc.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="proj-lead">Project Lead</Label>
              <select
                id="proj-lead"
                value={leadId}
                onChange={(e) => setLeadId(e.target.value)}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
              >
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="proj-desc">Description</Label>
              <Input
                id="proj-desc"
                placeholder="Core backend services and APIs"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={loading}>
                {loading ? "Creating..." : "Create Project"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Project Dialog */}
      <Dialog
        open={Boolean(editingProject)}
        onOpenChange={(open) => !open && setEditingProject(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Project</DialogTitle>
            <DialogDescription>
              Update project details or key.
            </DialogDescription>
          </DialogHeader>
          {editingProject && (
            <form onSubmit={handleUpdate} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="edit-proj-name">Project Name</Label>
                <Input
                  id="edit-proj-name"
                  value={editingProject.name}
                  onChange={(e) =>
                    setEditingProject({
                      ...editingProject,
                      name: e.target.value,
                    })
                  }
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="edit-proj-key">Project Key</Label>
                <Input
                  id="edit-proj-key"
                  value={editingProject.key}
                  maxLength={10}
                  onChange={(e) =>
                    setEditingProject({
                      ...editingProject,
                      key: e.target.value
                        .toUpperCase()
                        .replace(/[^A-Z0-9]/g, ""),
                    })
                  }
                  required
                  className="font-mono uppercase"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="edit-proj-lead">Project Lead</Label>
                <select
                  id="edit-proj-lead"
                  value={editingProject.leadId}
                  onChange={(e) =>
                    setEditingProject({
                      ...editingProject,
                      leadId: e.target.value,
                    })
                  }
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
                >
                  {members.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="edit-proj-desc">Description</Label>
                <Input
                  id="edit-proj-desc"
                  value={editingProject.description}
                  onChange={(e) =>
                    setEditingProject({
                      ...editingProject,
                      description: e.target.value,
                    })
                  }
                />
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingProject(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={loading}>
                  {loading ? "Saving..." : "Save Changes"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

