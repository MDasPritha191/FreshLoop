import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Info,
  Loader2,
  MapPin,
  Package,
  Phone,
  ShoppingBag,
  Star,
  Tag,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../../context/useAuth'
import { useCart } from '../../context/useCart'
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
import { WeightAmountSelector } from './WeightAmountSelector'
import { formatGrams, getGramsPerUnit } from './weightPricingUtils'

interface DealDetailData {
  listing: DiscountListing
  product: Product
  category: Category | null
  batch: InventoryBatch
  shop: Shop
  shopReviews: Review[]
  fetchedAtMs: number
}

function unwrapOne<T>(val: T | T[] | null): T | null {
  if (!val) return null
  return Array.isArray(val) ? (val[0] ?? null) : val
}

/**
 * Dedicated product detail page with dual Weight (g) / Amount (৳) purchase calculator,
 * shop trust reviews, Add to Basket, and immediate Reserve Now support.
 */
export function DiscountDealDetailView() {
  const { listingId } = useParams<{ listingId: string }>()
  const { user, profile } = useAuth()
  const { items: basketItems, upsertItem } = useCart()

  const [detail, setDetail] = useState<DealDetailData | null>(null)
  const [loadedListingId, setLoadedListingId] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [pickupNote, setPickupNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [basketFeedback, setBasketFeedback] = useState<string | null>(null)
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
      setLoadError('Discount deal not found or no longer accessible.')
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
      setLoadError('Deal details are incomplete.')
      setDetail(null)
      setLoadedListingId(id)
      return
    }

    const { data: revData } = await client
      .from('reviews')
      .select('*')
      .eq('target_type', 'shop')
      .eq('target_shop_id', shop.id)
      .order('updated_at', { ascending: false })

    setDetail({
      listing: data,
      product: rawProduct,
      category,
      batch,
      shop,
      shopReviews: (revData as Review[] | null) ?? [],
      fetchedAtMs: Date.now(),
    })
    setLoadError(null)
    setLoadedListingId(id)
  }, [])

  useEffect(() => {
    if (!listingId) return
    let active = true
    void Promise.resolve().then(async () => {
      if (!active) return
      await loadDeal(listingId)
    })
    return () => {
      active = false
    }
  }, [listingId, loadDeal])

  if (!user) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <ShoppingBag className="h-6 w-6" />
          </span>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Sign In to View &amp; Reserve Deal</h1>
            <p className="text-sm text-slate-600">
              Sign in with your FreshLoop customer account to choose exact weight or amount and
              reserve this deal.
            </p>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            to="/auth"
            className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Sign In / Create Account
          </Link>
          <Link
            to="/marketplace"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Marketplace
          </Link>
        </div>
      </div>
    )
  }

  const loading = Boolean(listingId && loadedListingId !== listingId)

  if (loading) {
    return (
      <div className="flex min-h-[35vh] items-center justify-center text-sm text-slate-600">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-600" />
        Loading deal details...
      </div>
    )
  }

  if (loadError || !detail) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-rose-200 bg-white p-6 shadow-xs">
        <p className="font-bold text-slate-900">Unable to load deal details</p>
        <p className="mt-1 text-sm text-rose-700">{loadError ?? 'Deal unavailable.'}</p>
        <Link
          to="/marketplace"
          className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Discount Marketplace
        </Link>
      </div>
    )
  }

  const { listing, product, category, batch, shop, shopReviews, fetchedAtMs } = detail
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

  const gramsPerUnit = getGramsPerUnit(product)
  const maxAvailableGrams =
    gramsPerUnit !== null ? Math.floor(maxReservable * gramsPerUnit) : null
  const inBasket = basketItems.find((i) => i.listingId === listing.id)

  const unitSavings = Math.max(
    Number(listing.original_unit_price) - Number(listing.discounted_unit_price),
    0,
  )

  const avgShopRating =
    shopReviews.length > 0
      ? (shopReviews.reduce((sum, r) => sum + Number(r.rating), 0) / shopReviews.length).toFixed(1)
      : null

  return (
    <div className="space-y-6">
      <Link
        to="/marketplace"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Discount Marketplace
      </Link>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left 2 Columns: Product, Price, Shop Trust & Pickup Details */}
        <div className="space-y-5 lg:col-span-2">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                {category?.name ?? 'Grocery'}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                <Tag className="h-3.5 w-3.5" />
                {Number(listing.discount_percent)}% OFF
              </span>
              <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-600">
                Batch {batch.batch_code}
              </span>
            </div>

            <h1 className="mt-4 text-2xl font-bold text-slate-900 sm:text-3xl">{product.name}</h1>
            <p className="mt-1 text-sm font-semibold text-emerald-700">
              {formatProductSpec(product)}
            </p>

            <div className="mt-5 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-3">
              <div>
                <span className="text-slate-500">Discounted Price</span>
                <div className="mt-0.5 flex items-baseline gap-2 tabular-nums">
                  <span className="text-xl font-bold text-emerald-700">
                    {formatBdt(Number(listing.discounted_unit_price))}
                  </span>
                  <span className="text-xs text-slate-400 line-through">
                    {formatBdt(Number(listing.original_unit_price))}
                  </span>
                  <span className="text-xs text-slate-500">/ {product.unit}</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Save {formatBdt(unitSavings)} per {product.unit}
                </p>
              </div>

              <div>
                <span className="text-slate-500">Remaining Stock</span>
                <p className="mt-0.5 text-xl font-bold text-slate-900 tabular-nums">
                  {maxAvailableGrams !== null
                    ? formatGrams(maxAvailableGrams)
                    : `${maxReservable} ${product.unit}`}
                </p>
                <p className="text-[11px] text-slate-500">
                  of {Number(listing.listed_quantity)} {product.unit} listed
                </p>
              </div>

              <div>
                <span className="text-slate-500">Expiry Date</span>
                <p className="mt-0.5 text-lg font-bold text-slate-900">{batch.expiry_date}</p>
                <p className="text-[11px] font-medium text-amber-700">
                  {isExpired
                    ? 'Expired — locked'
                    : daysLeft === 0
                      ? 'Best before today'
                      : `${daysLeft} day(s) remaining`}
                </p>
              </div>
            </div>

            {batchAvailable < listingRemaining && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-900">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
                <span>
                  This shop shares stock from batch <strong>{batch.batch_code}</strong> across
                  store sales &amp; donations.{' '}
                  <strong>
                    {batchAvailable} {product.unit}
                  </strong>{' '}
                  currently remain unreserved in storage.
                </span>
              </div>
            )}

            <div className="mt-5 space-y-2.5 border-t border-slate-100 pt-5 text-sm text-slate-700">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                  Seller Shop &amp; Pickup Details
                </h2>
                <Link
                  to={`/reviews?type=shop&shopId=${shop.id}`}
                  className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                >
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                  {avgShopRating
                    ? `${avgShopRating} (${shopReviews.length} review${shopReviews.length > 1 ? 's' : ''})`
                    : 'No reviews yet — Rate shop'}
                </Link>
              </div>

              <p className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                <span>
                  <strong>{shop.name}</strong> — {shop.address}, {shop.area}
                </span>
              </p>
              <p className="flex items-center gap-2">
                <Phone className="h-4 w-4 shrink-0 text-emerald-700" />
                <span>{shop.phone}</span>
              </p>
              <p className="flex items-center gap-2">
                <Clock className="h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  Reserve &amp; pick up by:{' '}
                  <strong>
                    {new Date(listing.pickup_deadline).toLocaleString('en-BD', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </strong>
                </span>
              </p>
              {listing.pickup_instructions && (
                <p className="flex items-start gap-2 text-xs text-slate-600">
                  <Package className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                  <span>Instructions: {listing.pickup_instructions}</span>
                </p>
              )}
            </div>
          </div>

          {/* Shop Reviews Preview */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">Reviews for {shop.name}</h2>
              <Link
                to={`/reviews?type=shop&shopId=${shop.id}`}
                className="text-xs font-semibold text-emerald-700 hover:underline"
              >
                {shopReviews.length > 0 ? 'See all / Write review' : 'Write a review'}
              </Link>
            </div>

            {shopReviews.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                No reviews yet. Customers and verified food banks can rate this shop after pickup.
              </p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {shopReviews.slice(0, 3).map((rev) => (
                  <div key={rev.id} className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-800">
                        {rev.reviewer_name}{' '}
                        <span className="font-normal text-slate-500">
                          ({rev.reviewer_role === 'food_bank' ? 'Verified Food Bank' : 'Customer'})
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700">
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                        {rev.rating}/5
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-700">{rev.comment}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Dual Weight/Amount Purchase Box */}
        <div className="lg:col-span-1">
          <div className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-xs lg:sticky lg:top-20">
            <div className="flex items-center gap-2">
              <ShoppingBag className="h-5 w-5 text-emerald-700" />
              <h2 className="text-lg font-bold text-slate-900">Select Weight or Amount</h2>
            </div>

            {createdOrder ? (
              <div className="mt-4 space-y-4">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                  <div className="flex items-center gap-2 font-bold">
                    <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                    Deal Reserved!
                  </div>
                  <p className="mt-1.5 text-xs">
                    Order Code: <strong className="font-mono">{createdOrder.order_code}</strong>
                  </p>
                  <p className="mt-1 text-xs">
                    Reserved{' '}
                    <strong>
                      {gramsPerUnit !== null
                        ? formatGrams(Number(createdOrder.quantity) * gramsPerUnit)
                        : `${Number(createdOrder.quantity)} ${product.unit}`}
                    </strong>{' '}
                    of {product.name}. Pay{' '}
                    <strong>{formatBdt(Number(createdOrder.total_amount))}</strong> at pickup.
                  </p>
                </div>

                <div className="flex flex-col gap-2">
                  <Link
                    to="/marketplace?tab=reservations"
                    className="rounded-xl bg-emerald-600 px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-emerald-700"
                  >
                    View My Reservations
                  </Link>
                  <Link
                    to="/marketplace"
                    className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-center text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Browse More Deals
                  </Link>
                </div>
              </div>
            ) : profile && profile.role !== 'customer' ? (
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
                You are signed in as a <strong>{profile.role.replace('_', ' ')}</strong>. Only
                Customer accounts can reserve marketplace items.
              </div>
            ) : !isReservable ? (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                This discount deal is no longer open for new reservations.
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                {submitError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800">
                    {submitError}
                  </div>
                )}

                {basketFeedback && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-900">
                    <span>{basketFeedback}</span>
                    <Link
                      to="/marketplace?view=basket"
                      className="font-bold text-emerald-800 underline"
                    >
                      Open Basket
                    </Link>
                  </div>
                )}

                <div>
                  <label htmlFor="dealNote" className="block text-xs font-medium text-slate-700">
                    Pickup Note (Optional, for instant reserve)
                  </label>
                  <input
                    id="dealNote"
                    type="text"
                    value={pickupNote}
                    onChange={(e) => setPickupNote(e.target.value)}
                    placeholder="e.g., Will arrive at 6:30 PM"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <WeightAmountSelector
                  product={product}
                  discountedUnitPrice={Number(listing.discounted_unit_price)}
                  originalUnitPrice={Number(listing.original_unit_price)}
                  maxAvailableUnits={maxReservable}
                  initialMode={inBasket?.inputMode}
                  initialRawValue={inBasket?.rawInput}
                  submitting={submitting}
                  submitLabel={inBasket ? 'Update Basket' : 'Add to Basket'}
                  secondarySubmitLabel="Reserve Now"
                  onSubmitSelection={(calc, mode, rawInput) => {
                    upsertItem({
                      listingId: listing.id,
                      shopId: shop.id,
                      shopName: shop.name,
                      shopArea: shop.area,
                      productName: product.name,
                      productSpec: formatProductSpec(product),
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
                    setSubmitError(null)
                    setBasketFeedback(
                      `${inBasket ? 'Updated' : 'Added'} ${
                        calc.grams !== null
                          ? formatGrams(calc.grams)
                          : `${calc.quantityUnits} ${product.unit}`
                      } (${formatBdt(calc.totalPrice)}) in your basket.`,
                    )
                  }}
                  onSecondarySubmit={async (calc) => {
                    if (!supabase) return
                    setSubmitError(null)
                    setBasketFeedback(null)
                    setSubmitting(true)
                    try {
                      const { data, error } = await supabase.rpc('reserve_discount_order', {
                        p_listing_id: listing.id,
                        p_quantity: calc.quantityUnits,
                        p_customer_note: pickupNote.trim() || null,
                      })
                      if (error) {
                        setSubmitError(error.message)
                        return
                      }
                      setCreatedOrder(data as DiscountOrder)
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
  )
}
