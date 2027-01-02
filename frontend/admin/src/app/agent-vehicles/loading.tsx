export default function AgentVehiclesLoading() {
  return (
    <main aria-label="Loading vehicle verification" aria-busy="true" className="mx-auto w-full max-w-[1500px] space-y-5 p-3 pb-10 sm:p-6">
      <div className="space-y-3">
        <div className="h-3 w-36 animate-pulse rounded bg-muted" />
        <div className="h-9 w-72 max-w-full animate-pulse rounded-lg bg-muted" />
        <div className="h-5 w-[min(42rem,90%)] animate-pulse rounded bg-muted" />
      </div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-card" />)}
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(340px,.92fr)_minmax(0,1.45fr)]">
        <section className="space-y-4 rounded-2xl bg-card p-4">
          <div className="h-6 w-40 animate-pulse rounded bg-muted" />
          <div className="h-10 animate-pulse rounded-xl bg-muted" />
          <div className="flex gap-2">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-7 w-20 animate-pulse rounded-lg bg-muted" />)}</div>
          {Array.from({ length: 5 }).map((_, i) => <div key={i} className="h-20 animate-pulse rounded-xl bg-muted/70" />)}
        </section>
        <section className="space-y-5 rounded-2xl bg-card p-5">
          <div className="h-12 w-64 animate-pulse rounded-xl bg-muted" />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-muted" />)}</div>
          <div className="h-6 w-48 animate-pulse rounded bg-muted" />
          {Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-14 animate-pulse rounded-xl bg-muted/70" />)}
          <div className="h-40 animate-pulse rounded-xl bg-muted" />
        </section>
      </div>
    </main>
  );
}
