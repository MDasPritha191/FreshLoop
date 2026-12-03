import {
  ArrowLeft,
  CheckCircle2,
  HeartHandshake,
  Loader2,
  MapPin,
  Phone,
  Search,
  ShoppingBag,
  Star,
} from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ProductCard, type ProductCardData } from '../components/marketplace/ProductCard'
import { EmptyState } from '../components/ui/EmptyState'
import { ListRowsSkeleton } from '../components/ui/LoadingSkeleton'
import { StoreCoverVisual } from '../components/ui/ProductVisual'
import { StatusBadge } from '../components/ui/StatusBadge'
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
} from '../features/marketplace/marketplaceData'
import {
  calculatePurchaseFromInput,
  classifyProductMeasurement,
  formatMeasurementFromUnits,
} from '../features/marketplace/weightPricingUtils'
import { supabase } from '../lib/supabase'

type StoreTab = 'products' | 'donations' | 'reviews' | 'about'

/**
 * Clean Store Profile page (/stores/:shopId) with:
 * - Store Cover, Monogram, Rating, Address
 * - Products, Donations (for Organizations), Reviews (w/ 5-1 star histogram), and About tabs
 * - In-store search, price, and expiration filtering
 */
export function StoreProfilePage() {
  const { shopId } = useParams<{ shopId: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const { user, profile, foodBank } = useAuth()
  const { upsertItem } = useCart()
  const { showToast } = useToast()

  const isOrganization = profile?.role === 'food_bank'
  const requestedTab = searchParams.get('tab') as StoreTab | null
  const activeTab: StoreTab =
    requestedTab === 'reviews' ||
    requestedTab === 'about' ||
    (requestedTab === 'donations' && isOrganization)
      ? requestedTab
      : 'products'

  const [snapshot, setSnapshot] = useState<DiscoverySnapshot | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [expiryLimit, setExpiryLimit] = useState<'all' | '3d' | '7d'>('all')
  const [priceCap, setPriceCap] = useState('')

  // Store Review form state
  const [ratingInput, setRatingInput] = useState(5)
  const [commentInput, setCommentInput] = useState('')
  const [submittingReview, setSubmittingReview] = useState(false)
  const [reviewError, setReviewError] = useState<string | null>(null)

  const refreshStore = useCallback(async () => {
    const snap = await loadDiscoverySnapshot({ includeDonations: isOrganization })
    setSnapshot(snap)
  }, [isOrganization])

  useEffect(() => {
    let active = true
    void loadDiscoverySnapshot({ includeDonations: isOrganization }).then((snap) => {
      if (active) setSnapshot(snap)
    })
    return () => {
      active = false
    }
  }, [isOrganization])

  if (!snapshot) {
    return <ListRowsSkeleton count={4} />
  }

  const shop = snapshot.shops.find((s) => s.id === shopId) ?? null
  if (!shop) {
    return (
      <EmptyState
        icon={ShoppingBag}
        title="Store Not Found"
        description="This store may be inactive or unavailable."
        actionLabel="Browse Stores"
        actionTo="/stores"
      />
    )
  }

  const categoryMap = new Map(snapshot.categories.map((c) => [c.id, c]))
  const storeDeals = filterLiveDeals(snapshot.listings, snapshot.fetchedAtMs).filter((d) => {
    if (d.shop_id !== shop.id || !d.product || !d.batch) return false
    const q = searchQuery.trim().toLowerCase()
    if (q && !d.product.name.toLowerCase().includes(q)) return false
    const days = getDaysUntilExpiry(d.batch.expiry_date)
    if (expiryLimit === '3d' && days > 3) return false
    if (expiryLimit === '7d' && days > 7) return false
    if (priceCap && Number(d.discounted_unit_price) > Number(priceCap)) return false
    return true
  })

  const storeDonations = filterLiveDonationOffers(snapshot.donationOffers, snapshot.fetchedAtMs).filter(
    (o) => o.shop_id === shop.id,
  )

  const storeReviews = snapshot.reviews.filter((r) => r.target_shop_id === shop.id)
  const avgRating =
    storeReviews.length > 0
      ? Number(
          (storeReviews.reduce((s, r) => s + Number(r.rating), 0) / storeReviews.length).toFixed(1),
        )
      : null

  const existingMyReview = user
    ? storeReviews.find((r) => r.reviewer_id === user.id) ?? null
    : null

  const canWriteStoreReview = Boolean(
    user &&
      (profile?.role === 'customer' ||
        (profile?.role === 'food_bank' && foodBank?.verification_status === 'verified')),
  )

  const handleQuickAdd = (card: ProductCardData) => {
    const deal = storeDeals.find((d) => d.id === card.id)
    if (!deal || !deal.product) return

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
      shopId: shop.id,
      shopName: shop.name,
      shopArea: shop.area,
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

  const handleSubmitStoreReview = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase || !user || !canWriteStoreReview) return
    const trimmed = commentInput.trim()
    if (trimmed.length < 3) {
      setReviewError('Please enter at least 3 characters.')
      return
    }

    setReviewError(null)
    setSubmittingReview(true)
    try {
      if (existingMyReview) {
        const { error } = await supabase
          .from('reviews')
          .update({ rating: ratingInput, comment: trimmed })
          .eq('id', existingMyReview.id)
        if (error) {
          setReviewError(error.message)
          return
        }
      } else {
        const { error } = await supabase.from('reviews').insert({
          reviewer_id: user.id,
          reviewer_name: profile?.full_name || profile?.email || 'Member',
          reviewer_role: profile?.role === 'food_bank' ? 'food_bank' : 'customer',
          target_type: 'shop',
          target_shop_id: shop.id,
          target_food_bank_id: null,
          target_name: shop.name,
          rating: ratingInput,
          comment: trimmed,
        })
        if (error) {
          setReviewError(error.message)
          return
        }
      }
      setCommentInput('')
      showToast({ title: 'Review submitted', description: `Thank you for rating ${shop.name}.`, variant: 'coral' })
      await refreshStore()
    } finally {
      setSubmittingReview(false)
    }
  }

  return (
    <div className="space-y-6">
      <Link
        to="/stores"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#687181] hover:text-[#1C2434]"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Stores
      </Link>

      {/* Store Header Banner */}
      <div className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-xs">
        <StoreCoverVisual storeName={shop.name} area={shop.area} />
        <div className="p-5 sm:p-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h1 className="text-2xl font-bold text-[#1C2434]">{shop.name}</h1>
              <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-[#687181]">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-4 w-4 text-[#E85040]" />
                  {shop.address}, {shop.area}
                </span>
                <span>· {shop.phone}</span>
              </p>
            </div>

            <div className="flex items-center gap-2">
              {avgRating !== null ? (
                <div className="rounded-xl border border-[#E5E7EB] bg-[#F8F9FC] px-4 py-2 text-center">
                  <div className="flex items-center gap-1 text-base font-bold text-[#1C2434]">
                    <Star className="h-4 w-4 fill-[#F59E0B] text-[#F59E0B]" />
                    <span>{avgRating.toFixed(1)}</span>
                  </div>
                  <p className="text-[11px] text-[#687181]">
                    {storeReviews.length} review{storeReviews.length === 1 ? '' : 's'}
                  </p>
                </div>
              ) : (
                <StatusBadge label="New Store" tone="peach" />
              )}
            </div>
          </div>

          {/* Simple Tabs */}
          <div className="mt-5 flex flex-wrap gap-2 border-t border-[#E5E7EB] pt-4">
            {(
              [
                { id: 'products', label: `Products (${storeDeals.length})` },
                ...(isOrganization
                  ? [{ id: 'donations' as const, label: `Donations (${storeDonations.length})` }]
                  : []),
                { id: 'reviews', label: `Reviews (${storeReviews.length})` },
                { id: 'about', label: 'About' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSearchParams(tab.id === 'products' ? {} : { tab: tab.id })}
                className={`min-h-[38px] rounded-[10px] px-4 py-2 text-xs font-semibold sm:text-sm ${
                  activeTab === tab.id
                    ? 'bg-[#E85040] text-white'
                    : 'bg-[#F8F9FC] text-[#687181] hover:text-[#1C2434]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Tab Content */}
      {activeTab === 'products' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-[#E5E7EB] bg-white p-3.5">
            <div className="relative min-w-[180px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#687181]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Search inside ${shop.name}`}
                className="h-10 w-full rounded-[10px] border border-[#E5E7EB] pr-3 pl-9 text-sm focus:border-[#E85040] focus:outline-none"
              />
            </div>

            <input
              type="number"
              min={0}
              value={priceCap}
              onChange={(e) => setPriceCap(e.target.value)}
              placeholder="Max price ৳"
              className="h-10 w-32 rounded-[10px] border border-[#E5E7EB] px-3 text-sm focus:border-[#E85040] focus:outline-none"
            />

            <select
              value={expiryLimit}
              onChange={(e) => setExpiryLimit(e.target.value as 'all' | '3d' | '7d')}
              aria-label="Filter by expiration"
              className="h-10 rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-sm"
            >
              <option value="all">Any expiry</option>
              <option value="3d">Within 3 days</option>
              <option value="7d">Within 7 days</option>
            </select>
          </div>

          {storeDeals.length === 0 ? (
            <EmptyState
              icon={ShoppingBag}
              title="No active discounted products"
              description="This store has no discounted items matching your filter right now."
            />
          ) : (
            <div className="grid grid-cols-2 gap-3.5 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
              {storeDeals.map((deal) => (
                <ProductCard
                  key={deal.id}
                  item={{
                    id: deal.id,
                    productName: deal.product?.name ?? 'Product',
                    categoryName: deal.product
                      ? categoryMap.get(deal.product.category_id)?.name
                      : null,
                    unit: deal.product?.unit ?? 'unit',
                    packageSize: Number(deal.product?.package_size ?? 1),
                    packageUnit: deal.product?.package_unit ?? deal.product?.unit ?? 'unit',
                    shopId: shop.id,
                    shopName: shop.name,
                    shopRating: avgRating,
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
      )}

      {activeTab === 'donations' && isOrganization && (
        <div className="space-y-4">
          {storeDonations.length === 0 ? (
            <EmptyState
              icon={HeartHandshake}
              title="No open donations from this store"
              description="Check other participating stores on the Donations page."
              actionLabel="Explore Donations"
              actionTo="/redistribution"
            />
          ) : (
            <div className="grid grid-cols-2 gap-3.5 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
              {storeDonations.map((offer) => (
                <ProductCard
                  key={offer.id}
                  item={{
                    id: offer.id,
                    productName: offer.product?.name ?? 'Surplus Item',
                    categoryName: offer.product
                      ? categoryMap.get(offer.product.category_id)?.name
                      : null,
                    unit: offer.product?.unit ?? 'unit',
                    packageSize: Number(offer.product?.package_size ?? 1),
                    packageUnit: offer.product?.package_unit ?? offer.product?.unit ?? 'unit',
                    shopId: shop.id,
                    shopName: shop.name,
                    shopRating: avgRating,
                    expiryDate: offer.batch?.expiry_date ?? '',
                    discountedPrice: 0,
                    originalPrice: Number(offer.estimated_retail_value),
                    availableQuantity: getOfferRemainingUnits(offer),
                    mode: 'donation',
                    to: `/redistribution/offer/${offer.id}`,
                  }}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'reviews' && (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Rating Distribution + Composer */}
          <div className="space-y-5 lg:col-span-1">
            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-bold text-[#1C2434]">
                  {avgRating !== null ? avgRating.toFixed(1) : '—'}
                </span>
                <span className="text-sm text-[#687181]">out of 5 ({storeReviews.length} reviews)</span>
              </div>

              <div className="mt-4 space-y-2">
                {[5, 4, 3, 2, 1].map((star) => {
                  const count = storeReviews.filter((r) => Number(r.rating) === star).length
                  const pct = storeReviews.length > 0 ? Math.round((count / storeReviews.length) * 100) : 0
                  return (
                    <div key={star} className="flex items-center gap-2 text-xs">
                      <span className="w-8 font-semibold text-[#1C2434]">{star} ★</span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#F8F9FC]">
                        <div
                          className="h-full rounded-full bg-[#F59E0B]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="w-8 text-right text-[#687181] tabular-nums">{count}</span>
                    </div>
                  )
                })}
              </div>
            </div>

            {canWriteStoreReview && (
              <form
                onSubmit={handleSubmitStoreReview}
                className="space-y-4 rounded-2xl border border-[#E5E7EB] bg-white p-5"
              >
                <h2 className="text-base font-bold text-[#1C2434]">
                  {existingMyReview ? 'Update Your Store Review' : `Review ${shop.name}`}
                </h2>

                {reviewError && (
                  <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-[#B91C1C]">
                    {reviewError}
                  </p>
                )}

                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setRatingInput(val)}
                      aria-label={`Rate ${val} stars`}
                      className="rounded-lg p-1"
                    >
                      <Star
                        className={`h-6 w-6 ${
                          val <= ratingInput
                            ? 'fill-[#F59E0B] text-[#F59E0B]'
                            : 'text-[#E5E7EB]'
                        }`}
                      />
                    </button>
                  ))}
                </div>

                <textarea
                  rows={3}
                  required
                  minLength={3}
                  value={commentInput}
                  onChange={(e) => setCommentInput(e.target.value)}
                  placeholder="Share product freshness, accurate weights, or pickup speed..."
                  className="w-full rounded-[10px] border border-[#E5E7EB] px-3 py-2 text-sm focus:border-[#E85040] focus:outline-none"
                />

                <button
                  type="submit"
                  disabled={submittingReview}
                  className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-[10px] bg-[#E85040] px-4 text-sm font-semibold text-white hover:bg-[#C63D30] disabled:opacity-60"
                >
                  {submittingReview && <Loader2 className="h-4 w-4 animate-spin" />}
                  {existingMyReview ? 'Save Updated Review' : 'Submit Review'}
                </button>
              </form>
            )}
          </div>

          {/* Written Store Reviews */}
          <div className="space-y-3 lg:col-span-2">
            {storeReviews.length === 0 ? (
              <EmptyState
                icon={Star}
                title="No store reviews yet"
                description="Verified customers and partner organizations can rate this store."
              />
            ) : (
              storeReviews.map((rev) => (
                <div
                  key={rev.id}
                  className="rounded-2xl border border-[#E5E7EB] bg-white p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-[#1C2434]">{rev.reviewer_name}</span>
                      <StatusBadge
                        icon={CheckCircle2}
                        label={
                          rev.reviewer_role === 'food_bank' ? 'Verified Organization' : 'Verified Shopper'
                        }
                        tone="peach"
                      />
                    </div>
                    <span className="inline-flex items-center gap-1 text-sm font-bold text-[#1C2434]">
                      <Star className="h-4 w-4 fill-[#F59E0B] text-[#F59E0B]" />
                      {rev.rating}.0
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-[#687181]">{rev.comment}</p>
                  <p className="mt-2 text-xs text-[#687181]">
                    {new Date(rev.updated_at).toLocaleDateString('en-BD', { dateStyle: 'medium' })}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {activeTab === 'about' && (
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6">
          <h2 className="text-lg font-bold text-[#1C2434]">About {shop.name}</h2>
          <div className="mt-4 space-y-3 text-sm text-[#687181]">
            <p className="flex items-center gap-2.5">
              <MapPin className="h-4 w-4 text-[#E85040]" />
              <span>
                {shop.address}, {shop.area}
              </span>
            </p>
            <p className="flex items-center gap-2.5">
              <Phone className="h-4 w-4 text-[#E85040]" />
              <span>{shop.phone}</span>
            </p>
            <p>
              Participating FreshLoop partner offering near-expiry grocery discounts and community
              surplus donations.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
