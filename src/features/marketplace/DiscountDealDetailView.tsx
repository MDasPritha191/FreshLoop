import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Info,
  MapPin,
  Package,
  Phone,
  ShieldAlert,
  Star,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ProductCard } from '../../components/marketplace/ProductCard'
import { EmptyState } from '../../components/ui/EmptyState'
import { ProductGridSkeleton } from '../../components/ui/LoadingSkeleton'
import { ProductVisual } from '../../components/ui/ProductVisual'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { useAuth } from '../../context/useAuth'
import { useCart } from '../../context/useCart'
import { useToast } from '../../context/useToast'
import { supabase } from '../../lib/supabase'
import type {
  Category,
  DiscountListing,
  DiscountOrder,
  InventoryBatch,
  Product,
  Review,
  Shop,
} from '../../types/database'
import { formatBdt, formatProductSpec, getDaysUntilExpiry } from '../halkhata/halkhataUtils'
import { MeasurementPurchaseSelector } from './MeasurementPurchaseSelector'
import {
  filterLiveDeals,
  getDealRemainingUnits,
  loadDiscoverySnapshot,
  unwrapOne,
  type MarketplaceListingRow,
} from './marketplaceData'
import { formatMeasurementFromUnits } from './weightPricingUtils'

interface DealDetailData {
  listing: DiscountListing
  product: Product
  category: Category | null
  batch: InventoryBatch
  shop: Shop
  shopReviews: Review[]
  relatedDeals: MarketplaceListingRow[]
  fetchedAtMs: number
}

/**
 * Redesigned Product Details page (Section 8) with 2-column desktop layout,
 * unified Weight/Volume/Quantity/Amount selector, Add to Cart, immediate Reserve Now,
 * store/product reviews, and related products.
 */
export function DiscountDealDetailView() {
  const { listingId } = useParams<{ listingId: string }>()
  const { user, profile } = useAuth()
  const { items: basketItems, upsertItem, openCart } = useCart()
  const { showToast } = useToast()

  const [detail, setDetail] = useState<DealDetailData | null>(null)
  const [loadedListingId, setLoadedListingId] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [createdOrder, setCreatedOrder] = useState<DiscountOrder | null>(null)

  const loadDeal = useCallback(async (id: string) => {
    const client = supabase
    if (!client) return

    const { data, error } = await client
      .from('discount_listings')
      .select(
        '*, product:products(*, category:categories(*)), batch:inventory_batches(*), shop:shops(*)',
      )
      .eq('id', id)
      .maybeSingle<
        DiscountListing & {
          product: (Product & { category: Category | Category[] | null }) | Product[] | null
          batch: InventoryBatch | InventoryBatch[] | null
          shop: Shop | Shop[] | null
        }
      >()

    if (error) {
      setLoadError(error.message)
      setDetail(null)
      setLoadedListingId(id)
      return
    }

    if (!data) {
      setLoadError('This product listing is unavailable.')
      setDetail(null)
      setLoadedListingId(id)
      return
    }

    const rawProduct = unwrapOne(data.product) as
      | (Product & { category?: Category | Category[] | null })
      | null
    const batch = unwrapOne(data.batch)
    const shop = unwrapOne(data.shop)
    const category = rawProduct?.category ? unwrapOne(rawProduct.category) : null

    if (!rawProduct || !batch || !shop) {
      setLoadError('Product details are incomplete.')
      setDetail(null)
      setLoadedListingId(id)
      return
    }

    const [revRes, snap] = await Promise.all([
      client
        .from('reviews')
        .select('*')
        .eq('target_type', 'shop')
        .eq('target_shop_id', shop.id)
        .order('updated_at', { ascending: false }),
      loadDiscoverySnapshot({ includeDonations: false }),
    ])

    const relatedDeals = filterLiveDeals(snap.listings, snap.fetchedAtMs)
      .filter(
        (d) =>
          d.id !== id &&
          (d.shop_id === shop.id || d.product?.category_id === rawProduct.category_id),
      )
      .slice(0, 4)

    setDetail({
      listing: data,
      product: rawProduct,
      category,
      batch,
      shop,
      shopReviews: (revRes.data as Review[] | null) ?? [],
      relatedDeals,
      fetchedAtMs: Date.now(),
    })
    setLoadError(null)
    setLoadedListingId(id)
  }, [])

  useEffect(() => {
    if (!listingId) return
    let active = true
    void Promise.resolve().then(async () => {
      if (active) await loadDeal(listingId)
    })
    return () => {
      active = false
    }
  }, [listingId, loadDeal])

  const loading = Boolean(listingId && loadedListingId !== listingId)

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-5 w-40 animate-pulse rounded bg-slate-100" />
        <ProductGridSkeleton count={2} />
      </div>
    )
  }

  if (loadError || !detail) {
    return (
      <EmptyState
        icon={ShieldAlert}
        title="Product Unavailable"
        description={loadError ?? 'This listing could not be found.'}
        actionLabel="Back to Explore"
        actionTo="/marketplace"
      />
    )
  }

  const { listing, product, category, batch, shop, shopReviews, relatedDeals, fetchedAtMs } = detail
  const daysLeft = getDaysUntilExpiry(batch.expiry_date)
  const isExpired = batch.status === 'expired' || daysLeft < 0
  const deadlinePassed = new Date(listing.pickup_deadline).getTime() <= fetchedAtMs
  const listingRemaining = Math.max(
    Number(listing.listed_quantity) - Number(listing.claimed_quantity ?? 0),
    0,
  )
  const batchAvailable = Number(batch.available_quantity)
  const maxReservable = Math.min(batchAvailable, listingRemaining)
  const isReservable =
    listing.status === 'active' &&
    shop.status === 'active' &&
    batch.status === 'active' &&
    !isExpired &&
    !deadlinePassed &&
    maxReservable > 0

  const canPurchase = !profile || profile.role === 'customer'
  const inBasket = basketItems.find((i) => i.listingId === listing.id)
  const unitSavings = Math.max(
    Number(listing.original_unit_price) - Number(listing.discounted_unit_price),
    0,
  )
  const avgShopRating =
    shopReviews.length > 0
      ? Number(
          (shopReviews.reduce((sum, r) => sum + Number(r.rating), 0) / shopReviews.length).toFixed(
            1,
          ),
        )
      : null

  return (
    <div className="space-y-8 pb-6">
      <Link
        to="/marketplace"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#687181] hover:text-[#1C2434]"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Marketplace
      </Link>

      {/* Top 2-Column Section */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Column: Large Visual */}
        <div className="lg:col-span-5">
          <div className="relative overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white">
            <ProductVisual
              productName={product.name}
              categoryName={category?.name}
              size="lg"
              className="aspect-[4/3] w-full"
            />
            {Number(listing.discount_percent) > 0 && (
              <span className="absolute top-3.5 left-3.5 rounded-lg bg-[#E85040] px-3 py-1 text-xs font-bold text-white">
                -{Math.round(Number(listing.discount_percent))}% OFF
              </span>
            )}
          </div>
        </div>

        {/* Right Column: Name, Store, Pricing, Stock & Purchasing Controls */}
        <div className="space-y-5 lg:col-span-7">
          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge label={category?.name ?? 'Grocery'} tone="neutral" />
              <StatusBadge
                icon={Clock}
                label={
                  isExpired
                    ? 'Expired'
                    : daysLeft === 0
                      ? 'Expires today'
                      : `Expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`
                }
                tone={isExpired ? 'danger' : daysLeft <= 2 ? 'warning' : 'peach'}
              />
            </div>

            <h1 className="mt-3 text-2xl font-bold tracking-tight text-[#1C2434] sm:text-3xl">
              {product.name}
            </h1>

            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-[#687181]">
              <Link
                to={`/stores/${shop.id}`}
                className="font-semibold text-[#1C2434] hover:text-[#E85040] hover:underline"
              >
                {shop.name}
              </Link>
              <span>· {shop.area}</span>
              {avgShopRating !== null && (
                <Link
                  to={`/stores/${shop.id}?tab=reviews`}
                  className="inline-flex items-center gap-1 rounded-full bg-[#F8F9FC] px-2.5 py-0.5 text-xs font-semibold text-[#1C2434]"
                >
                  <Star className="h-3.5 w-3.5 fill-[#F59E0B] text-[#F59E0B]" />
                  {avgShopRating.toFixed(1)} ({shopReviews.length})
                </Link>
              )}
            </div>

            {/* Price & Stock Strip */}
            <div className="mt-5 flex flex-wrap items-end justify-between gap-4 border-y border-[#E5E7EB] py-4">
              <div>
                <div className="flex items-baseline gap-2.5 tabular-nums">
                  <span className="text-3xl font-bold text-[#1C2434]">
                    {formatBdt(Number(listing.discounted_unit_price))}
                  </span>
                  <span className="text-base text-[#687181] line-through">
                    {formatBdt(Number(listing.original_unit_price))}
                  </span>
                  <span className="text-sm text-[#687181]">/ {product.unit}</span>
                </div>
                {unitSavings > 0 && (
                  <p className="mt-0.5 text-xs font-semibold text-[#E85040]">
                    Save {formatBdt(unitSavings)} per {product.unit}
                  </p>
                )}
              </div>

              <div className="text-left sm:text-right">
                <p className="text-xs text-[#687181]">Available Stock</p>
                <p className="text-sm font-bold text-[#1C2434] tabular-nums">
                  {formatMeasurementFromUnits(maxReservable, product)}
                </p>
              </div>
            </div>

            {batchAvailable < listingRemaining && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#E5E7EB] bg-[#F8F9FC] p-3 text-xs text-[#687181]">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#E85040]" />
                <span>
                  Shared store inventory: <strong>{formatMeasurementFromUnits(batchAvailable, product)}</strong>{' '}
                  currently remain unreserved.
                </span>
              </div>
            )}

            {/* Purchasing Controls */}
            <div className="mt-5">
              {createdOrder ? (
                <div className="space-y-4">
                  <div className="rounded-xl border border-[#E85040]/25 bg-[#FDECE7] p-4 text-sm text-[#1C2434]">
                    <div className="flex items-center gap-2 font-bold text-[#C63D30]">
                      <CheckCircle2 className="h-4 w-4" />
                      Order Confirmed!
                    </div>
                    <p className="mt-1.5 text-xs">
                      Order ID: <strong className="font-mono">{createdOrder.order_code}</strong> ·{' '}
                      <strong>{formatMeasurementFromUnits(Number(createdOrder.quantity), product)}</strong> ·{' '}
                      Total: <strong>{formatBdt(Number(createdOrder.total_amount))}</strong>
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2.5">
                    <Link
                      to="/orders"
                      className="rounded-[10px] bg-[#E85040] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#C63D30]"
                    >
                      View My Orders
                    </Link>
                    <Link
                      to="/marketplace"
                      className="rounded-[10px] border border-[#E5E7EB] bg-white px-4 py-2.5 text-sm font-semibold text-[#1C2434] hover:bg-[#F8F9FC]"
                    >
                      Continue Exploring
                    </Link>
                  </div>
                </div>
              ) : !canPurchase ? (
                <div className="rounded-xl border border-[#E5E7EB] bg-[#F8F9FC] p-4 text-xs text-[#687181]">
                  You are signed in as a <strong>{profile?.role.replace('_', ' ')}</strong>. Only
                  Customer accounts can purchase discounted items.
                </div>
              ) : !isReservable ? (
                <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-medium text-[#B91C1C]">
                  This product is no longer available for purchase.
                </div>
              ) : (
                <div className="space-y-3">
                  {submitError && (
                    <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#B91C1C]">
                      {submitError}
                    </div>
                  )}

                  <MeasurementPurchaseSelector
                    product={product}
                    discountedUnitPrice={Number(listing.discounted_unit_price)}
                    originalUnitPrice={Number(listing.original_unit_price)}
                    maxAvailableUnits={maxReservable}
                    initialMode={inBasket?.inputMode}
                    initialRawValue={inBasket?.rawInput}
                    submitting={submitting}
                    submitLabel={inBasket ? 'Update Cart' : 'Add to Cart'}
                    secondarySubmitLabel={user ? 'Reserve Now' : undefined}
                    onSubmitSelection={(calc, mode, rawInput) => {
                      upsertItem({
                        listingId: listing.id,
                        shopId: shop.id,
                        shopName: shop.name,
                        shopArea: shop.area,
                        productName: product.name,
                        productSpec: formatProductSpec(product),
                        categoryName: category?.name,
                        unit: product.unit,
                        packageSize: Number(product.package_size ?? 1),
                        packageUnit: product.package_unit,
                        discountedUnitPrice: Number(listing.discounted_unit_price),
                        originalUnitPrice: Number(listing.original_unit_price),
                        maxAvailableUnits: maxReservable,
                        pickupDeadline: listing.pickup_deadline,
                        inputMode: mode,
                        rawInput,
                        quantityUnits: calc.quantityUnits,
                        grams: calc.grams,
                        totalPrice: calc.totalPrice,
                        originalTotalPrice: calc.originalTotalPrice,
                        savingsAmount: calc.savingsAmount,
                      })
                      showToast({
                        title: 'Product added to cart',
                        description: `${product.name} · ${calc.measurementLabel} (${formatBdt(calc.totalPrice)})`,
                        variant: 'coral',
                      })
                      openCart()
                    }}
                    onSecondarySubmit={async (calc) => {
                      if (!supabase || !user) return
                      setSubmitError(null)
                      setSubmitting(true)
                      try {
                        const { data, error } = await supabase.rpc('reserve_discount_order', {
                          p_listing_id: listing.id,
                          p_quantity: calc.quantityUnits,
                          p_customer_note: null,
                        })
                        if (error) {
                          setSubmitError(error.message)
                          return
                        }
                        setCreatedOrder(data as DiscountOrder)
                        showToast({
                          title: 'Order confirmed',
                          description: `Order ${(data as DiscountOrder).order_code} reserved for pickup.`,
                          variant: 'coral',
                        })
                        await loadDeal(listing.id)
                      } finally {
                        setSubmitting(false)
                      }
                    }}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Lower Details: Product Info, Pickup Details & Reviews */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 sm:p-6">
          <h2 className="text-lg font-bold text-[#1C2434]">Product &amp; Store Details</h2>
          <div className="mt-4 space-y-3 text-sm text-[#687181]">
            <p className="flex items-start gap-2.5">
              <Package className="mt-0.5 h-4 w-4 shrink-0 text-[#E85040]" />
              <span>
                Pack specification: <strong className="text-[#1C2434]">{formatProductSpec(product)}</strong> ·
                Batch <span className="font-mono text-xs">{batch.batch_code}</span> · Expires{' '}
                <strong className="text-[#1C2434]">{batch.expiry_date}</strong>
              </span>
            </p>
            <p className="flex items-start gap-2.5">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#E85040]" />
              <span>
                <strong className="text-[#1C2434]">{shop.name}</strong> — {shop.address}, {shop.area}
              </span>
            </p>
            <p className="flex items-center gap-2.5">
              <Phone className="h-4 w-4 shrink-0 text-[#E85040]" />
              <span>{shop.phone}</span>
            </p>
            <p className="flex items-center gap-2.5">
              <Clock className="h-4 w-4 shrink-0 text-[#F59E0B]" />
              <span>
                Collect before:{' '}
                <strong className="text-[#1C2434]">
                  {new Date(listing.pickup_deadline).toLocaleString('en-BD', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </strong>
              </span>
            </p>
            {listing.pickup_instructions && (
              <p className="rounded-xl bg-[#F8F9FC] p-3 text-xs text-[#1C2434]">
                Pickup note: {listing.pickup_instructions}
              </p>
            )}
          </div>
        </div>

        {/* Store Reviews */}
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-[#1C2434]">Store Reviews</h2>
            <Link
              to={`/stores/${shop.id}?tab=reviews`}
              className="text-xs font-semibold text-[#E85040] hover:underline"
            >
              See all / Write review →
            </Link>
          </div>

          {shopReviews.length === 0 ? (
            <p className="mt-4 text-sm text-[#687181]">
              No reviews for {shop.name} yet.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {shopReviews.slice(0, 3).map((rev) => (
                <div key={rev.id} className="rounded-xl border border-[#E5E7EB] bg-[#F8F9FC] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#1C2434]">
                      {rev.reviewer_name}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-[#1C2434]">
                      <Star className="h-3.5 w-3.5 fill-[#F59E0B] text-[#F59E0B]" />
                      {rev.rating}.0
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#687181]">{rev.comment}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Related Products */}
      {relatedDeals.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xl font-bold text-[#1C2434]">Related Products</h2>
          <div className="grid grid-cols-2 gap-3.5 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
            {relatedDeals.map((rel) => (
              <ProductCard
                key={rel.id}
                item={{
                  id: rel.id,
                  productName: rel.product?.name ?? 'Product',
                  unit: rel.product?.unit ?? 'unit',
                  packageSize: Number(rel.product?.package_size ?? 1),
                  packageUnit: rel.product?.package_unit ?? rel.product?.unit ?? 'unit',
                  shopId: rel.shop?.id ?? rel.shop_id,
                  shopName: rel.shop?.name ?? 'Store',
                  expiryDate: rel.batch?.expiry_date ?? '',
                  discountedPrice: Number(rel.discounted_unit_price),
                  originalPrice: Number(rel.original_unit_price),
                  discountPercent: Number(rel.discount_percent),
                  availableQuantity: getDealRemainingUnits(rel),
                  mode: 'sale',
                  to: `/marketplace/deal/${rel.id}`,
                }}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
