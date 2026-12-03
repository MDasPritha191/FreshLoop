import { Search, Store, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { StoreCard } from '../components/marketplace/StoreCard'
import { EmptyState } from '../components/ui/EmptyState'
import { ProductGridSkeleton } from '../components/ui/LoadingSkeleton'
import {
  filterLiveDeals,
  loadDiscoverySnapshot,
  type DiscoverySnapshot,
} from '../features/marketplace/marketplaceData'

/**
 * Restaurant-discovery-inspired Stores Directory page (/stores).
 */
export function StoresPage() {
  const [snapshot, setSnapshot] = useState<DiscoverySnapshot | null>(null)
  const [searchTerm, setSearchTerm] = useState('')

  useEffect(() => {
    let active = true
    void loadDiscoverySnapshot({ includeDonations: false }).then((snap) => {
      if (active) setSnapshot(snap)
    })
    return () => {
      active = false
    }
  }, [])

  const loading = snapshot === null
  const q = searchTerm.trim().toLowerCase()
  const liveDeals = snapshot ? filterLiveDeals(snapshot.listings, snapshot.fetchedAtMs) : []
  const ratings = snapshot?.shopRatings ?? {}

  const filteredStores = (snapshot?.shops ?? []).filter(
    (s) => !q || s.name.toLowerCase().includes(q) || s.area.toLowerCase().includes(q),
  )

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1C2434] sm:text-[28px]">
            Local Stores
          </h1>
          <p className="text-sm text-[#687181]">
            Explore neighborhood shops offering discounted groceries and surplus donations
          </p>
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#687181]" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search stores or neighborhood"
            className="h-11 w-full rounded-[10px] border border-[#E5E7EB] bg-white pr-9 pl-10 text-sm focus:border-[#E85040] focus:outline-none"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              aria-label="Clear store search"
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-[#687181]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <ProductGridSkeleton count={6} />
      ) : filteredStores.length === 0 ? (
        <EmptyState
          icon={Store}
          title="No stores found"
          description="Try another neighborhood or clear your search term."
          actionLabel={searchTerm ? 'Clear Search' : undefined}
          onAction={searchTerm ? () => setSearchTerm('') : undefined}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredStores.map((shop) => {
            const rating = ratings[shop.id]
            const activeCount = liveDeals.filter((d) => d.shop_id === shop.id).length
            return (
              <StoreCard
                key={shop.id}
                store={{
                  id: shop.id,
                  name: shop.name,
                  area: shop.area,
                  averageRating: rating?.average ?? null,
                  reviewCount: rating?.count ?? 0,
                  availableCount: activeCount,
                }}
              />
            )
          })}
        </div>
      )}
    </div>
  )
}
