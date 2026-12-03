import { Search, ShoppingBag, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ProductCard, type ProductCardData } from '../../components/marketplace/ProductCard'
import { EmptyState } from '../../components/ui/EmptyState'
import { ProductGridSkeleton } from '../../components/ui/LoadingSkeleton'
import { getCategoryIcon } from '../../components/ui/categoryIcons'
import { useCart } from '../../context/useCart'
import { useToast } from '../../context/useToast'
import { formatBdt, formatProductSpec, getDaysUntilExpiry } from '../halkhata/halkhataUtils'
import {
  DEFAULT_FILTER_STATE,
  type ExpirationPreset,
  type MarketplaceFilterState,
  type SortKey,
} from './filterTypes'
import { MarketplaceFilters } from './MarketplaceFilters'
import {
  filterLiveDeals,
  getDealRemainingUnits,
  loadDiscoverySnapshot,
  type DiscoverySnapshot,
} from './marketplaceData'
import {
  calculatePurchaseFromInput,
  classifyProductMeasurement,
  formatMeasurementFromUnits,
  getNormalizedComparablePrice,
  type MeasurementKind,
} from './weightPricingUtils'

function matchesExpiration(
  expiryIso: string,
  preset: ExpirationPreset,
  fromIso: string,
  toIso: string,
): boolean {
  if (preset === 'any') return true
  const daysLeft = getDaysUntilExpiry(expiryIso)
  if (preset === 'today') return daysLeft === 0
  if (preset === '3d') return daysLeft >= 0 && daysLeft <= 3
  if (preset === '7d') return daysLeft >= 0 && daysLeft <= 7
  if (preset === '15d') return daysLeft >= 0 && daysLeft <= 15
  if (preset === '30d') return daysLeft >= 0 && daysLeft <= 30
  if (preset === 'custom') {
    if (fromIso && expiryIso < fromIso) return false
    if (toIso && expiryIso > toIso) return false
    return true
  }
  return true
}

/**
 * Explore / Marketplace page featuring Pathao Food–inspired discovery:
 * Search bar, horizontal categories, compact Filter toolbar + drawer/sheet,
 * active filter chips, and responsive 2-4 column ProductCard grid.
 */
export function CustomerMarketplace() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { upsertItem } = useCart()
  const { showToast } = useToast()

  const [snapshot, setSnapshot] = useState<DiscoverySnapshot | null>(null)
  const [searchText, setSearchText] = useState(() => searchParams.get('q') ?? '')

  // Derive persistent filters from URL query params so returning from Product Details keeps state
  const filters: MarketplaceFilterState = useMemo(
    () => ({
      categoryId: searchParams.get('cat') || 'all',
      shopId: searchParams.get('store') || 'all',
      minRating: Number(searchParams.get('rating') || 0),
      minDiscount: Number(searchParams.get('disc') || 0),
      measurementKind: (searchParams.get('unit') as 'all' | MeasurementKind) || 'all',
      priceMin: searchParams.get('pmin') || '',
      priceMax: searchParams.get('pmax') || '',
      expirationPreset: (searchParams.get('exp') as ExpirationPreset) || 'any',
      expiryFrom: searchParams.get('efrom') || '',
      expiryTo: searchParams.get('eto') || '',
      sortBy: (searchParams.get('sort') as SortKey) || 'recommended',
    }),
    [searchParams],
  )

  const updateFilters = (next: MarketplaceFilterState, nextSearch?: string) => {
    const params = new URLSearchParams()
    const qVal = nextSearch !== undefined ? nextSearch : searchText
    if (qVal.trim()) params.set('q', qVal.trim())
    if (next.categoryId !== 'all') params.set('cat', next.categoryId)
    if (next.shopId !== 'all') params.set('store', next.shopId)
    if (next.minRating > 0) params.set('rating', String(next.minRating))
    if (next.minDiscount > 0) params.set('disc', String(next.minDiscount))
    if (next.measurementKind !== 'all') params.set('unit', next.measurementKind)
    if (next.priceMin) params.set('pmin', next.priceMin)
    if (next.priceMax) params.set('pmax', next.priceMax)
    if (next.expirationPreset !== 'any') params.set('exp', next.expirationPreset)
    if (next.expiryFrom) params.set('efrom', next.expiryFrom)
    if (next.expiryTo) params.set('eto', next.expiryTo)
    if (next.sortBy !== 'recommended') params.set('sort', next.sortBy)
    setSearchParams(params, { replace: true })
  }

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
  const categories = snapshot?.categories ?? []
  const categoryMap = new Map(categories.map((c) => [c.id, c]))
  const shopRatings = snapshot?.shopRatings ?? {}
  const nowMs = snapshot?.fetchedAtMs ?? 0

  const allLiveDeals = snapshot ? filterLiveDeals(snapshot.listings, nowMs) : []

  const filteredDeals = allLiveDeals
    .filter((deal) => {
      if (!deal.product || !deal.batch || !deal.shop) return false

      if (filters.categoryId !== 'all' && deal.product.category_id !== filters.categoryId) {
        return false
      }
      if (filters.shopId !== 'all' && deal.shop.id !== filters.shopId) return false

      const rating = shopRatings[deal.shop.id]?.average ?? 0
      if (filters.minRating > 0 && rating < filters.minRating) return false

      if (filters.minDiscount > 0 && Number(deal.discount_percent) < filters.minDiscount) {
        return false
      }

      const comparable = getNormalizedComparablePrice(
        Number(deal.discounted_unit_price),
        deal.product,
      )
      if (filters.measurementKind !== 'all' && comparable.kind !== filters.measurementKind) {
        return false
      }

      const minP = filters.priceMin ? Number(filters.priceMin) : null
      const maxP = filters.priceMax ? Number(filters.priceMax) : null
      if (minP !== null && Number.isFinite(minP) && comparable.normalizedPrice < minP) {
        return false
      }
      if (maxP !== null && Number.isFinite(maxP) && comparable.normalizedPrice > maxP) {
        return false
      }

      if (
        !matchesExpiration(
          deal.batch.expiry_date,
          filters.expirationPreset,
          filters.expiryFrom,
          filters.expiryTo,
        )
      ) {
        return false
      }

      const q = searchText.trim().toLowerCase()
      if (q) {
        const catName = categoryMap.get(deal.product.category_id)?.name ?? ''
        const matchesQ =
          deal.product.name.toLowerCase().includes(q) ||
          deal.shop.name.toLowerCase().includes(q) ||
          deal.shop.area.toLowerCase().includes(q) ||
          catName.toLowerCase().includes(q)
        if (!matchesQ) return false
      }

      return true
    })
    .sort((a, b) => {
      if (filters.sortBy === 'price_low' || filters.sortBy === 'price_high') {
        const pa = a.product
          ? getNormalizedComparablePrice(Number(a.discounted_unit_price), a.product).normalizedPrice
          : Number(a.discounted_unit_price)
        const pb = b.product
          ? getNormalizedComparablePrice(Number(b.discounted_unit_price), b.product).normalizedPrice
          : Number(b.discounted_unit_price)
        return filters.sortBy === 'price_low' ? pa - pb : pb - pa
      }
      if (filters.sortBy === 'expiring_soon') {
        return (a.batch?.expiry_date ?? '').localeCompare(b.batch?.expiry_date ?? '')
      }
      if (filters.sortBy === 'highest_discount') {
        return Number(b.discount_percent) - Number(a.discount_percent)
      }
      if (filters.sortBy === 'highest_rated') {
        const ra = shopRatings[a.shop_id]?.average ?? 0
        const rb = shopRatings[b.shop_id]?.average ?? 0
        return rb - ra
      }
      if (filters.sortBy === 'newly_added') {
        return b.created_at.localeCompare(a.created_at)
      }
      // Recommended: combine urgency + discount
      const da = getDaysUntilExpiry(a.batch?.expiry_date ?? '')
      const db = getDaysUntilExpiry(b.batch?.expiry_date ?? '')
      if (da !== db) return da - db
      return Number(b.discount_percent) - Number(a.discount_percent)
    })

  const handleQuickAdd = (card: ProductCardData) => {
    const deal = allLiveDeals.find((d) => d.id === card.id)
    if (!deal || !deal.product || !deal.shop) return

    const avail = getDealRemainingUnits(deal)
    const mProfile = classifyProductMeasurement(deal.product)
    const defaultVal =
      mProfile.kind === 'weight' && mProfile.basePerUnit
        ? String(Math.min(250, Math.floor(avail * mProfile.basePerUnit)))
        : mProfile.kind === 'volume' && mProfile.basePerUnit
          ? String(Math.min(250, Math.floor(avail * mProfile.basePerUnit)))
          : String(Math.min(1, avail))

    const calc = calculatePurchaseFromInput({
      mode: 'weight',
      rawValue: defaultVal,
      selectedDisplayUnit: mProfile.defaultDisplayUnit,
      discountedUnitPrice: Number(deal.discounted_unit_price),
      originalUnitPrice: Number(deal.original_unit_price),
      maxAvailableUnits: avail,
      product: deal.product,
    })
    if (!calc.valid) return

    upsertItem({
      listingId: deal.id,
      shopId: deal.shop.id,
      shopName: deal.shop.name,
      shopArea: deal.shop.area,
      productName: deal.product.name,
      productSpec: formatProductSpec(deal.product),
      categoryName: categoryMap.get(deal.product.category_id)?.name,
      unit: deal.product.unit,
      packageSize: Number(deal.product.package_size ?? 1),
      packageUnit: deal.product.package_unit,
      discountedUnitPrice: Number(deal.discounted_unit_price),
      originalUnitPrice: Number(deal.original_unit_price),
      maxAvailableUnits: avail,
      pickupDeadline: deal.pickup_deadline,
      inputMode: 'weight',
      rawInput: defaultVal,
      quantityUnits: calc.quantityUnits,
      grams: calc.grams,
      totalPrice: calc.totalPrice,
      originalTotalPrice: calc.originalTotalPrice,
      savingsAmount: calc.savingsAmount,
    })

    showToast({
      title: 'Product added to cart',
      description: `${deal.product.name} · ${formatMeasurementFromUnits(calc.quantityUnits, deal.product)} (${formatBdt(calc.totalPrice)})`,
      variant: 'coral',
    })
  }

  return (
    <div className="space-y-5">
      {/* Page Heading + Search */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1C2434] sm:text-[28px]">
            Explore Deals
          </h1>
          <p className="text-sm text-[#687181]">
            Fresh discounted groceries from verified neighborhood stores
          </p>
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#687181]" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => {
              const val = e.target.value
              setSearchText(val)
              updateFilters(filters, val)
            }}
            placeholder="Search products or stores"
            className="h-11 w-full rounded-[10px] border border-[#E5E7EB] bg-white pr-9 pl-10 text-sm text-[#1C2434] placeholder:text-[#687181] focus:border-[#E85040] focus:outline-none"
          />
          {searchText && (
            <button
              type="button"
              onClick={() => {
                setSearchText('')
                updateFilters(filters, '')
              }}
              aria-label="Clear search"
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-[#687181] hover:bg-[#F8F9FC]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Category Pills */}
      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => updateFilters({ ...filters, categoryId: 'all' })}
          className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold ${
            filters.categoryId === 'all'
              ? 'border-[#E85040] bg-[#E85040] text-white'
              : 'border-[#E5E7EB] bg-white text-[#1C2434] hover:border-[#E85040]/40'
          }`}
        >
          All Products
        </button>
        {categories.map((cat) => {
          const CatIcon = getCategoryIcon(cat.name)
          const active = filters.categoryId === cat.id
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => updateFilters({ ...filters, categoryId: cat.id })}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold ${
                active
                  ? 'border-[#E85040] bg-[#E85040] text-white'
                  : 'border-[#E5E7EB] bg-white text-[#1C2434] hover:border-[#E85040]/40'
              }`}
            >
              <CatIcon className={`h-3.5 w-3.5 ${active ? 'text-white' : 'text-[#E85040]'}`} />
              <span>{cat.name}</span>
            </button>
          )
        })}
      </div>

      {/* Compact Filter Toolbar + Drawer */}
      <MarketplaceFilters
        filters={filters}
        categories={categories}
        shops={snapshot?.shops ?? []}
        matchingCount={filteredDeals.length}
        onChange={(next) => updateFilters(next)}
        onReset={() => {
          setSearchText('')
          updateFilters(DEFAULT_FILTER_STATE, '')
        }}
      />

      {snapshot?.error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#B91C1C]">
          {snapshot.error}
        </div>
      )}

      {/* Responsive Product Grid */}
      {loading ? (
        <ProductGridSkeleton count={8} />
      ) : filteredDeals.length === 0 ? (
        <EmptyState
          icon={ShoppingBag}
          title="No products match your filters"
          description="Try adjusting your price range, expiration filter, or search query."
          actionLabel="Clear All Filters"
          onAction={() => {
            setSearchText('')
            updateFilters(DEFAULT_FILTER_STATE, '')
          }}
        />
      ) : (
        <div className="grid grid-cols-2 gap-3.5 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
          {filteredDeals.map((deal) => (
            <ProductCard
              key={deal.id}
              item={{
                id: deal.id,
                productName: deal.product?.name ?? 'Grocery Item',
                categoryName: deal.product
                  ? categoryMap.get(deal.product.category_id)?.name
                  : null,
                unit: deal.product?.unit ?? 'unit',
                packageSize: Number(deal.product?.package_size ?? 1),
                packageUnit: deal.product?.package_unit ?? deal.product?.unit ?? 'unit',
                shopId: deal.shop?.id ?? deal.shop_id,
                shopName: deal.shop?.name ?? 'Local Store',
                shopRating: deal.shop ? shopRatings[deal.shop.id]?.average ?? null : null,
                expiryDate: deal.batch?.expiry_date ?? '',
                discountedPrice: Number(deal.discounted_unit_price),
                originalPrice: Number(deal.original_unit_price),
                discountPercent: Number(deal.discount_percent),
                availableQuantity: getDealRemainingUnits(deal),
                mode: 'sale',
                to: `/marketplace/deal/${deal.id}`,
              }}
              onQuickAction={handleQuickAdd}
            />
          ))}
        </div>
      )}
    </div>
  )
}
