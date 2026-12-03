import { MapPin, ShoppingBag, Star } from 'lucide-react'
import { Link } from 'react-router-dom'
import { StoreCoverVisual } from '../ui/ProductVisual'

export interface StoreCardData {
  id: string
  name: string
  area: string
  averageRating: number | null
  reviewCount: number
  availableCount: number
  categoryLabel?: string
}

/**
 * Clean restaurant-style store card for Store Discovery.
 */
export function StoreCard({ store }: { store: StoreCardData }) {
  return (
    <div className="flex flex-col justify-between overflow-hidden rounded-[14px] border border-[#E5E7EB] bg-white shadow-xs transition-all hover:border-[#E85040]/40 hover:shadow-sm">
      <div>
        <StoreCoverVisual storeName={store.name} area={store.area} compact />
        <div className="p-4">
          <div className="flex items-start justify-between gap-2">
            <h3 className="line-clamp-1 text-base font-bold text-[#1C2434]">{store.name}</h3>
            {store.averageRating !== null ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#F8F9FC] px-2 py-0.5 text-xs font-semibold text-[#1C2434]">
                <Star className="h-3 w-3 fill-[#F59E0B] text-[#F59E0B]" />
                {store.averageRating.toFixed(1)}
                <span className="text-[#687181]">({store.reviewCount})</span>
              </span>
            ) : (
              <span className="shrink-0 text-xs text-[#687181]">New</span>
            )}
          </div>

          <p className="mt-1.5 flex items-center gap-1.5 text-xs text-[#687181]">
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{store.area}</span>
            {store.categoryLabel && <span>· {store.categoryLabel}</span>}
          </p>

          <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-[#1C2434]">
            <ShoppingBag className="h-3.5 w-3.5 text-[#E85040]" />
            <span>
              {store.availableCount} active product{store.availableCount === 1 ? '' : 's'}
            </span>
          </p>
        </div>
      </div>

      <div className="border-t border-[#E5E7EB]/70 px-4 py-3">
        <Link
          to={`/stores/${store.id}`}
          className="flex min-h-[38px] w-full items-center justify-center rounded-[10px] border border-[#E85040]/30 bg-[#FDECE7]/50 px-3 py-2 text-xs font-semibold text-[#C63D30] hover:bg-[#E85040] hover:text-white"
        >
          View Store
        </Link>
      </div>
    </div>
  )
}
