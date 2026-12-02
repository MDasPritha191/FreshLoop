import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  HeartHandshake,
  Info,
  Loader2,
  MapPin,
  Package,
  Phone,
  ShieldAlert,
} from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../../context/useAuth'
import { supabase } from '../../lib/supabase'
import type {
  Category,
  DonationClaim,
  DonationOffer,
  InventoryBatch,
  Product,
  Shop,
} from '../../types/database'
import { formatBdt, formatProductSpec, getDaysUntilExpiry } from '../halkhata/halkhataUtils'

interface OfferDetailData {
  offer: DonationOffer
  product: Product
  category: Category | null
  batch: InventoryBatch
  shop: Shop
  fetchedAtMs: number
}

function unwrapOne<T>(val: T | T[] | null): T | null {
  if (!val) return null
  return Array.isArray(val) ? (val[0] ?? null) : val
}

/**
 * Dedicated product-style page for inspecting a single surplus donation offer
 * and submitting a donation pickup request.
 */
export function DonationOfferDetailView() {
  const { offerId } = useParams<{ offerId: string }>()
  const { foodBank } = useAuth()

  const [detail, setDetail] = useState<OfferDetailData | null>(null)
  const [loadedOfferId, setLoadedOfferId] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [quantity, setQuantity] = useState('1')
  const [pickupNote, setPickupNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [createdClaim, setCreatedClaim] = useState<DonationClaim | null>(null)

  const loadOffer = useCallback(async (id: string) => {
    const client = supabase
    if (!client) return

    const { data, error } = await client
      .from('donation_offers')
      .select(
        '*, product:products(*, category:categories(*)), batch:inventory_batches(*), shop:shops(*)',
      )
      .eq('id', id)
      .maybeSingle<
        DonationOffer & {
          product: (Product & { category: Category | Category[] | null }) | Product[] | null
          batch: InventoryBatch | InventoryBatch[] | null
          shop: Shop | Shop[] | null
        }
      >()

    if (error) {
      setLoadError(error.message)
      setDetail(null)
      setLoadedOfferId(id)
      return
    }

    if (!data) {
      setLoadError('Donation offer not found or no longer accessible.')
      setDetail(null)
      setLoadedOfferId(id)
      return
    }

    const rawProduct = unwrapOne(data.product) as
      | (Product & { category?: Category | Category[] | null })
      | null
    const batch = unwrapOne(data.batch)
    const shop = unwrapOne(data.shop)
    const category = rawProduct?.category ? unwrapOne(rawProduct.category) : null

    if (!rawProduct || !batch || !shop) {
      setLoadError('Offer details are incomplete.')
      setDetail(null)
      setLoadedOfferId(id)
      return
    }

    const remaining = Math.min(
      Number(batch.available_quantity),
      Math.max(Number(data.offered_quantity) - Number(data.claimed_quantity), 0),
    )

    setDetail({
      offer: data,
      product: rawProduct,
      category,
      batch,
      shop,
      fetchedAtMs: Date.now(),
    })
    setQuantity(remaining > 0 ? String(remaining) : '0')
    setLoadError(null)
    setLoadedOfferId(id)
  }, [])

  useEffect(() => {
    if (!offerId) return
    let active = true
    void Promise.resolve().then(async () => {
      if (!active) return
      await loadOffer(offerId)
    })
    return () => {
      active = false
    }
  }, [loadOffer, offerId])

  if (!foodBank || foodBank.verification_status !== 'verified') {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-amber-200 bg-white p-6 shadow-xs">
        <div className="flex items-center gap-2 text-amber-800">
          <ShieldAlert className="h-5 w-5" />
          <h1 className="text-lg font-bold text-slate-900">Verified Food Bank Required</h1>
        </div>
        <p className="mt-2 text-sm text-slate-600">
          Only admin-verified food bank organizations can view and request surplus donation offers.
        </p>
        <Link
          to="/redistribution"
          className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Redistribution Portal
        </Link>
      </div>
    )
  }

  const loading = Boolean(offerId && loadedOfferId !== offerId)

  if (loading) {
    return (
      <div className="flex min-h-[35vh] items-center justify-center text-sm text-slate-600">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-600" />
        Loading surplus offer details...
      </div>
    )
  }

  if (loadError || !detail) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-rose-200 bg-white p-6 shadow-xs">
        <p className="font-bold text-slate-900">Unable to load surplus offer</p>
        <p className="mt-1 text-sm text-rose-700">{loadError ?? 'Offer unavailable.'}</p>
        <Link
          to="/redistribution"
          className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Available Surplus
        </Link>
      </div>
    )
  }

  const { offer, product, category, batch, shop, fetchedAtMs } = detail
  const daysLeft = getDaysUntilExpiry(batch.expiry_date)
  const isExpired = batch.status === 'expired' || daysLeft < 0
  const deadlinePassed = new Date(offer.collection_deadline).getTime() <= fetchedAtMs
  const offerRemaining = Math.max(Number(offer.offered_quantity) - Number(offer.claimed_quantity), 0)
  const batchAvailable = Number(batch.available_quantity)
  const maxClaimable = Math.min(batchAvailable, offerRemaining)
  const isClaimable =
    offer.status === 'open' &&
    shop.status === 'active' &&
    batch.status === 'active' &&
    !isExpired &&
    !deadlinePassed &&
    maxClaimable > 0

  const handleSubmitRequest = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase || !isClaimable) return

    setSubmitError(null)
    const qtyNum = Number(quantity)
    if (!Number.isFinite(qtyNum) || qtyNum <= 0 || qtyNum > maxClaimable) {
      setSubmitError(`Quantity must be greater than 0 and at most ${maxClaimable} ${product.unit}.`)
      return
    }

    setSubmitting(true)
    try {
      const { data, error } = await supabase.rpc('request_donation_claim', {
        p_offer_id: offer.id,
        p_quantity: qtyNum,
        p_pickup_window_note: pickupNote.trim() || null,
      })

      if (error) {
        setSubmitError(error.message)
        return
      }

      setCreatedClaim(data as DonationClaim)
      await loadOffer(offer.id)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-6">
      <Link
        to="/redistribution"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Available Surplus
      </Link>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left 2 Columns: Product & Shop Details */}
        <div className="space-y-5 lg:col-span-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                {category?.name ?? 'Grocery'}
              </span>
              <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                {maxClaimable} {product.unit} open for donation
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
                <span className="text-slate-500">Available for Donation</span>
                <p className="mt-0.5 text-base font-bold text-slate-900">
                  {maxClaimable} {product.unit}
                </p>
                <p className="text-[11px] text-slate-500">
                  of {Number(offer.offered_quantity)} {product.unit} offered
                </p>
              </div>
              <div>
                <span className="text-slate-500">Est. Retail Value</span>
                <p className="mt-0.5 text-base font-bold text-slate-900">
                  {formatBdt(Number(offer.estimated_retail_value))}
                </p>
                <p className="text-[11px] text-slate-500">Free for verified food banks</p>
              </div>
              <div>
                <span className="text-slate-500">Expiry Reminder</span>
                <p className="mt-0.5 text-base font-bold text-slate-900">{batch.expiry_date}</p>
                <p className="text-[11px] text-amber-700">
                  {isExpired
                    ? 'Expired — locked'
                    : daysLeft === 0
                      ? 'Best before today'
                      : `${daysLeft} day(s) remaining`}
                </p>
              </div>
            </div>

            {batchAvailable < offerRemaining && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-900">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
                <span>
                  This shop shares stock from batch <strong>{batch.batch_code}</strong> across
                  marketplace/store sales. <strong>{batchAvailable} {product.unit}</strong>{' '}
                  currently remain unreserved in the shop&apos;s storage.
                </span>
              </div>
            )}

            <div className="mt-5 space-y-2 border-t border-slate-100 pt-5 text-sm text-slate-700">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                  Donor Shop &amp; Collection Details
                </h2>
                <Link
                  to={`/reviews?type=shop&shopId=${shop.id}`}
                  className="text-xs font-semibold text-emerald-700 hover:underline"
                >
                  View / Rate Shop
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
                  Collect by:{' '}
                  <strong>
                    {new Date(offer.collection_deadline).toLocaleString('en-BD', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </strong>
                </span>
              </p>
              {offer.pickup_instructions && (
                <p className="flex items-start gap-2 text-xs text-slate-600">
                  <Package className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                  <span>Instructions: {offer.pickup_instructions}</span>
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Dedicated Donation Request Form */}
        <div className="lg:col-span-1">
          <div className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-xs">
            <div className="flex items-center gap-2">
              <HeartHandshake className="h-5 w-5 text-emerald-700" />
              <h2 className="text-lg font-bold text-slate-900">Request Donation</h2>
            </div>

            {createdClaim ? (
              <div className="mt-4 space-y-4">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                  <div className="flex items-center gap-2 font-bold">
                    <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                    Request Submitted!
                  </div>
                  <p className="mt-1.5 text-xs">
                    Claim Code: <strong className="font-mono">{createdClaim.claim_code}</strong>
                  </p>
                  <p className="mt-1 text-xs">
                    Requested <strong>{Number(createdClaim.quantity)} {product.unit}</strong> of{' '}
                    {product.name}. Waiting for shopkeeper approval before stock is reserved.
                  </p>
                </div>

                <div className="flex flex-col gap-2">
                  <Link
                    to="/redistribution?tab=claims"
                    className="rounded-xl bg-emerald-600 px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-emerald-700"
                  >
                    View My Pickup Requests
                  </Link>
                  <Link
                    to="/redistribution"
                    className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-center text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Browse More Surplus
                  </Link>
                </div>
              </div>
            ) : !isClaimable ? (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                This surplus offer is no longer open for new requests (either fully claimed,
                expired, closed, or past its collection deadline).
              </div>
            ) : (
              <form onSubmit={handleSubmitRequest} className="mt-4 space-y-4">
                <p className="text-xs text-slate-600">
                  Requesting as <strong>{foodBank.organization_name}</strong>. You can request all{' '}
                  {maxClaimable} {product.unit} or just the portion you need—any unclaimed units
                  stay open for other food banks.
                </p>

                {submitError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800">
                    {submitError}
                  </div>
                )}

                <div>
                  <label htmlFor="reqQty" className="block text-xs font-medium text-slate-700">
                    Quantity Needed ({product.unit}, max {maxClaimable})
                  </label>
                  <div className="mt-1 flex overflow-hidden rounded-xl border border-slate-300 focus-within:border-emerald-600">
                    <input
                      id="reqQty"
                      type="number"
                      required
                      min="0.001"
                      max={maxClaimable}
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
                  <label htmlFor="reqNote" className="block text-xs font-medium text-slate-700">
                    Pickup Window / Volunteer Note (Optional)
                  </label>
                  <textarea
                    id="reqNote"
                    rows={3}
                    value={pickupNote}
                    onChange={(e) => setPickupNote(e.target.value)}
                    placeholder="e.g., Volunteer van can arrive at 5:30 PM today"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  Submit Donation Request
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
