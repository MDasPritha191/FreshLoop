import {
  ArrowRight,
  Clock,
  HeartHandshake,
  Search,
  ShoppingBasket,
  Tag,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { SupabaseConfigBanner } from '../components/common/SupabaseConfigBanner'
import { ProductCard, type ProductCardData } from '../components/marketplace/ProductCard'
import { StoreCard } from '../components/marketplace/StoreCard'
import { EmptyState } from '../components/ui/EmptyState'
import { ProductGridSkeleton } from '../components/ui/LoadingSkeleton'
import { getCategoryIcon } from '../components/ui/categoryIcons'
import { useAuth } from '../context/useAuth'
import { useCart } from '../context/useCart'
import { useToast } from '../context/useToast'
import { formatBdt, formatProductSpec, getDaysUntilExpiry } from '../features/halkhata/halkhataUtils'
import {
  filterLiveDeals,
  filterLiveDonationOffers,
  getDealRemainingUnits,
  getOfferRemainingUnits,
  loadDiscoverySnapshot,
  type DiscoverySnapshot,
  type MarketplaceListingRow,
  type OpenDonationOfferRow,
} from '../features/marketplace/marketplaceData'
import {
  calculatePurchaseFromInput,
  classifyProductMeasurement,
  formatMeasurementFromUnits,
} from '../features/marketplace/weightPricingUtils'

/**
 * Consumer & Organization Product Discovery Homepage inspired by Pathao Food.
 * Sellers and Admins automatically navigate to their dedicated workspaces.
 */
export function HomePage() {
  const { user, profile } = useAuth()
  const { upsertItem } = useCart()
  const { showToast } = useToast()

  const isOrganization = profile?.role === 'food_bank'

  const [snapshot, setSnapshot] = useState<DiscoverySnapshot | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all')

  useEffect(() => {
    let active = true
    void loadDiscoverySnapshot({ includeDonations: isOrganization }).then((snap) => {
      if (active) setSnapshot(snap)
    })
    return () => {
      active = false
    }
  }, [isOrganization])

  if (profile?.role === 'shopkeeper') {
    return <Navigate to="/shop" replace />
  }
  if (profile?.role === 'admin') {
    return <Navigate to="/admin" replace />
  }

  const loading = snapshot === null
  const categories = snapshot?.categories ?? []
  const categoryMap = new Map(categories.map((c) => [c.id, c]))
  const shopRatings = snapshot?.shopRatings ?? {}
  const nowMs = snapshot?.fetchedAtMs ?? 0

  const allLiveDeals = snapshot ? filterLiveDeals(snapshot.listings, nowMs) : []
  const allLiveOffers = snapshot ? filterLiveDonationOffers(snapshot.donationOffers, nowMs) : []

  const q = searchQuery.trim().toLowerCase()

  const matchesSearchAndCat = (params: {
    productName?: string
    shopName?: string
    categoryId?: string
  }) => {
    if (selectedCategoryId !== 'all' && params.categoryId !== selectedCategoryId) return false
    if (!q) return true
    const catName = params.categoryId ? categoryMap.get(params.categoryId)?.name ?? '' : ''
    return (
      (params.productName ?? '').toLowerCase().includes(q) ||
      (params.shopName ?? '').toLowerCase().includes(q) ||
      catName.toLowerCase().includes(q)
    )
  }

  const filteredDeals = allLiveDeals.filter((d) =>
    matchesSearchAndCat({
      productName: d.product?.name,
      shopName: d.shop?.name,
      categoryId: d.product?.category_id,
    }),
  )

  const filteredOffers = allLiveOffers.filter((o) =>
    matchesSearchAndCat({
      productName: o.product?.name,
      shopName: o.shop?.name,
      categoryId: o.product?.category_id,
    }),
  )

  const mapDealToCard = (deal: MarketplaceListingRow): ProductCardData => ({
    id: deal.id,
    productName: deal.product?.name ?? 'Grocery Item',
    categoryName: deal.product ? categoryMap.get(deal.product.category_id)?.name : null,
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
  })

  const mapOfferToCard = (offer: OpenDonationOfferRow): ProductCardData => ({
    id: offer.id,
    productName: offer.product?.name ?? 'Surplus Food',
    categoryName: offer.product ? categoryMap.get(offer.product.category_id)?.name : null,
    unit: offer.product?.unit ?? 'unit',
    packageSize: Number(offer.product?.package_size ?? 1),
    packageUnit: offer.product?.package_unit ?? offer.product?.unit ?? 'unit',
    shopId: offer.shop?.id ?? offer.shop_id,
    shopName: offer.shop?.name ?? 'Donor Store',
    shopRating: offer.shop ? shopRatings[offer.shop.id]?.average ?? null : null,
    expiryDate: offer.batch?.expiry_date ?? '',
    discountedPrice: 0,
    originalPrice: Number(offer.estimated_retail_value),
    availableQuantity: getOfferRemainingUnits(offer),
    mode: 'donation',
    to: `/redistribution/offer/${offer.id}`,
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
      description: `${deal.product.name} (${formatMeasurementFromUnits(calc.quantityUnits, deal.product)} · ${formatBdt(calc.totalPrice)})`,
      variant: 'coral',
    })
  }

  // Collections
  const bestDeals = [...filteredDeals]
    .sort((a, b) => Number(b.discount_percent) - Number(a.discount_percent))
    .slice(0, 4)

  const expiringSoon = [...filteredDeals]
    .sort((a, b) => (a.batch?.expiry_date ?? '').localeCompare(b.batch?.expiry_date ?? ''))
    .slice(0, 4)

  const recentlyAdded = [...filteredDeals].slice(0, 4)

  const urgentDonations = filteredOffers
    .filter((o) => o.batch && getDaysUntilExpiry(o.batch.expiry_date) <= 2)
    .slice(0, 4)

  const popularStores = (snapshot?.shops ?? [])
    .filter((s) => !q || s.name.toLowerCase().includes(q) || s.area.toLowerCase().includes(q))
    .slice(0, 4)
    .map((shop) => {
      const rating = shopRatings[shop.id]
      const count = allLiveDeals.filter((d) => d.shop_id === shop.id).length
      return {
        id: shop.id,
        name: shop.name,
        area: shop.area,
        averageRating: rating?.average ?? null,
        reviewCount: rating?.count ?? 0,
        availableCount: count,
      }
    })

  return (
    <div className="space-y-8">
      <SupabaseConfigBanner />

      {/* 1. Prominent Search Bar */}
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-[#687181]" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search products or stores"
          className="h-12 w-full rounded-2xl border border-[#E5E7EB] bg-white pr-11 pl-11 text-sm text-[#1C2434] shadow-xs placeholder:text-[#687181] focus:border-[#E85040] focus:outline-none sm:text-base"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label="Clear search"
            className="absolute top-1/2 right-3 -translate-y-1/2 rounded-lg p-1.5 text-[#687181] hover:bg-[#F8F9FC]"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* 2. Compact Promotional Banner (Soft Peach #FDECE7) */}
      <section className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E85040]/15 bg-[#FDECE7] px-5 py-5 sm:flex-row sm:items-center sm:px-7 sm:py-6">
        <div className="max-w-xl">
          <h1 className="text-2xl font-bold tracking-tight text-[#1C2434] sm:text-[28px]">
            {isOrganization ? 'Rescue surplus food for your community.' : 'Save more. Waste less.'}
          </h1>
          <p className="mt-1 text-sm text-[#687181] sm:text-base">
            {isOrganization
              ? 'Discover safe, verified surplus donations from neighborhood stores at zero cost.'
              : 'Discover fresh deals from local stores and help reduce food waste.'}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          {!user && (
            <Link
              to="/auth"
              className="hidden rounded-[10px] border border-[#E85040]/30 bg-white px-4 py-2.5 text-sm font-semibold text-[#C63D30] hover:bg-white/80 sm:inline-flex"
            >
              Sign In
            </Link>
          )}
          <Link
            to={isOrganization ? '/redistribution' : '/marketplace'}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-[10px] bg-[#E85040] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#C63D30]"
          >
            {isOrganization ? 'Explore Donations' : 'Explore Deals'}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      {/* 3. Horizontally Scrollable Product Categories */}
      <section aria-label="Product categories" className="no-scrollbar flex gap-2.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setSelectedCategoryId('all')}
          className={`inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold sm:text-sm ${
            selectedCategoryId === 'all'
              ? 'border-[#E85040] bg-[#E85040] text-white'
              : 'border-[#E5E7EB] bg-white text-[#1C2434] hover:border-[#E85040]/40'
          }`}
        >
          <ShoppingBasket className="h-4 w-4" />
          <span>All Products</span>
        </button>

        {categories.map((cat) => {
          const CatIcon = getCategoryIcon(cat.name)
          const selected = selectedCategoryId === cat.id
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategoryId(cat.id)}
              className={`inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold sm:text-sm ${
                selected
                  ? 'border-[#E85040] bg-[#E85040] text-white'
                  : 'border-[#E5E7EB] bg-white text-[#1C2434] hover:border-[#E85040]/40'
              }`}
            >
              <CatIcon className={`h-4 w-4 ${selected ? 'text-white' : 'text-[#E85040]'}`} />
              <span>{cat.name}</span>
            </button>
          )
        })}
      </section>

      {loading ? (
        <ProductGridSkeleton count={8} />
      ) : isOrganization ? (
        /* Organization Homepage Collection Flow */
        <div className="space-y-9">
          {filteredOffers.length > 0 ? (
            <section className="space-y-4">
              <div className="flex items-end justify-between gap-2">
                <div>
                  <h2 className="text-xl font-bold text-[#1C2434]">Available Donations</h2>
                  <p className="text-xs text-[#687181] sm:text-sm">
                    Safe surplus food offered free for verified organizations
                  </p>
                </div>
                <Link
                  to="/redistribution"
                  className="text-sm font-semibold text-[#E85040] hover:text-[#C63D30]"
                >
                  View All →
                </Link>
              </div>
              <div className="grid grid-cols-2 gap-3.5 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
                {filteredOffers.slice(0, 4).map((offer) => (
                  <ProductCard key={offer.id} item={mapOfferToCard(offer)} />
                ))}
              </div>
            </section>
          ) : (
            <EmptyState
              icon={HeartHandshake}
              title="No matching donations right now"
              description="Verified donor stores publish fresh surplus offers here throughout the day."
              actionLabel="Open Donations Portal"
              actionTo="/redistribution"
            />
          )}

          {urgentDonations.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-end justify-between gap-2">
                <div>
                  <h2 className="text-xl font-bold text-[#1C2434]">Urgent Donations</h2>
                  <p className="text-xs text-[#687181] sm:text-sm">
                    Expiring within 2 days — collect quickly
                  </p>
                </div>
                <Link
                  to="/redistribution"
                  className="text-sm font-semibold text-[#E85040] hover:text-[#C63D30]"
                >
                  View All →
                </Link>
              </div>
              <div className="grid grid-cols-2 gap-3.5 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
                {urgentDonations.map((offer) => (
                  <ProductCard key={offer.id} item={mapOfferToCard(offer)} />
                ))}
              </div>
            </section>
          )}

          {filteredDeals.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-end justify-between gap-2">
                <div>
                  <h2 className="text-xl font-bold text-[#1C2434]">Discounted Products</h2>
                  <p className="text-xs text-[#687181] sm:text-sm">
                    Additional markdown items across participating stores
                  </p>
                </div>
                <Link
                  to="/marketplace"
                  className="text-sm font-semibold text-[#E85040] hover:text-[#C63D30]"
                >
                  View All →
                </Link>
              </div>
              <div className="grid grid-cols-2 gap-3.5 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
                {filteredDeals.slice(0, 4).map((deal) => (
                  <ProductCard key={deal.id} item={mapDealToCard(deal)} />
                ))}
              </div>
            </section>
          )}

          {popularStores.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-end justify-between gap-2">
                <h2 className="text-xl font-bold text-[#1C2434]">Participating Stores</h2>
                <Link
                  to="/stores"
                  className="text-sm font-semibold text-[#E85040] hover:text-[#C63D30]"
                >
                  View All →
                </Link>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {popularStores.map((store) => (
                  <StoreCard key={store.id} store={store} />
                ))}
              </div>
            </section>
          )}
        </div>
      ) : (
        /* Customer / Guest Homepage Collection Flow */
        <div className="space-y-9">
          {filteredDeals.length === 0 ? (
            <EmptyState
              icon={Tag}
              title="No matching deals right now"
              description={
                searchQuery || selectedCategoryId !== 'all'
                  ? 'Try clearing your search or choosing another category.'
                  : 'Local stores add fresh discounted deals throughout the day.'
              }
              actionLabel={searchQuery || selectedCategoryId !== 'all' ? 'Reset Filters' : 'Browse Stores'}
              onAction={
                searchQuery || selectedCategoryId !== 'all'
                  ? () => {
                      setSearchQuery('')
                      setSelectedCategoryId('all')
                    }
                  : undefined
              }
              actionTo={searchQuery || selectedCategoryId !== 'all' ? undefined : '/stores'}
            />
          ) : (
            <>
              {/* 4. Today's Best Deals */}
              <section className="space-y-4">
                <div className="flex items-end justify-between gap-2">
                  <div>
                    <h2 className="text-xl font-bold text-[#1C2434]">Today&apos;s Best Deals</h2>
                    <p className="text-xs text-[#687181] sm:text-sm">
                      Biggest markdowns available near you
                    </p>
                  </div>
                  <Link
                    to="/marketplace?sort=highest_discount"
                    className="text-sm font-semibold text-[#E85040] hover:text-[#C63D30]"
                  >
                    View All →
                  </Link>
                </div>
                <div className="grid grid-cols-2 gap-3.5 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
                  {bestDeals.map((deal) => (
                    <ProductCard
                      key={deal.id}
                      item={mapDealToCard(deal)}
                      onQuickAction={handleQuickAdd}
                    />
                  ))}
                </div>
              </section>

              {/* 5. Expiring Soon */}
              <section className="space-y-4">
                <div className="flex items-end justify-between gap-2">
                  <div>
                    <h2 className="inline-flex items-center gap-2 text-xl font-bold text-[#1C2434]">
                      <Clock className="h-5 w-5 text-[#F59E0B]" />
                      Expiring Soon
                    </h2>
                    <p className="text-xs text-[#687181] sm:text-sm">
                      Rescue fresh food before its best-before date
                    </p>
                  </div>
                  <Link
                    to="/marketplace?sort=expiring_soon"
                    className="text-sm font-semibold text-[#E85040] hover:text-[#C63D30]"
                  >
                    View All →
                  </Link>
                </div>
                <div className="grid grid-cols-2 gap-3.5 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
                  {expiringSoon.map((deal) => (
                    <ProductCard
                      key={deal.id}
                      item={mapDealToCard(deal)}
                      onQuickAction={handleQuickAdd}
                    />
                  ))}
                </div>
              </section>

              {/* 6. Popular Stores */}
              {popularStores.length > 0 && (
                <section className="space-y-4">
                  <div className="flex items-end justify-between gap-2">
                    <div>
                      <h2 className="text-xl font-bold text-[#1C2434]">Popular Stores</h2>
                      <p className="text-xs text-[#687181] sm:text-sm">
                        Trusted neighborhood shops with active offers
                      </p>
                    </div>
                    <Link
                      to="/stores"
                      className="text-sm font-semibold text-[#E85040] hover:text-[#C63D30]"
                    >
                      View All →
                    </Link>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {popularStores.map((store) => (
                      <StoreCard key={store.id} store={store} />
                    ))}
                  </div>
                </section>
              )}

              {/* 7. Recently Added Products */}
              <section className="space-y-4">
                <div className="flex items-end justify-between gap-2">
                  <div>
                    <h2 className="text-xl font-bold text-[#1C2434]">Recently Added</h2>
                    <p className="text-xs text-[#687181] sm:text-sm">
                      Latest items posted by local grocers
                    </p>
                  </div>
                  <Link
                    to="/marketplace?sort=newly_added"
                    className="text-sm font-semibold text-[#E85040] hover:text-[#C63D30]"
                  >
                    View All →
                  </Link>
                </div>
                <div className="grid grid-cols-2 gap-3.5 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
                  {recentlyAdded.map((deal) => (
                    <ProductCard
                      key={deal.id}
                      item={mapDealToCard(deal)}
                      onQuickAction={handleQuickAdd}
                    />
                  ))}
                </div>
              </section>

              {/* 8. Browse All Products */}
              <div className="flex justify-center pt-2">
                <Link
                  to="/marketplace"
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-[10px] border border-[#E85040] bg-white px-6 py-2.5 text-sm font-semibold text-[#C63D30] hover:bg-[#FDECE7]"
                >
                  Browse All Products ({filteredDeals.length})
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
