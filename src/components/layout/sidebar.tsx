"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  FolderKanban,
  LayoutDashboard,
  Users,
  Settings,
  Plus,
  ChevronsUpDown,
  Building2,
  ShieldCheck,
  ShieldAlert,
  UserCircle,
  Hammer,
  Check,
  Search,
  BarChart3,
} from "lucide-react";
import { Role, ProjectStatus } from "@prisma/client";
import { cn, slugify } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createOrganizationAction } from "@/actions/org.actions";
import { toast } from "sonner";

export interface SidebarWorkspace {
  id: string;
  name: string;
  slug: string;
  role: Role;
}

export interface SidebarProject {
  id: string;
  name: string;
  key: string;
  status: ProjectStatus;
}

interface SidebarProps {
  currentWorkspace: SidebarWorkspace;
  workspaces: SidebarWorkspace[];
  projects: SidebarProject[];
  onCloseMobile?: () => void;
}

export function Sidebar({
  currentWorkspace,
  workspaces,
  projects,
  onCloseMobile,
}: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [createOrgOpen, setCreateOrgOpen] = React.useState(false);
  const [orgName, setOrgName] = React.useState("");
  const [orgSlug, setOrgSlug] = React.useState("");
  const [orgDesc, setOrgDesc] = React.useState("");
  const [loading, setLoading] = React.useState(false);

  const activeProjects = projects.filter((p) => p.status === "ACTIVE");

  const handleOrgNameChange = (value: string) => {
    setOrgName(value);
    setOrgSlug(slugify(value));
  };

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const res = await createOrganizationAction({
      name: orgName,
      slug: orgSlug,
      description: orgDesc,
    });
    setLoading(false);

    if (!res.success || !res.data) {
      toast.error(res.error || "Failed to create workspace");
      return;
    }

    toast.success(res.message);
    setCreateOrgOpen(false);
    setOrgName("");
    setOrgSlug("");
    setOrgDesc("");
    router.push(`/${res.data.slug}`);
  };

  const navItems = [
    {
      label: "Overview",
      href: `/${currentWorkspace.slug}`,
      icon: LayoutDashboard,
      exact: true,
    },
    {
      label: "Projects",
      href: `/${currentWorkspace.slug}/projects`,
      icon: FolderKanban,
      exact: false,
    },
    {
      label: "Search & Filters",
      href: `/${currentWorkspace.slug}/search`,
      icon: Search,
      exact: false,
    },
    {
      label: "Reports & Dashboards",
      href: `/${currentWorkspace.slug}/reports`,
      icon: BarChart3,
      exact: false,
    },
    {
      label: "Members & Roles",
      href: `/${currentWorkspace.slug}/members`,
      icon: Users,
      exact: false,
    },
    {
      label: "Workspace Settings",
      href: `/${currentWorkspace.slug}/settings`,
      icon: Settings,
      exact: false,
    },
    ...(currentWorkspace.role === Role.OWNER || currentWorkspace.role === Role.ADMIN
      ? [
          {
            label: "Admin & Security",
            href: `/${currentWorkspace.slug}/admin`,
            icon: ShieldAlert,
            exact: false,
          },
        ]
      : []),
    {
      label: "My Profile",
      href: "/profile",
      icon: UserCircle,
      exact: true,
    },
  ];

  return (
    <aside className="flex h-full w-64 flex-col border-r bg-card text-card-foreground">
      {/* Brand header */}
      <div className="flex h-14 items-center gap-2.5 border-b px-4">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
          <Hammer className="h-4 w-4" />
        </div>
        <div className="flex flex-col">
          <span className="text-sm font-bold tracking-tight">TaskForge</span>
          <span className="text-[10px] font-medium text-muted-foreground">
            Agile Project Suite
          </span>
        </div>
      </div>

      {/* Workspace Switcher */}
      <div className="p-3">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              className="w-full justify-between px-3 py-5 text-left font-normal"
            >
              <div className="flex items-center gap-2.5 truncate">
                <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-primary/10 text-xs font-bold text-primary">
                  {currentWorkspace.name.charAt(0).toUpperCase()}
                </div>
                <div className="flex flex-col truncate">
                  <span className="truncate text-xs font-semibold">
                    {currentWorkspace.name}
                  </span>
                  <span className="text-[10px] text-muted-foreground">
                    Role: {currentWorkspace.role}
                  </span>
                </div>
              </div>
              <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-60" align="start">
            <DropdownMenuLabel>Workspaces</DropdownMenuLabel>
            {workspaces.map((ws) => (
              <DropdownMenuItem
                key={ws.id}
                onClick={() => {
                  onCloseMobile?.();
                  router.push(`/${ws.slug}`);
                }}
                className="flex items-center justify-between"
              >
                <div className="flex items-center gap-2 truncate">
                  <Building2 className="h-4 w-4 text-muted-foreground" />
                  <span className="truncate">{ws.name}</span>
                </div>
                <div className="flex items-center gap-1">
                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                    {ws.role}
                  </Badge>
                  {ws.id === currentWorkspace.id && (
                    <Check className="h-3.5 w-3.5 text-primary" />
                  )}
                </div>
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setCreateOrgOpen(true)}>
              <Plus className="mr-2 h-4 w-4" />
              <span>Create New Workspace</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Primary Navigation */}
      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-2">
        <div className="space-y-1">
          <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Workspace
          </p>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = item.exact
              ? pathname === item.href
              : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onCloseMobile}
                className={cn(
                  "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>

        {/* Active Projects Quick List */}
        <div className="space-y-1">
          <div className="flex items-center justify-between px-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Projects ({activeProjects.length})
            </p>
            <Link
              href={`/${currentWorkspace.slug}/projects`}
              onClick={onCloseMobile}
              className="text-xs text-primary hover:underline"
            >
              View all
            </Link>
          </div>
          {activeProjects.length === 0 ? (
            <p className="px-2 py-2 text-xs text-muted-foreground">
              No active projects yet.
            </p>
          ) : (
            activeProjects.slice(0, 8).map((project) => {
              const projectHref = `/${currentWorkspace.slug}/projects/${project.key}`;
              const isActive = pathname.startsWith(projectHref);
              return (
                <Link
                  key={project.id}
                  href={projectHref}
                  onClick={onCloseMobile}
                  className={cn(
                    "flex items-center justify-between rounded-md px-2.5 py-1.5 text-sm transition-colors",
                    isActive
                      ? "bg-primary/10 font-medium text-primary"
                      : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                  )}
                >
                  <span className="truncate">{project.name}</span>
                  <Badge
                    variant="outline"
                    className="ml-2 shrink-0 font-mono text-[10px] px-1.5 py-0"
                  >
                    {project.key}
                  </Badge>
                </Link>
              );
            })
          )}
        </div>
      </nav>

      {/* Role Footer */}
      <div className="border-t p-3">
        <div className="flex items-center gap-2 rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
          <ShieldCheck className="h-4 w-4 shrink-0 text-primary" />
          <div className="truncate">
            <span>Server RBAC Active: </span>
            <strong className="text-foreground">{currentWorkspace.role}</strong>
          </div>
        </div>
      </div>

      {/* Create Workspace Modal */}
      <Dialog open={createOrgOpen} onOpenChange={setCreateOrgOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create New Workspace</DialogTitle>
            <DialogDescription>
              Workspaces group your projects, members, and role permissions.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateWorkspace} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="org-name">Workspace Name</Label>
              <Input
                id="org-name"
                placeholder="Acme Engineering"
                value={orgName}
                onChange={(e) => handleOrgNameChange(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="org-slug">Workspace URL Slug</Label>
              <Input
                id="org-slug"
                placeholder="acme-engineering"
                value={orgSlug}
                onChange={(e) => setOrgSlug(slugify(e.target.value))}
                required
              />
              <p className="text-xs text-muted-foreground">
                URL: taskforge.app/{orgSlug || "your-slug"}
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="org-desc">Description (Optional)</Label>
              <Input
                id="org-desc"
                placeholder="Core product & engineering teams"
                value={orgDesc}
                onChange={(e) => setOrgDesc(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOrgOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={loading}>
                {loading ? "Creating..." : "Create Workspace"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </aside>
  );
}

