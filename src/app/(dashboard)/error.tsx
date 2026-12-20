"use client";

import * as React from "react";
import Link from "next/link";
import { AlertCircle, RefreshCw, Home } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error("[DashboardError Boundary]", error);
  }, [error]);

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-destructive/10 text-destructive mb-4">
        <AlertCircle className="h-7 w-7" />
      </div>

      <h2 className="text-xl font-bold tracking-tight">Something went wrong</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        {error.message ||
          "An unexpected error occurred while loading this view. You can retry the action or return to your projects."}
      </p>

      {error.digest && (
        <code className="mt-3 rounded bg-muted px-2 py-1 font-mono text-[11px] text-muted-foreground">
          Digest: {error.digest}
        </code>
      )}

      <div className="mt-6 flex items-center gap-3">
        <Button onClick={() => reset()} size="sm">
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
          Try Again
        </Button>
        <Button variant="outline" size="sm" asChild>
          <Link href="/">
            <Home className="mr-1.5 h-3.5 w-3.5" />
            Home
          </Link>
        </Button>
      </div>
    </div>
  );
}

