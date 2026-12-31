export default function DashboardLoading() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 animate-pulse">
      {/* Header skeleton */}
      <div className="flex items-center justify-between border-b pb-4">
        <div className="space-y-2">
          <div className="h-7 w-48 rounded bg-muted"></div>
          <div className="h-4 w-72 rounded bg-muted/60"></div>
        </div>
        <div className="h-9 w-28 rounded bg-muted"></div>
      </div>

      {/* Cards grid skeleton */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="h-28 rounded-lg border bg-muted/40 p-4"></div>
        <div className="h-28 rounded-lg border bg-muted/40 p-4"></div>
        <div className="h-28 rounded-lg border bg-muted/40 p-4"></div>
      </div>

      {/* Main content table skeleton */}
      <div className="space-y-3 rounded-lg border p-4">
        <div className="h-8 w-full rounded bg-muted/60"></div>
        <div className="h-12 w-full rounded bg-muted/30"></div>
        <div className="h-12 w-full rounded bg-muted/30"></div>
        <div className="h-12 w-full rounded bg-muted/30"></div>
        <div className="h-12 w-full rounded bg-muted/30"></div>
      </div>
    </div>
  );
}

