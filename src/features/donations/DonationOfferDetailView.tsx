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
  DonationClaim,
  DonationOffer,
  InventoryBatch,
  Product,
  Shop,
} from '../../types/database'
import { formatProductSpec, getDaysUntilExpiry } from '../halkhata/halkhataUtils'
import { unwrapOne } from '../marketplace/marketplaceData'
import {
  classifyProductMeasurement,
  formatMeasurementFromUnits,
  roundTo3,
} from '../marketplace/weightPricingUtils'

interface OfferDetailData {
  offer: DonationOffer
  product: Product
  category: Category | null
  batch: InventoryBatch
  shop: Shop
  fetchedAtMs: number
}

/**
 * Simplified 4-step Donation Claim detail page (Section 16.5):
 * Open -> Select weight/volume/quantity -> Review (clearly FREE / No payment required) -> Confirm Claim.
 */
export function DonationOfferDetailView() {
  const { offerId } = useParams<{ offerId: string }>()
  const { foodBank } = useAuth()
  const { upsertDonationItem, openCart } = useCart()
  const { showToast } = useToast()

  const [detail, setDetail] = useState<OfferDetailData | null>(null)
  const [loadedOfferId, setLoadedOfferId] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [selectedUnitInput, setSelectedUnitInput] = useState('')
  const [displayUnit, setDisplayUnit] = useState('')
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
      setLoadError('Donation offer not found or unavailable.')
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

    const mProfile = classifyProductMeasurement(rawProduct)
    setDisplayUnit(rawProduct.unit)
    setSelectedUnitInput(remaining > 0 ? String(remaining) : '0')
    if (mProfile.kind === 'weight' && mProfile.basePerUnit && rawProduct.unit === 'kg') {
      setDisplayUnit('kg')
    }

    setDetail({
      offer: data,
      product: rawProduct,
      category,
      batch,
      shop,
      fetchedAtMs: Date.now(),
    })
    setLoadError(null)
    setLoadedOfferId(id)
  }, [])

  useEffect(() => {
    if (!offerId) return
    let active = true
    void Promise.resolve().then(async () => {
      if (active) await loadOffer(offerId)
    })
    return () => {
      active = false
    }
  }, [loadOffer, offerId])

  if (!foodBank || foodBank.verification_status !== 'verified') {
    return (
      <EmptyState
        icon={ShieldAlert}
        title="Verified Organization Required"
        description="Only admin-verified organizations can inspect and claim surplus donations."
        actionLabel="Back to Donations"
        actionTo="/redistribution"
      />
    )
  }

  const loading = Boolean(offerId && loadedOfferId !== offerId)

  if (loading) {
    return <ProductGridSkeleton count={2} />
  }

  if (loadError || !detail) {
    return (
      <EmptyState
        icon={ShieldAlert}
        title="Unable to load donation"
        description={loadError ?? 'Donation offer unavailable.'}
        actionLabel="Back to Donations"
        actionTo="/redistribution"
      />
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

  const mProfile = classifyProductMeasurement(product)

  const getStoredQtyUnits = (): number => {
    const raw = Number(selectedUnitInput)
    if (!Number.isFinite(raw) || raw <= 0) return 0
    if (mProfile.kind === 'weight' && mProfile.basePerUnit) {
      const g = displayUnit === 'kg' ? raw * 1000 : raw
      return roundTo3(g / mProfile.basePerUnit)
    }
    if (mProfile.kind === 'volume' && mProfile.basePerUnit) {
      const ml = displayUnit === 'L' ? raw * 1000 : raw
      return roundTo3(ml / mProfile.basePerUnit)
    }
    return roundTo3(raw)
  }

  const requestedStoredUnits = getStoredQtyUnits()

  const handleUnitChange = (nextUnit: string) => {
    const raw = Number(selectedUnitInput)
    if (Number.isFinite(raw) && raw > 0) {
      if ((displayUnit === 'g' && nextUnit === 'kg') || (displayUnit === 'ml' && nextUnit === 'L')) {
        setSelectedUnitInput(String(roundTo3(raw / 1000)))
      } else if (
        (displayUnit === 'kg' && nextUnit === 'g') ||
        (displayUnit === 'L' && nextUnit === 'ml')
      ) {
        setSelectedUnitInput(String(Math.round(raw * 1000)))
      }
    }
    setDisplayUnit(nextUnit)
  }

  const handleSubmitClaim = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase || !isClaimable) return

    setSubmitError(null)
    if (requestedStoredUnits <= 0 || requestedStoredUnits > maxClaimable) {
      setSubmitError(
        `Please enter a valid quantity up to ${formatMeasurementFromUnits(maxClaimable, product)}.`,
      )
      return
    }

    setSubmitting(true)
    try {
      const { data, error } = await supabase.rpc('request_donation_claim', {
        p_offer_id: offer.id,
        p_quantity: requestedStoredUnits,
        p_pickup_window_note: pickupNote.trim() || null,
      })

      if (error) {
        setSubmitError(error.message)
        return
      }

      setCreatedClaim(data as DonationClaim)
      showToast({
        title: 'Donation claim submitted',
        description: `Claim ${(data as DonationClaim).claim_code} submitted at ৳0.`,
        variant: 'coral',
      })
      await loadOffer(offer.id)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-6">
      <Link
        to="/redistribution"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#687181] hover:text-[#1C2434]"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Available Donations
      </Link>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Product Visual & Store Info */}
        <div className="space-y-5 lg:col-span-7">
          <div className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white">
            <div className="relative">
              <ProductVisual
                productName={product.name}
                categoryName={category?.name}
                size="lg"
                className="aspect-[16/9] w-full"
              />
              <span className="absolute top-3.5 left-3.5 rounded-lg border border-[#E85040]/25 bg-[#FDECE7] px-3 py-1 text-xs font-bold text-[#C63D30]">
                FREE · No Payment Required
              </span>
            </div>

            <div className="p-6 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge label={category?.name ?? 'Grocery'} tone="neutral" />
                <StatusBadge
                  icon={Clock}
                  label={
                    isExpired
                      ? 'Expired — locked'
                      : daysLeft === 0
                        ? 'Expires today'
                        : `Expires in ${daysLeft} day(s)`
                  }
                  tone={isExpired ? 'danger' : daysLeft <= 2 ? 'warning' : 'peach'}
                />
              </div>

              <div>
                <h1 className="text-2xl font-bold text-[#1C2434] sm:text-3xl">{product.name}</h1>
                <p className="mt-1 text-sm font-medium text-[#687181]">
                  {formatProductSpec(product)} · Batch {batch.batch_code}
                </p>
              </div>

              <div className="grid gap-3 rounded-xl border border-[#E5E7EB] bg-[#F8F9FC] p-4 text-xs sm:grid-cols-2">
                <div>
                  <span className="text-[#687181]">Available for Donation</span>
                  <p className="mt-0.5 text-lg font-bold text-[#1C2434] tabular-nums">
                    {formatMeasurementFromUnits(maxClaimable, product)}
                  </p>
                </div>
                <div>
                  <span className="text-[#687181]">Payment Required</span>
                  <p className="mt-0.5 text-lg font-bold text-[#C63D30]">FREE (৳0)</p>
                </div>
              </div>

              {batchAvailable < offerRemaining && (
                <div className="flex items-start gap-2 rounded-xl border border-[#E5E7EB] bg-[#F8F9FC] p-3 text-xs text-[#687181]">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#E85040]" />
                  <span>
                    Shared store inventory: <strong>{formatMeasurementFromUnits(batchAvailable, product)}</strong>{' '}
                    remain unreserved in store.
                  </span>
                </div>
              )}

              <div className="space-y-2 border-t border-[#E5E7EB] pt-4 text-sm text-[#687181]">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold tracking-wide text-[#1C2434] uppercase">
                    Donor Store &amp; Pickup
                  </p>
                  <Link
                    to={`/stores/${shop.id}?tab=reviews`}
                    className="text-xs font-semibold text-[#E85040] hover:underline"
                  >
                    Rate Donor Store →
                  </Link>
                </div>
                <p className="flex items-start gap-2">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#E85040]" />
                  <span>
                    <strong className="text-[#1C2434]">{shop.name}</strong> — {shop.address},{' '}
                    {shop.area}
                  </span>
                </p>
                <p className="flex items-center gap-2">
                  <Phone className="h-4 w-4 shrink-0 text-[#E85040]" />
                  <span>{shop.phone}</span>
                </p>
                <p className="flex items-center gap-2">
                  <Clock className="h-4 w-4 shrink-0 text-[#F59E0B]" />
                  <span>
                    Collect by{' '}
                    <strong className="text-[#1C2434]">
                      {new Date(offer.collection_deadline).toLocaleString('en-BD', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </strong>
                  </span>
                </p>
                {offer.pickup_instructions && (
                  <p className="flex items-start gap-2 text-xs">
                    <Package className="mt-0.5 h-4 w-4 shrink-0 text-[#687181]" />
                    <span>Instructions: {offer.pickup_instructions}</span>
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right: 4-Step Claim Box */}
        <div className="lg:col-span-5">
          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-xs lg:sticky lg:top-20">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <HeartHandshake className="h-5 w-5 text-[#E85040]" />
                <h2 className="text-lg font-bold text-[#1C2434]">Claim Donation</h2>
              </div>
              <StatusBadge label="FREE · ৳0" tone="peach" />
            </div>

            {createdClaim ? (
              <div className="mt-4 space-y-4">
                <div className="rounded-xl border border-[#E85040]/20 bg-[#FDECE7] p-4 text-sm text-[#1C2434]">
                  <div className="flex items-center gap-2 font-bold text-[#C63D30]">
                    <CheckCircle2 className="h-4 w-4" />
                    Claim Confirmed!
                  </div>
                  <p className="mt-1.5 text-xs">
                    Claim Code: <strong className="font-mono">{createdClaim.claim_code}</strong> ·{' '}
                    <strong>{formatMeasurementFromUnits(Number(createdClaim.quantity), product)}</strong> ·
                    Payment: <strong>FREE (৳0)</strong>
                  </p>
                </div>

                <div className="flex flex-col gap-2">
                  <Link
                    to="/orders"
                    className="rounded-[10px] bg-[#E85040] px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-[#C63D30]"
                  >
                    View My Orders &amp; Claims
                  </Link>
                  <Link
                    to="/redistribution"
                    className="rounded-[10px] border border-[#E5E7EB] bg-white px-4 py-2.5 text-center text-sm font-semibold text-[#1C2434] hover:bg-[#F8F9FC]"
                  >
                    Browse More Donations
                  </Link>
                </div>
              </div>
            ) : !isClaimable ? (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                This donation offer is no longer open for new claims.
              </div>
            ) : (
              <form onSubmit={handleSubmitClaim} className="mt-4 space-y-4">
                {submitError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#B91C1C]">
                    {submitError}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#1C2434]">
                    Select quantity needed (Max {formatMeasurementFromUnits(maxClaimable, product)})
                  </label>
                  <div className="mt-1.5 flex min-h-[44px] overflow-hidden rounded-[10px] border border-[#E5E7EB] bg-white focus-within:border-[#E85040]">
                    <input
                      type="number"
                      required
                      step="any"
                      min="0"
                      value={selectedUnitInput}
                      onChange={(e) => setSelectedUnitInput(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm font-medium text-[#1C2434] tabular-nums focus:outline-none"
                    />
                    {mProfile.displayUnits.length > 1 ? (
                      <select
                        value={displayUnit}
                        onChange={(e) => handleUnitChange(e.target.value)}
                        aria-label="Measurement unit"
                        className="border-l border-[#E5E7EB] bg-[#F8F9FC] px-3 text-xs font-semibold text-[#1C2434]"
                      >
                        {mProfile.displayUnits.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="flex items-center border-l border-[#E5E7EB] bg-[#F8F9FC] px-3 text-xs font-semibold text-[#687181]">
                        {product.unit}
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#1C2434]">
                    Pickup Window Note (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={pickupNote}
                    onChange={(e) => setPickupNote(e.target.value)}
                    placeholder="e.g., Volunteer van arriving around 5:30 PM"
                    className="mt-1 w-full rounded-[10px] border border-[#E5E7EB] px-3 py-2 text-sm focus:border-[#E85040] focus:outline-none"
                  />
                </div>

                <div className="rounded-xl border border-[#E5E7EB] bg-[#F8F9FC] p-3.5 text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="text-[#687181]">Selected quantity</span>
                    <strong className="text-[#1C2434]">
                      {requestedStoredUnits > 0
                        ? formatMeasurementFromUnits(requestedStoredUnits, product)
                        : '—'}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#687181]">Payment required</span>
                    <strong className="text-[#C63D30]">No payment required (৳0)</strong>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="submit"
                    disabled={submitting || requestedStoredUnits <= 0}
                    className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-[10px] bg-[#E85040] px-4 text-sm font-semibold text-white hover:bg-[#C63D30] disabled:opacity-50"
                  >
                    {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                    Confirm Claim
                  </button>
                  <button
                    type="button"
                    disabled={submitting || requestedStoredUnits <= 0 || requestedStoredUnits > maxClaimable}
                    onClick={() => {
                      upsertDonationItem({
                        offerId: offer.id,
                        shopId: shop.id,
                        shopName: shop.name,
                        shopArea: shop.area,
                        productName: product.name,
                        productSpec: formatProductSpec(product),
                        categoryName: category?.name,
                        unit: product.unit,
                        packageSize: Number(product.package_size ?? 1),
                        packageUnit: product.package_unit,
                        quantityUnits: requestedStoredUnits,
                        grams:
                          mProfile.kind === 'weight' && mProfile.basePerUnit
                            ? Math.round(requestedStoredUnits * mProfile.basePerUnit)
                            : null,
                        maxAvailableUnits: maxClaimable,
                        collectionDeadline: offer.collection_deadline,
                        pickupNote: pickupNote.trim(),
                      })
                      showToast({
                        title: 'Added to claim cart',
                        description: `${product.name} · FREE (৳0)`,
                        variant: 'coral',
                      })
                      openCart()
                    }}
                    className="min-h-[44px] rounded-[10px] border border-[#E85040]/30 bg-[#FDECE7] px-3.5 text-xs font-semibold text-[#C63D30]"
                  >
                    Add to Cart
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
