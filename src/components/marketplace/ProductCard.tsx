import { Clock, Plus, Star } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ProductVisual } from '../../components/ui/ProductVisual'
import { formatBdt, formatProductSpec, getDaysUntilExpiry } from '../../features/halkhata/halkhataUtils'

export interface ProductCardData {
  id: string
  productName: string
  categoryName?: string | null
  unit: string
  packageSize?: number
  packageUnit?: string
  shopId: string
  shopName: string
  shopRating?: number | null
  expiryDate: string
  discountedPrice: number
  originalPrice: number
  discountPercent?: number
  availableQuantity?: number
  mode: 'sale' | 'donation'
  to: string
}

interface ProductCardProps {
  item: ProductCardData
  onQuickAction?: (item: ProductCardData) => void
  actionLabel?: string
}

function formatExpiryShort(expiryIso: string): { label: string; urgent: boolean } {
  const days = getDaysUntilExpiry(expiryIso)
  if (days < 0) return { label: 'Expired', urgent: true }
  if (days === 0) return { label: 'Expires today', urgent: true }
  if (days === 1) return { label: 'Expires tomorrow', urgent: true }
  return { label: `Expires in ${days} days`, urgent: days <= 3 }
}

/**
 * Clean, image-first Pathao Food–inspired marketplace card.
 * Enforces exact visual order, consistent heights, 2-line title clamp, and single action button.
 */
export function ProductCard({ item, onQuickAction, actionLabel }: ProductCardProps) {
  const isDonation = item.mode === 'donation'
  const expiry = formatExpiryShort(item.expiryDate)
  const specLabel = formatProductSpec({
    unit: item.unit,
    package_size: item.packageSize ?? 1,
    package_unit: item.packageUnit || item.unit,
  })

  return (
    <div className="group flex h-full flex-col justify-between overflow-hidden rounded-[14px] border border-[#E5E7EB] bg-white shadow-xs transition-all hover:border-[#E85040]/40 hover:shadow-sm">
      <div>
        {/* 1. Product Visual + 2. Discount / FREE Label Overlay */}
        <Link to={item.to} className="relative block aspect-[4/3] w-full overflow-hidden">
          <ProductVisual
            productName={item.productName}
            categoryName={item.categoryName}
            className="h-full w-full transition-transform duration-200 group-hover:scale-[1.02]"
          />
          {isDonation ? (
            <span className="absolute top-2.5 left-2.5 rounded-lg border border-[#E85040]/20 bg-[#FDECE7] px-2.5 py-1 text-[11px] font-bold tracking-wide text-[#C63D30] uppercase">
              FREE
            </span>
          ) : (
            typeof item.discountPercent === 'number' &&
            item.discountPercent > 0 && (
              <span className="absolute top-2.5 left-2.5 rounded-lg bg-[#E85040] px-2 py-1 text-[11px] font-bold text-white">
                -{Math.round(item.discountPercent)}%
              </span>
            )
          )}
        </Link>

        {/* Body Content in Strict Order */}
        <div className="p-3.5">
          {/* 3. Product Name (2-line limit) */}
          <Link
            to={item.to}
            className="line-clamp-2 min-h-[2.5rem] text-[15px] leading-snug font-semibold text-[#1C2434] hover:text-[#E85040]"
          >
            {item.productName}
          </Link>

          {/* 4. Store Name (clickable) + Rating */}
          <div className="mt-1 flex items-center gap-1.5 text-xs text-[#687181]">
            <Link
              to={`/stores/${item.shopId}`}
              className="truncate font-medium hover:text-[#E85040] hover:underline"
            >
              {item.shopName}
            </Link>
            {typeof item.shopRating === 'number' && (
              <span className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-[#1C2434]">
                · <Star className="h-3 w-3 fill-[#F59E0B] text-[#F59E0B]" />
                {item.shopRating.toFixed(1)}
              </span>
            )}
          </div>

          {/* 5. Expiration Info */}
          <p
            className={`mt-1.5 inline-flex items-center gap-1 text-xs font-medium ${
              expiry.urgent ? 'text-[#B91C1C]' : 'text-[#687181]'
            }`}
          >
            <Clock className="h-3 w-3 shrink-0" />
            <span>{expiry.label}</span>
          </p>
        </div>
      </div>

      {/* 6. Price + 7. Original Strikethrough + 8. Pricing Unit + 9. Compact Add/Claim Button */}
      <div className="flex items-end justify-between gap-2 border-t border-[#E5E7EB]/70 px-3.5 py-3">
        <div className="min-w-0">
          {isDonation ? (
            <>
              <p className="text-base font-bold text-[#C63D30]">FREE</p>
              <p className="truncate text-xs text-[#687181]">
                {item.availableQuantity !== undefined
                  ? `${item.availableQuantity} ${item.unit} available`
                  : `Per ${specLabel}`}
              </p>
            </>
          ) : (
            <>
              <div className="flex items-baseline gap-1.5 tabular-nums">
                <span className="text-base font-bold text-[#1C2434]">
                  {formatBdt(item.discountedPrice)}
                </span>
                {item.originalPrice > item.discountedPrice && (
                  <span className="text-xs text-[#687181] line-through">
                    {formatBdt(item.originalPrice)}
                  </span>
                )}
              </div>
              <p className="truncate text-xs text-[#687181]">Per {specLabel}</p>
            </>
          )}
        </div>

        {onQuickAction ? (
          <button
            type="button"
            onClick={() => onQuickAction(item)}
            aria-label={actionLabel || (isDonation ? `Claim ${item.productName}` : `Add ${item.productName} to cart`)}
            className={`inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-[10px] px-3 py-1.5 text-xs font-semibold transition-colors ${
              isDonation
                ? 'border border-[#E85040]/30 bg-[#FDECE7] text-[#C63D30] hover:bg-[#E85040] hover:text-white'
                : 'bg-[#E85040] text-white hover:bg-[#C63D30]'
            }`}
          >
            {!isDonation && <Plus className="h-3.5 w-3.5" />}
            <span>{actionLabel ?? (isDonation ? 'Claim' : 'Add')}</span>
          </button>
        ) : (
          <Link
            to={item.to}
            className={`inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-[10px] px-3 py-1.5 text-xs font-semibold transition-colors ${
              isDonation
                ? 'border border-[#E85040]/30 bg-[#FDECE7] text-[#C63D30] hover:bg-[#E85040] hover:text-white'
                : 'bg-[#E85040] text-white hover:bg-[#C63D30]'
            }`}
          >
            {!isDonation && <Plus className="h-3.5 w-3.5" />}
            <span>{actionLabel ?? (isDonation ? 'Claim' : 'Add')}</span>
          </Link>
        )}
      </div>
    </div>
  )
}
