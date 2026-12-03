import { Eye, Loader2, Tag, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { ProductVisual } from '../../components/ui/ProductVisual'
import { useAuth } from '../../context/useAuth'
import { useToast } from '../../context/useToast'
import { supabase } from '../../lib/supabase'
import type {
  Category,
  DiscountListing,
  InventoryBatch,
  Product,
  Shop,
} from '../../types/database'
import { formatBdt, getDaysUntilExpiry, getLocalTodayIso } from '../halkhata/halkhataUtils'
import { roundTo2, roundTo3 } from '../marketplace/weightPricingUtils'

interface CreateListingDialogProps {
  open: boolean
  shop: Shop
  products: Product[]
  categories: Category[]
  batches: InventoryBatch[]
  listings: DiscountListing[]
  initialBatchId?: string | null
  riskActionId?: string | null
  initialDiscountPct?: number
  initialQty?: number
  onClose: () => void
  onPublished: () => Promise<void>
}

function isFutureIso(iso: string): boolean {
  const ms = Date.parse(iso)
  return !Number.isNaN(ms) && ms > Date.now()
}

function getDefaultPickupDeadlineLocal(expiryDateIso: string): string {
  const todayIso = getLocalTodayIso()
  if (expiryDateIso > todayIso) {
    return `${expiryDateIso}T21:00`
  }
  const d = new Date(Date.now() + 3 * 3600_000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes(),
  )}`
}

/**
 * Focused modal dialog for publishing a selling post directly from existing stock.
 * Automatically retrieves product info, unit, available stock, and expiry date.
 */
export function CreateListingDialog({
  open,
  shop,
  products,
  categories,
  batches,
  listings,
  initialBatchId,
  riskActionId = null,
  initialDiscountPct = 30,
  initialQty,
  onClose,
  onPublished,
}: CreateListingDialogProps) {
  const { user } = useAuth()
  const { showToast } = useToast()

  const activeListingBatchIds = new Set(
    listings.filter((l) => l.status === 'active' || l.status === 'paused').map((l) => l.batch_id),
  )

  const publishableBatches = batches.filter(
    (b) =>
      b.status === 'active' &&
      getDaysUntilExpiry(b.expiry_date) >= 0 &&
      Number(b.available_quantity) > 0 &&
      !activeListingBatchIds.has(b.id),
  )

  const [selectedBatchId, setSelectedBatchId] = useState(
    () => initialBatchId || publishableBatches[0]?.id || '',
  )
  const currentBatch =
    publishableBatches.find((b) => b.id === selectedBatchId) ?? publishableBatches[0] ?? null
  const productMap = new Map(products.map((p) => [p.id, p]))
  const categoryMap = new Map(categories.map((c) => [c.id, c]))
  const currentProduct = currentBatch ? productMap.get(currentBatch.product_id) ?? null : null

  const [listedQty, setListedQty] = useState(() =>
    currentBatch ? String(initialQty ?? Number(currentBatch.available_quantity)) : '',
  )
  const [discountType, setDiscountType] = useState<'percent' | 'fixed'>('percent')
  const [discountAmount, setDiscountAmount] = useState(String(initialDiscountPct))
  const [pricingUnitChoice, setPricingUnitChoice] = useState<'stored' | '100g' | '250ml'>('stored')
  const [pickupDeadline, setPickupDeadline] = useState(() =>
    currentBatch ? getDefaultPickupDeadlineLocal(currentBatch.expiry_date) : '',
  )
  const [pickupInstructions, setPickupInstructions] = useState('')
  const [showPreview, setShowPreview] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!open) return null

  const origPrice = currentBatch ? Number(currentBatch.selling_price_per_unit) : 0
  const rawDiscVal = Number(discountAmount) || 0
  const finalPricePerUnit =
    discountType === 'percent'
      ? roundTo2(origPrice * (1 - rawDiscVal / 100))
      : roundTo2(origPrice - rawDiscVal)
  const computedPct =
    origPrice > 0 && finalPricePerUnit > 0
      ? roundTo2(((origPrice - finalPricePerUnit) / origPrice) * 100)
      : 0

  const availNum = currentBatch ? Number(currentBatch.available_quantity) : 0
  const qtyNum = Number(listedQty) || 0
  const remainingUnallocated = Math.max(0, roundTo3(availNum - qtyNum))

  const handleBatchChange = (nextId: string) => {
    setSelectedBatchId(nextId)
    const nextB = publishableBatches.find((b) => b.id === nextId)
    if (nextB) {
      setListedQty(String(Number(nextB.available_quantity)))
      setPickupDeadline(getDefaultPickupDeadlineLocal(nextB.expiry_date))
      setPricingUnitChoice('stored')
      setError(null)
    }
  }

  const getFlexibleDisplayPrice = (price: number, unit: string) => {
    const u = unit.toLowerCase()
    if (pricingUnitChoice === '100g' && u === 'kg') {
      return `${formatBdt(roundTo2(price / 10))} per 100 g`
    }
    if (pricingUnitChoice === '250ml' && (u === 'liter' || u === 'l')) {
      return `${formatBdt(roundTo2(price / 4))} per 250 ml`
    }
    return `${formatBdt(price)} per ${unit}`
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase || !user || !currentBatch || !currentProduct) return

    setError(null)
    if (!Number.isFinite(qtyNum) || qtyNum <= 0 || qtyNum > availNum) {
      setError(`Quantity must be greater than 0 and at most ${availNum} ${currentProduct.unit}.`)
      return
    }
    if (!Number.isFinite(finalPricePerUnit) || finalPricePerUnit <= 0 || finalPricePerUnit >= origPrice) {
      setError(`Final discounted price must be greater than ৳0 and below ${formatBdt(origPrice)}.`)
      return
    }
    if (!isFutureIso(pickupDeadline)) {
      setError('Pickup deadline must be in the future.')
      return
    }
    const deadlineMs = Date.parse(pickupDeadline)

    setSubmitting(true)
    try {
      const { error: insertErr } = await supabase.from('discount_listings').insert({
        shop_id: shop.id,
        product_id: currentProduct.id,
        batch_id: currentBatch.id,
        risk_action_id: riskActionId,
        original_unit_price: origPrice,
        discounted_unit_price: finalPricePerUnit,
        discount_percent: computedPct,
        listed_quantity: qtyNum,
        pickup_deadline: new Date(deadlineMs).toISOString(),
        pickup_instructions: pickupInstructions.trim() || null,
        status: 'active',
        created_by: user.id,
      })

      if (insertErr) {
        setError(insertErr.message)
        return
      }

      showToast({
        title: 'Listing published',
        description: `${currentProduct.name} is now live in the marketplace.`,
        variant: 'coral',
      })
      await onPublished()
      onClose()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C2434]/40 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Create selling post"
      onClick={() => {
        if (!submitting) onClose()
      }}
    >
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FDECE7] text-[#E85040]">
              <Tag className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-[#1C2434]">Create Selling Post</h2>
              <p className="text-xs text-[#687181]">Publish discounted stock without re-entering product info</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-[#687181] hover:bg-[#F8F9FC]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {publishableBatches.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-sm font-semibold text-[#1C2434]">No unallocated stock available</p>
            <p className="mt-1 text-xs text-[#687181]">
              Add new stock first or manage your existing selling posts.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#B91C1C]">
                {error}
              </div>
            )}

            {/* Batch Selector */}
            <div>
              <label className="block text-xs font-semibold text-[#1C2434]">Selected Stock Item</label>
              <select
                value={currentBatch?.id ?? ''}
                onChange={(e) => handleBatchChange(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-sm focus:border-[#E85040] focus:outline-none"
              >
                {publishableBatches.map((b) => {
                  const p = productMap.get(b.product_id)
                  return (
                    <option key={b.id} value={b.id}>
                      {p?.name ?? 'Product'} · {b.batch_code} ({Number(b.available_quantity)}{' '}
                      {p?.unit ?? ''} left · exp {b.expiry_date})
                    </option>
                  )
                })}
              </select>
            </div>

            {currentBatch && currentProduct && (
              <>
                <div className="flex items-center gap-3 rounded-xl border border-[#E5E7EB] bg-[#F8F9FC] p-3 text-xs">
                  <ProductVisual
                    productName={currentProduct.name}
                    categoryName={categoryMap.get(currentProduct.category_id)?.name}
                    size="sm"
                    className="h-12 w-12 shrink-0 rounded-xl"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-[#1C2434]">{currentProduct.name}</p>
                    <p className="text-[#687181]">
                      Available: <strong>{availNum} {currentProduct.unit}</strong> · Original:{' '}
                      <strong>{formatBdt(origPrice)}/{currentProduct.unit}</strong> · Expires{' '}
                      <strong>{currentBatch.expiry_date}</strong>
                    </p>
                  </div>
                </div>

                {/* Quantity & Flexible Pricing Display Format */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-[#1C2434]">
                      Quantity to list ({currentProduct.unit})
                    </label>
                    <input
                      type="number"
                      required
                      step="0.001"
                      min="0.001"
                      max={availNum}
                      value={listedQty}
                      onChange={(e) => setListedQty(e.target.value)}
                      className="mt-1 min-h-[42px] w-full rounded-[10px] border border-[#E5E7EB] px-3 text-sm tabular-nums focus:border-[#E85040] focus:outline-none"
                    />
                    <p className="mt-1 text-[11px] text-[#687181]">
                      Remaining unallocated: <strong>{remainingUnallocated} {currentProduct.unit}</strong>
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#1C2434]">
                      Pricing Format Preview
                    </label>
                    <select
                      value={pricingUnitChoice}
                      onChange={(e) =>
                        setPricingUnitChoice(e.target.value as 'stored' | '100g' | '250ml')
                      }
                      className="mt-1 min-h-[42px] w-full rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-sm focus:border-[#E85040] focus:outline-none"
                    >
                      <option value="stored">Per 1 {currentProduct.unit}</option>
                      {currentProduct.unit.toLowerCase() === 'kg' && (
                        <option value="100g">Show per 100 g</option>
                      )}
                      {currentProduct.unit.toLowerCase() === 'liter' && (
                        <option value="250ml">Show per 250 ml</option>
                      )}
                    </select>
                  </div>
                </div>

                {/* Discount Type & Value */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-[#1C2434]">Discount Type</label>
                    <div className="mt-1 grid grid-cols-2 gap-1.5 rounded-[10px] border border-[#E5E7EB] bg-[#F8F9FC] p-1">
                      <button
                        type="button"
                        onClick={() => {
                          setDiscountType('percent')
                          setDiscountAmount('30')
                        }}
                        className={`rounded-lg py-1.5 text-xs font-semibold ${
                          discountType === 'percent' ? 'bg-[#E85040] text-white' : 'text-[#687181]'
                        }`}
                      >
                        % Off
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDiscountType('fixed')
                          setDiscountAmount(String(roundTo2(origPrice * 0.25)))
                        }}
                        className={`rounded-lg py-1.5 text-xs font-semibold ${
                          discountType === 'fixed' ? 'bg-[#E85040] text-white' : 'text-[#687181]'
                        }`}
                      >
                        ৳ Off
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#1C2434]">
                      {discountType === 'percent' ? 'Discount (%)' : `Discount (৳ off ${currentProduct.unit})`}
                    </label>
                    <input
                      type="number"
                      required
                      step="any"
                      min="0.01"
                      value={discountAmount}
                      onChange={(e) => setDiscountAmount(e.target.value)}
                      className="mt-1 min-h-[42px] w-full rounded-[10px] border border-[#E5E7EB] px-3 text-sm tabular-nums focus:border-[#E85040] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-[#E85040]/20 bg-[#FDECE7]/50 px-3.5 py-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[#687181]">Final Selling Price</span>
                    <span className="text-sm font-bold text-[#C63D30] tabular-nums">
                      {getFlexibleDisplayPrice(finalPricePerUnit, currentProduct.unit)} ({computedPct}% off)
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#1C2434]">Pickup Deadline</label>
                  <input
                    type="datetime-local"
                    required
                    value={pickupDeadline}
                    onChange={(e) => setPickupDeadline(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-[10px] border border-[#E5E7EB] px-3 text-sm focus:border-[#E85040] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#1C2434]">
                    Pickup Instructions (Optional)
                  </label>
                  <input
                    type="text"
                    value={pickupInstructions}
                    onChange={(e) => setPickupInstructions(e.target.value)}
                    placeholder="e.g., Ask at main counter"
                    className="mt-1 min-h-[42px] w-full rounded-[10px] border border-[#E5E7EB] px-3 text-sm focus:border-[#E85040] focus:outline-none"
                  />
                </div>

                {showPreview && (
                  <div className="rounded-xl border border-[#E5E7EB] bg-[#F8F9FC] p-3.5 text-xs">
                    <p className="font-bold text-[#1C2434]">Marketplace Preview</p>
                    <p className="mt-1 font-semibold text-[#1C2434]">
                      {currentProduct.name} · {computedPct}% OFF
                    </p>
                    <p className="text-[#687181]">
                      {formatBdt(finalPricePerUnit)}{' '}
                      <span className="line-through">{formatBdt(origPrice)}</span> per{' '}
                      {currentProduct.unit} · {qtyNum} {currentProduct.unit} listed · {shop.name}
                    </p>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowPreview((prev) => !prev)}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-[10px] border border-[#E5E7EB] bg-white px-4 text-xs font-semibold text-[#1C2434] hover:bg-[#F8F9FC]"
                  >
                    <Eye className="h-4 w-4" />
                    {showPreview ? 'Hide Preview' : 'Preview Listing'}
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-[10px] bg-[#E85040] px-4 text-sm font-semibold text-white hover:bg-[#C63D30] disabled:opacity-60"
                  >
                    {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                    Publish Listing
                  </button>
                </div>
              </>
            )}
          </form>
        )}
      </div>
    </div>
  )
}
