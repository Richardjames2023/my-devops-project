type PageSkeletonProps = { variant?: "catalog" | "detail" | "account" };

function Block({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-gray-200/70 dark:bg-white/10 ${className}`} />;
}

export default function PageSkeleton({ variant = "catalog" }: PageSkeletonProps) {
  return (
    <div role="status" aria-label="Loading page" aria-busy="true" className="mx-auto w-full max-w-7xl space-y-7 px-4 py-8 sm:px-6">
      <span className="sr-only">Loading content…</span>
      <div className="space-y-3"><Block className="h-8 w-52" /><Block className="h-4 w-72 max-w-full" /></div>
      {variant === "detail" ? (
        <div className="grid gap-8 md:grid-cols-2">
          <Block className="aspect-square w-full rounded-2xl" />
          <div className="space-y-5"><Block className="h-8 w-3/4" /><Block className="h-5 w-1/3" /><Block className="h-20 w-full" /><Block className="h-12 w-full" /></div>
        </div>
      ) : variant === "account" ? (
        <div className="space-y-4 rounded-2xl bg-gray-50 p-5 dark:bg-white/5">
          {Array.from({ length: 6 }, (_, i) => <div key={i} className="flex gap-4"><Block className="h-14 w-14 shrink-0" /><div className="flex-1 space-y-2"><Block className="h-4 w-2/3" /><Block className="h-4 w-1/3" /></div></div>)}
        </div>
      ) : (
        <>
          <div className="flex gap-3"><Block className="h-10 flex-1" /><Block className="h-10 w-32" /></div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {Array.from({ length: 10 }, (_, i) => <div key={i} className="space-y-3"><Block className="aspect-square w-full rounded-xl" /><Block className="h-4 w-4/5" /><Block className="h-4 w-1/2" /></div>)}
          </div>
        </>
      )}
    </div>
  );
}
