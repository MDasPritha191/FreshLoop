import { HeartHandshake, Loader2, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useAuth } from '../../context/useAuth'
import { useToast } from '../../context/useToast'
import { supabase } from '../../lib/supabase'
import type {
  DiscountListing,
  DonationOffer,
  InventoryBatch,
  Product,
  Shop,
} from '../../types/database'
import { getLocalTodayIso } from '../halkhata/halkhataUtils'
import { roundTo3 } from '../marketplace/weightPricingUtils'

interface ConvertListingToDonationDialogProps {
  listing: DiscountListing | null
  product: Product | null
  batch: InventoryBatch | null
  shop: Shop
  existingOffers: DonationOffer[]
  onClose: () => void
  onConverted: () => Promise<void>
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
 * Compact dialog for transferring selling stock directly into a FREE donation offer
 * without double allocation or manual product re-entry (Section 14.3).
 */
export function ConvertListingToDonationDialog({
  listing,
  product,
  batch,
  shop,
  existingOffers,
  onClose,
  onConverted,
}: ConvertListingToDonationDialogProps) {
  const { user } = useAuth()
  const { showToast } = useToast()

  const remainingSelling = listing
    ? Math.max(0, roundTo3(Number(listing.listed_quantity) - Number(listing.claimed_quantity ?? 0)))
    : 0
  const maxTransferable = batch
    ? Math.min(remainingSelling, Number(batch.available_quantity))
    : remainingSelling

  const [donateQty, setDonateQty] = useState(() => String(maxTransferable))
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!listing || !product || !batch) return null

  const qtyNum = Number(donateQty) || 0
  const remainingAfter = Math.max(0, roundTo3(remainingSelling - qtyNum))

  const handleConfirm = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase || !user) return

    setError(null)
    if (!Number.isFinite(qtyNum) || qtyNum <= 0 || qtyNum > maxTransferable) {
      setError(`Quantity to donate must be between 0 and ${maxTransferable} ${product.unit}.`)
      return
    }

    setSubmitting(true)
    try {
      const nextListedQty = roundTo3(Number(listing.listed_quantity) - qtyNum)
      const nextListingStatus =
        remainingAfter <= 0
          ? Number(listing.claimed_quantity ?? 0) > 0
            ? 'sold_out'
            : 'cancelled'
          : listing.status

      const { error: listErr } = await supabase
        .from('discount_listings')
        .update({
          listed_quantity: Math.max(nextListedQty, Number(listing.claimed_quantity ?? 0)),
          status: nextListingStatus,
        })
        .eq('id', listing.id)

      if (listErr) {
        setError(listErr.message)
        return
      }

      const existingOpenOffer = existingOffers.find(
        (o) => o.batch_id === batch.id && o.status === 'open',
      )

      if (existingOpenOffer) {
        const nextOffered = roundTo3(Number(existingOpenOffer.offered_quantity) + qtyNum)
        const nextVal = Number((nextOffered * Number(batch.selling_price_per_unit)).toFixed(2))
        const { error: offerErr } = await supabase
          .from('donation_offers')
          .update({
            offered_quantity: nextOffered,
            estimated_retail_value: nextVal,
          })
          .eq('id', existingOpenOffer.id)

        if (offerErr) {
          setError(offerErr.message)
          return
        }
      } else {
        const deadlineIso = new Date(
          getDefaultCollectionDeadlineLocal(batch.expiry_date),
        ).toISOString()
        const estVal = Number((qtyNum * Number(batch.selling_price_per_unit)).toFixed(2))
        const { error: offerErr } = await supabase.from('donation_offers').insert({
          shop_id: shop.id,
          product_id: product.id,
          batch_id: batch.id,
          offered_quantity: qtyNum,
          estimated_retail_value: estVal,
          collection_deadline: deadlineIso,
          pickup_instructions: listing.pickup_instructions,
          status: 'open',
          created_by: user.id,
        })

        if (offerErr) {
          setError(offerErr.message)
          return
        }
      }

      showToast({
        title: 'Donation created',
        description: `Transferred ${qtyNum} ${product.unit} of ${product.name} to FREE donations.`,
        variant: 'coral',
      })
      await onConverted()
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
      aria-label="Convert selling stock to donation"
      onClick={() => {
        if (!submitting) onClose()
      }}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FDECE7] text-[#E85040]">
              <HeartHandshake className="h-4 w-4" />
            </span>
            <h2 className="text-base font-bold text-[#1C2434]">Convert Stock to Donation</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-[#687181]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleConfirm} className="mt-4 space-y-4">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-[#B91C1C]">
              {error}
            </div>
          )}

          <div className="rounded-xl border border-[#E5E7EB] bg-[#F8F9FC] p-3.5 text-xs space-y-1">
            <p className="text-sm font-bold text-[#1C2434]">{product.name}</p>
            <p className="text-[#687181]">
              Available selling stock: <strong className="text-[#1C2434]">{maxTransferable} {product.unit}</strong>
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#1C2434]">
              Quantity to donate ({product.unit})
            </label>
            <input
              type="number"
              required
              step="0.001"
              min="0.001"
              max={maxTransferable}
              value={donateQty}
              onChange={(e) => setDonateQty(e.target.value)}
              className="mt-1 min-h-[42px] w-full rounded-[10px] border border-[#E5E7EB] px-3 text-sm tabular-nums focus:border-[#E85040] focus:outline-none"
            />
          </div>

          <div className="rounded-xl border border-[#E85040]/20 bg-[#FDECE7]/50 p-3 text-xs">
            <div className="flex justify-between">
              <span className="text-[#687181]">Remaining selling stock</span>
              <strong className="text-[#1C2434]">
                {remainingAfter} {product.unit}
              </strong>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[10px] bg-[#E85040] px-4 text-sm font-semibold text-white hover:bg-[#C63D30] disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Confirm Donation Transfer
          </button>
        </form>
      </div>
    </div>
  )
}
