import { Skeleton } from "@/components/ui/skeleton";

type PageSkeletonProps = { variant?: "dashboard" | "table" | "detail" };

export default function PageSkeleton({ variant = "table" }: PageSkeletonProps) {
  return (
    <div role="status" aria-label="Loading page" aria-busy="true" className="mx-auto w-full max-w-7xl space-y-7 py-7">
      <span className="sr-only">Loading content…</span>
      <div className="space-y-3">
        <Skeleton className="h-8 w-56 rounded-lg" />
        <Skeleton className="h-4 w-80 max-w-full rounded-md" />
      </div>
      {variant === "dashboard" && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="space-y-4 rounded-xl bg-muted/30 p-5">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-9 w-32" />
              <Skeleton className="h-3 w-20" />
            </div>
          ))}
        </div>
      )}
      {variant === "detail" ? (
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="space-y-5 rounded-xl bg-muted/25 p-6 lg:col-span-2">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="space-y-2">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-11 w-full rounded-lg" />
              </div>
            ))}
          </div>
          <div className="space-y-4 rounded-xl bg-muted/25 p-6">
            <Skeleton className="h-6 w-36" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        </div>
      ) : (
        <div className="space-y-4 rounded-xl bg-muted/20 p-5">
          <div className="flex flex-wrap gap-3">
            <Skeleton className="h-10 min-w-44 flex-1 rounded-lg" />
            <Skeleton className="h-10 w-32 rounded-lg" />
            <Skeleton className="h-10 w-28 rounded-lg" />
          </div>
          {variant === "dashboard" && <Skeleton className="h-48 w-full rounded-xl" />}
          <div className="space-y-3">
            {Array.from({ length: 7 }, (_, i) => (
              <div key={i} className="flex items-center gap-4 rounded-lg bg-background/40 p-3">
                <Skeleton className="h-10 w-10 shrink-0 rounded-lg" />
                <Skeleton className="h-4 w-1/3" />
                <Skeleton className="hidden h-4 w-1/4 sm:block" />
                <Skeleton className="ml-auto h-6 w-20 rounded-md" />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
