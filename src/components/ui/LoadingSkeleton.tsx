/**
 * Layout-matched loading skeletons avoiding full-page spinners and layout shifts.
 */
export function ProductGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-3.5 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="overflow-hidden rounded-[14px] border border-[#E5E7EB] bg-white p-3"
        >
          <div className="aspect-[4/3] w-full animate-pulse rounded-xl bg-slate-100" />
          <div className="mt-3 space-y-2">
            <div className="h-4 w-3/4 animate-pulse rounded bg-slate-100" />
            <div className="h-3 w-1/2 animate-pulse rounded bg-slate-100" />
            <div className="h-5 w-1/3 animate-pulse rounded bg-slate-100" />
          </div>
        </div>
      ))}
    </div>
  )
}

export function ListRowsSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-[14px] border border-[#E5E7EB] bg-white p-4"
        >
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-2">
              <div className="h-4 w-48 animate-pulse rounded bg-slate-100" />
              <div className="h-3 w-64 animate-pulse rounded bg-slate-100" />
            </div>
            <div className="h-9 w-24 animate-pulse rounded-[10px] bg-slate-100" />
          </div>
        </div>
      ))}
    </div>
  )
}
