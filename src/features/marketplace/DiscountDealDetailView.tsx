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
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../../context/useAuth'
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
 * Dedicated e-market style product detail page for inspecting a single
 * discounted item, reviewing shop trust ratings, and reserving for pickup.
 */
export function DiscountDealDetailView() {
  const { listingId } = useParams<{ listingId: string }>()
  const { user, profile } = useAuth()

  const [detail, setDetail] = useState<DealDetailData | null>(null)
  const [loadedListingId, setLoadedListingId] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [quantity, setQuantity] = useState('1')
  const [pickupNote, setPickupNote] = useState('')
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

    const remaining = Math.min(
      Number(batch.available_quantity),
      Math.max(Number(data.listed_quantity) - Number(data.claimed_quantity ?? 0), 0),
    )

    setDetail({
      listing: data,
      product: rawProduct,
      category,
      batch,
      shop,
      shopReviews: (revData as Review[] | null) ?? [],
      fetchedAtMs: Date.now(),
    })
    setQuantity(remaining >= 1 ? '1' : remaining > 0 ? String(remaining) : '0')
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
              Sign in with your FreshLoop customer account to inspect live stock and reserve this
              discount deal.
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

  const unitSavings = Math.max(
    Number(listing.original_unit_price) - Number(listing.discounted_unit_price),
    0,
  )
  const qtyNumeric = Number(quantity) || 0
  const totalPayable = qtyNumeric * Number(listing.discounted_unit_price)
  const totalSavings = qtyNumeric * unitSavings

  const avgShopRating =
    shopReviews.length > 0
      ? (shopReviews.reduce((sum, r) => sum + Number(r.rating), 0) / shopReviews.length).toFixed(1)
      : null

  const handleConfirmReserve = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase || !isReservable) return

    setSubmitError(null)
    const qtyNum = Number(quantity)
    if (!Number.isFinite(qtyNum) || qtyNum <= 0 || qtyNum > maxReservable) {
      setSubmitError(
        `Please enter a quantity greater than 0 and at most ${maxReservable} ${product.unit}.`,
      )
      return
    }

    setSubmitting(true)
    try {
      const { data, error } = await supabase.rpc('reserve_discount_order', {
        p_listing_id: listing.id,
        p_quantity: qtyNum,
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
  }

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
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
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
                <div className="mt-0.5 flex items-baseline gap-2">
                  <span className="text-xl font-bold text-emerald-700">
                    {formatBdt(Number(listing.discounted_unit_price))}
                  </span>
                  <span className="text-xs text-slate-400 line-through">
                    {formatBdt(Number(listing.original_unit_price))}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Save {formatBdt(unitSavings)} per {product.unit}
                </p>
              </div>

              <div>
                <span className="text-slate-500">Remaining Stock</span>
                <p className="mt-0.5 text-xl font-bold text-slate-900">
                  {maxReservable} {product.unit}
                </p>
                <p className="text-[11px] text-slate-500">
                  of {Number(listing.listed_quantity)} {product.unit} listed
                </p>
              </div>

              <div>
                <span className="text-slate-500">Expiry Reminder</span>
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
                    : 'No reviews yet — Be the first'}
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

          {/* Shop Trust Reviews Preview */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                Recent Community Reviews for {shop.name}
              </h2>
              <Link
                to={`/reviews?type=shop&shopId=${shop.id}`}
                className="text-xs font-semibold text-emerald-700 hover:underline"
              >
                {shopReviews.length > 0 ? 'See all / Write review' : 'Write a review'}
              </Link>
            </div>

            {shopReviews.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                No reviews for this shop yet. Verified customers and food banks can rate this shop
                after pickup.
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

        {/* Right Column: Dedicated Deal Reservation Form */}
        <div className="lg:col-span-1">
          <div className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-xs">
            <div className="flex items-center gap-2">
              <ShoppingBag className="h-5 w-5 text-emerald-700" />
              <h2 className="text-lg font-bold text-slate-900">Reserve This Deal</h2>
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
                      {Number(createdOrder.quantity)} {product.unit}
                    </strong>{' '}
                    of {product.name}. Pay{' '}
                    <strong>{formatBdt(Number(createdOrder.total_amount))}</strong> at shop pickup.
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
                Customer accounts can place marketplace deal reservations.
              </div>
            ) : !isReservable ? (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                This discount deal is no longer open for new reservations (sold out, expired,
                paused, or past pickup deadline).
              </div>
            ) : (
              <form onSubmit={handleConfirmReserve} className="mt-4 space-y-4">
                <p className="text-xs text-slate-600">
                  Booking as <strong>{profile?.full_name || profile?.email}</strong>. Reserve now to
                  hold stock and pay in cash/bKash directly at <strong>{shop.name}</strong>.
                </p>

                {submitError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800">
                    {submitError}
                  </div>
                )}

                <div>
                  <label htmlFor="dealQty" className="block text-xs font-medium text-slate-700">
                    Quantity ({product.unit}, max {maxReservable})
                  </label>
                  <div className="mt-1 flex overflow-hidden rounded-xl border border-slate-300 focus-within:border-emerald-600">
                    <input
                      id="dealQty"
                      type="number"
                      required
                      min="0.001"
                      max={maxReservable}
                      step="0.001"
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm focus:outline-none"
                    />
                    <span className="flex items-center border-l border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700">
                      {product.unit}
                    </span>
                  </div>
                </div>

                <div>
                  <label htmlFor="dealNote" className="block text-xs font-medium text-slate-700">
                    Pickup Note (Optional)
                  </label>
                  <textarea
                    id="dealNote"
                    rows={3}
                    value={pickupNote}
                    onChange={(e) => setPickupNote(e.target.value)}
                    placeholder="e.g., Will arrive around 6:30 PM today"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div className="rounded-xl bg-slate-50 p-3.5">
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span>Total Payable at Pickup</span>
                    <span className="font-semibold text-emerald-700">
                      Save {formatBdt(totalSavings)}
                    </span>
                  </div>
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {formatBdt(totalPayable)}
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  Confirm Reservation
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
