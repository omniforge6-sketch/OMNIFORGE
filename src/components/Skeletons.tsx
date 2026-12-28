export function LandingPageSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading OMNIFORGE showcase"
      className="min-h-[100dvh] bg-[var(--of-canvas)] text-[var(--of-ink-primary)]"
    >
      <div className="h-16 border-b border-white/[0.06] px-4 sm:px-8 flex items-center justify-between max-w-7xl mx-auto">
        <div className="h-7 w-36 rounded-lg bg-white/[0.07] motion-safe:animate-pulse" />
        <div className="flex items-center gap-3">
          <div className="h-8 w-20 rounded-xl bg-white/[0.06] motion-safe:animate-pulse hidden sm:block" />
          <div className="h-8 w-24 rounded-xl bg-violet-600/30 motion-safe:animate-pulse" />
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 sm:px-8 py-12 sm:py-20 grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7 space-y-5">
          <div className="h-7 w-48 rounded-full bg-white/[0.06] motion-safe:animate-pulse" />
          <div className="h-14 w-5/6 rounded-2xl bg-white/[0.08] motion-safe:animate-pulse" />
          <div className="h-5 w-4/6 rounded-xl bg-white/[0.05] motion-safe:animate-pulse" />
          <div className="flex gap-3 pt-2">
            <div className="h-12 w-40 rounded-2xl bg-violet-600/30 motion-safe:animate-pulse" />
            <div className="h-12 w-36 rounded-2xl bg-white/[0.06] motion-safe:animate-pulse" />
          </div>
        </div>
        <div className="lg:col-span-5">
          <div className="h-72 rounded-3xl border border-white/10 bg-[#11131A] p-6 space-y-4">
            <div className="h-5 w-32 rounded bg-white/[0.07] motion-safe:animate-pulse" />
            <div className="h-44 rounded-2xl bg-white/[0.05] motion-safe:animate-pulse" />
            <div className="h-6 w-2/3 rounded bg-white/[0.06] motion-safe:animate-pulse" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function DashboardCardsSkeleton({ cards = 4 }: { cards?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading workspace content"
      className="space-y-6 py-4"
    >
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="rounded-2xl border border-white/10 bg-[#11131A] p-4 space-y-2.5"
          >
            <div className="h-3 w-24 rounded bg-white/[0.07] motion-safe:animate-pulse" />
            <div className="h-8 w-16 rounded-lg bg-white/[0.09] motion-safe:animate-pulse" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {Array.from({ length: cards }).map((_, i) => (
          <div
            key={i}
            className="rounded-2xl border border-white/10 bg-[#11131A] p-5 space-y-3"
          >
            <div className="h-5 w-2/3 rounded bg-white/[0.08] motion-safe:animate-pulse" />
            <div className="h-4 w-full rounded bg-white/[0.05] motion-safe:animate-pulse" />
            <div className="h-4 w-4/5 rounded bg-white/[0.05] motion-safe:animate-pulse" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function DashboardRouteSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading dashboard"
      className="min-h-[100dvh] bg-[var(--of-canvas)] text-[var(--of-ink-primary)]"
    >
      <div className="h-16 border-b border-white/[0.06] px-4 sm:px-8 flex items-center justify-between max-w-7xl mx-auto">
        <div className="h-6 w-48 rounded-lg bg-white/[0.07] motion-safe:animate-pulse" />
        <div className="h-8 w-24 rounded-xl bg-white/[0.06] motion-safe:animate-pulse" />
      </div>
      <div className="mx-auto max-w-7xl px-4 sm:px-8 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-3 space-y-2.5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-10 rounded-xl bg-white/[0.06] motion-safe:animate-pulse"
            />
          ))}
        </div>
        <div className="lg:col-span-9">
          <DashboardCardsSkeleton />
        </div>
      </div>
    </div>
  );
}
