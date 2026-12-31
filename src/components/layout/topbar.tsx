"use client";

import * as React from "react";
import Link from "next/link";
import { Menu, LogOut, User, FolderKanban, Globe } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ThemeToggle } from "./theme-toggle";
import { logoutAction } from "@/actions/auth.actions";
import { CommandPalette } from "@/components/search/command-palette";
import { NotificationCenter } from "@/components/notifications/notification-center";
import {
  Sidebar,
  type SidebarProject,
  type SidebarWorkspace,
} from "./sidebar";

interface TopbarProps {
  user: {
    id: string;
    name: string | null;
    email: string;
    image: string | null;
    timezone: string;
  };
  currentWorkspace: SidebarWorkspace;
  workspaces: SidebarWorkspace[];
  projects: SidebarProject[];
}

export function Topbar({
  user,
  currentWorkspace,
  workspaces,
  projects,
}: TopbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);

  const initials = (user.name || user.email)
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  return (
    <>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-background/95 px-4 backdrop-blur">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
          >
            <Menu className="h-5 w-5" />
          </Button>
          <div className="flex items-center gap-2 text-sm">
            <span className="font-semibold text-foreground">
              {currentWorkspace.name}
            </span>
            <span className="text-muted-foreground">/</span>
            <span className="text-xs text-muted-foreground">
              /{currentWorkspace.slug}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <CommandPalette
            organizationId={currentWorkspace.id}
            orgSlug={currentWorkspace.slug}
            orgName={currentWorkspace.name}
          />

          <NotificationCenter
            userId={user.id}
            organizationId={currentWorkspace.id}
          />

          <div className="hidden items-center gap-1.5 rounded-md border bg-muted/40 px-2.5 py-1 text-xs text-muted-foreground lg:flex">
            <Globe className="h-3.5 w-3.5" />
            <span>{user.timezone}</span>
          </div>

          <ThemeToggle />

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                className="relative h-9 w-9 rounded-full p-0"
              >
                <Avatar className="h-8 w-8">
                  {user.image && (
                    <AvatarImage src={user.image} alt={user.name || user.email} />
                  )}
                  <AvatarFallback>{initials}</AvatarFallback>
                </Avatar>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel className="font-normal">
                <div className="flex flex-col space-y-1">
                  <p className="text-sm font-medium leading-none">
                    {user.name || "TaskForge User"}
                  </p>
                  <p className="text-xs leading-none text-muted-foreground">
                    {user.email}
                  </p>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/profile" className="flex items-center">
                  <User className="mr-2 h-4 w-4" />
                  <span>Profile & Timezone</span>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link
                  href={`/${currentWorkspace.slug}/projects`}
                  className="flex items-center"
                >
                  <FolderKanban className="mr-2 h-4 w-4" />
                  <span>Projects</span>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => logoutAction()}
                className="text-destructive focus:text-destructive"
              >
                <LogOut className="mr-2 h-4 w-4" />
                <span>Sign Out</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-50 flex h-full w-64 flex-col bg-background">
            <Sidebar
              currentWorkspace={currentWorkspace}
              workspaces={workspaces}
              projects={projects}
              onCloseMobile={() => setMobileMenuOpen(false)}
            />
          </div>
        </div>
      )}
    </>
  );
}

