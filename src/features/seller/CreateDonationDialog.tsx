import { HeartHandshake, Loader2, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { ProductVisual } from '../../components/ui/ProductVisual'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { useAuth } from '../../context/useAuth'
import { useToast } from '../../context/useToast'
import { supabase } from '../../lib/supabase'
import type {
  Category,
  DonationOffer,
  InventoryBatch,
  Product,
  Shop,
} from '../../types/database'
import { getDaysUntilExpiry, getLocalTodayIso } from '../halkhata/halkhataUtils'

interface CreateDonationDialogProps {
  open: boolean
  shop: Shop
  products: Product[]
  categories: Category[]
  batches: InventoryBatch[]
  offers: DonationOffer[]
  initialBatchId?: string | null
  riskActionId?: string | null
  initialQty?: number
  onClose: () => void
  onCreated: () => Promise<void>
}

function getDefaultCollectionDeadlineLocal(expiryDateIso: string): string {
  const todayIso = getLocalTodayIso()
  if (expiryDateIso > todayIso) {
    return `${expiryDateIso}T19:00`
  }
  const d = new Date(Date.now() + 3 * 3600_000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes(),
  )}`
}

/**
 * Simplified FREE surplus donation modal (zero price or discount inputs).
 */
export function CreateDonationDialog({
  open,
  shop,
  products,
  categories,
  batches,
  offers,
  initialBatchId,
  riskActionId = null,
  initialQty,
  onClose,
  onCreated,
}: CreateDonationDialogProps) {
  const { user } = useAuth()
  const { showToast } = useToast()

  const openOfferBatchIds = new Set(offers.filter((o) => o.status === 'open').map((o) => o.batch_id))
  const postableBatches = batches.filter(
    (b) =>
      b.status === 'active' &&
      getDaysUntilExpiry(b.expiry_date) >= 0 &&
      Number(b.available_quantity) > 0 &&
      !openOfferBatchIds.has(b.id),
  )

  const [selectedBatchId, setSelectedBatchId] = useState(
    () => initialBatchId || postableBatches[0]?.id || '',
  )
  const currentBatch =
    postableBatches.find((b) => b.id === selectedBatchId) ?? postableBatches[0] ?? null
  const productMap = new Map(products.map((p) => [p.id, p]))
  const categoryMap = new Map(categories.map((c) => [c.id, c]))
  const currentProduct = currentBatch ? productMap.get(currentBatch.product_id) ?? null : null

  const [offeredQty, setOfferedQty] = useState(() =>
    currentBatch ? String(initialQty ?? Number(currentBatch.available_quantity)) : '',
  )
  const [collectionDeadline, setCollectionDeadline] = useState(() =>
    currentBatch ? getDefaultCollectionDeadlineLocal(currentBatch.expiry_date) : '',
  )
  const [pickupInstructions, setPickupInstructions] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!open) return null

  const availNum = currentBatch ? Number(currentBatch.available_quantity) : 0
  const qtyNum = Number(offeredQty) || 0

  const handleBatchChange = (nextId: string) => {
    setSelectedBatchId(nextId)
    const nextB = postableBatches.find((b) => b.id === nextId)
    if (nextB) {
      setOfferedQty(String(Number(nextB.available_quantity)))
      setCollectionDeadline(getDefaultCollectionDeadlineLocal(nextB.expiry_date))
      setError(null)
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase || !user || !currentBatch || !currentProduct) return

    setError(null)
    if (!Number.isFinite(qtyNum) || qtyNum <= 0 || qtyNum > availNum) {
      setError(`Donation quantity must be greater than 0 and at most ${availNum} ${currentProduct.unit}.`)
      return
    }
    const deadlineMs = Date.parse(collectionDeadline)
    if (Number.isNaN(deadlineMs) || deadlineMs <= Date.now()) {
      setError('Collection deadline must be in the future.')
      return
    }

    const estValue = Number((qtyNum * Number(currentBatch.selling_price_per_unit)).toFixed(2))

    setSubmitting(true)
    try {
      const { error: insertErr } = await supabase.from('donation_offers').insert({
        shop_id: shop.id,
        product_id: currentProduct.id,
        batch_id: currentBatch.id,
        risk_action_id: riskActionId,
        offered_quantity: qtyNum,
        estimated_retail_value: estValue,
        collection_deadline: new Date(deadlineMs).toISOString(),
        pickup_instructions: pickupInstructions.trim() || null,
        status: 'open',
        created_by: user.id,
      })

      if (insertErr) {
        setError(insertErr.message)
        return
      }

      showToast({
        title: 'Donation created',
        description: `${currentProduct.name} (${qtyNum} ${currentProduct.unit}) is now open for verified organizations.`,
        variant: 'coral',
      })
      await onCreated()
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
      aria-label="Create donation offer"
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
              <HeartHandshake className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-[#1C2434]">Create Donation</h2>
              <p className="text-xs text-[#687181]">Offer surplus food to verified community organizations</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close donation dialog"
            className="rounded-lg p-1.5 text-[#687181] hover:bg-[#F8F9FC]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {postableBatches.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-sm font-semibold text-[#1C2434]">No unallocated stock available</p>
            <p className="mt-1 text-xs text-[#687181]">
              Add stock first or convert an active selling post directly into a donation.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#B91C1C]">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#1C2434]">Selected Stock Item</label>
              <select
                value={currentBatch?.id ?? ''}
                onChange={(e) => handleBatchChange(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-sm focus:border-[#E85040] focus:outline-none"
              >
                {postableBatches.map((b) => {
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
                <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E85040]/20 bg-[#FDECE7]/40 p-3 text-xs">
                  <div className="flex items-center gap-3 min-w-0">
                    <ProductVisual
                      productName={currentProduct.name}
                      categoryName={categoryMap.get(currentProduct.category_id)?.name}
                      size="sm"
                      className="h-12 w-12 shrink-0 rounded-xl"
                    />
                    <div className="min-w-0">
                      <p className="truncate font-bold text-[#1C2434]">{currentProduct.name}</p>
                      <p className="text-[#687181]">
                        Available: <strong>{availNum} {currentProduct.unit}</strong> · Expires{' '}
                        <strong>{currentBatch.expiry_date}</strong>
                      </p>
                    </div>
                  </div>
                  <StatusBadge label="FREE" tone="peach" />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#1C2434]">
                    Quantity to donate ({currentProduct.unit})
                  </label>
                  <input
                    type="number"
                    required
                    step="0.001"
                    min="0.001"
                    max={availNum}
                    value={offeredQty}
                    onChange={(e) => setOfferedQty(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-[10px] border border-[#E5E7EB] px-3 text-sm tabular-nums focus:border-[#E85040] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#1C2434]">
                    Collection Deadline
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={collectionDeadline}
                    onChange={(e) => setCollectionDeadline(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-[10px] border border-[#E5E7EB] px-3 text-sm focus:border-[#E85040] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#1C2434]">
                    Optional Pickup Instructions
                  </label>
                  <input
                    type="text"
                    value={pickupInstructions}
                    onChange={(e) => setPickupInstructions(e.target.value)}
                    placeholder="e.g., Back entrance pickup before 7 PM"
                    className="mt-1 min-h-[42px] w-full rounded-[10px] border border-[#E5E7EB] px-3 text-sm focus:border-[#E85040] focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[10px] bg-[#E85040] px-4 text-sm font-semibold text-white hover:bg-[#C63D30] disabled:opacity-60"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  Confirm Donation
                </button>
              </>
            )}
          </form>
        )}
      </div>
    </div>
  )
}
