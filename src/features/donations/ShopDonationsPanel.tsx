import {
  Check,
  CheckCircle2,
  HeartHandshake,
  Loader2,
  Lock,
  Plus,
  Sparkles,
  X,
} from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useAuth } from '../../context/useAuth'
import { supabase } from '../../lib/supabase'
import type {
  BatchRiskAction,
  DiscountListing,
  DonationClaim,
  DonationClaimStatus,
  DonationOffer,
  DonationOfferStatus,
  FoodBank,
  InventoryBatch,
  Product,
  Shop,
} from '../../types/database'
import {
  formatBdt,
  formatProductSpec,
  getDaysUntilExpiry,
  getLocalTodayIso,
} from '../halkhata/halkhataUtils'

export interface ShopDonationClaimRow extends DonationClaim {
  food_bank: Pick<
    FoodBank,
    'id' | 'organization_name' | 'contact_person' | 'phone' | 'area' | 'address'
  > | null
}

interface ShopDonationsPanelProps {
  shop: Shop
  products: Product[]
  batches: InventoryBatch[]
  riskActions: BatchRiskAction[]
  offers: DonationOffer[]
  claims: ShopDonationClaimRow[]
  discountListings: DiscountListing[]
  onDataChanged: () => Promise<void>
}

function isFutureIso(iso: string): boolean {
  const ms = Date.parse(iso)
  return !Number.isNaN(ms) && ms > Date.now()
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

const OFFER_STATUS_STYLES: Record<DonationOfferStatus, string> = {
  open: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  fully_claimed: 'bg-sky-50 text-sky-800 border-sky-200',
  closed: 'bg-slate-100 text-slate-600 border-slate-200',
  expired: 'bg-rose-50 text-rose-800 border-rose-200',
}

const CLAIM_STATUS_LABELS: Record<DonationClaimStatus, string> = {
  pending_approval: 'Pending Approval',
  approved_reserved: 'Approved & Reserved',
  collected: 'Collected',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
}

const CLAIM_STATUS_STYLES: Record<DonationClaimStatus, string> = {
  pending_approval: 'bg-amber-100 text-amber-900',
  approved_reserved: 'bg-sky-100 text-sky-900',
  collected: 'bg-emerald-100 text-emerald-800',
  rejected: 'bg-rose-100 text-rose-800',
  cancelled: 'bg-slate-200 text-slate-700',
}

/**
 * Shopkeeper Food Bank Donations Manager:
 * - Publish queued Risk Radar donations or any valid non-expired batch
 * - Approve (reserves stock), confirm pickup (deducts physical & reserved), or decline/cancel claims
 */
export function ShopDonationsPanel({
  shop,
  products,
  batches,
  riskActions,
  offers,
  claims,
  discountListings,
  onDataChanged,
}: ShopDonationsPanelProps) {
  const { user } = useAuth()
  const [showOfferForm, setShowOfferForm] = useState(false)
  const [selectedBatchId, setSelectedBatchId] = useState('')
  const [riskActionId, setRiskActionId] = useState<string | null>(null)
  const [offeredQty, setOfferedQty] = useState('')
  const [collectionDeadline, setCollectionDeadline] = useState('')
  const [pickupInstructions, setPickupInstructions] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [claimQtyInputs, setClaimQtyInputs] = useState<Record<string, string>>({})
  const [editingOfferId, setEditingOfferId] = useState<string | null>(null)
  const [editingOfferQty, setEditingOfferQty] = useState('')
  const [showClosedOffers, setShowClosedOffers] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  const productMap = new Map(products.map((p) => [p.id, p]))
  const batchMap = new Map(batches.map((b) => [b.id, b]))
  const offerMap = new Map(offers.map((o) => [o.id, o]))

  const openOfferByBatch = new Map(
    offers.filter((o) => o.status === 'open').map((o) => [o.batch_id, o]),
  )

  const eligibleBatches = batches.filter(
    (b) =>
      b.status === 'active' &&
      getDaysUntilExpiry(b.expiry_date) >= 0 &&
      Number(b.available_quantity) > 0,
  )

  const postableBatches = eligibleBatches.filter((b) => !openOfferByBatch.has(b.id))

  const queuedDonations = riskActions.filter((act) => {
    if (act.action_type !== 'donation_queued' || act.status !== 'queued') return false
    const batch = batchMap.get(act.batch_id)
    return Boolean(
      batch &&
        batch.status === 'active' &&
        getDaysUntilExpiry(batch.expiry_date) >= 0 &&
        Number(batch.available_quantity) > 0,
    )
  })

  const activeBatch =
    postableBatches.find((b) => b.id === selectedBatchId) ?? postableBatches[0] ?? null
  const activeProduct = activeBatch ? productMap.get(activeBatch.product_id) ?? null : null

  const openOfferForm = (batch: InventoryBatch, queuedAction?: BatchRiskAction) => {
    const defaultQty = queuedAction
      ? Math.min(Number(queuedAction.quantity_flagged), Number(batch.available_quantity))
      : Number(batch.available_quantity)

    setSelectedBatchId(batch.id)
    setRiskActionId(queuedAction?.id ?? null)
    setOfferedQty(String(defaultQty))
    setCollectionDeadline(getDefaultCollectionDeadlineLocal(batch.expiry_date))
    setPickupInstructions(queuedAction?.notes ?? '')
    setError(null)
    setSuccessMsg(null)
    setShowOfferForm(true)
  }

  const handleBatchSwitch = (nextBatchId: string) => {
    const target = postableBatches.find((b) => b.id === nextBatchId)
    if (!target) return
    setSelectedBatchId(nextBatchId)
    setRiskActionId(null)
    setOfferedQty(String(target.available_quantity))
    setCollectionDeadline(getDefaultCollectionDeadlineLocal(target.expiry_date))
  }

  const handlePublishOffer = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase || !user || !activeBatch || !activeProduct) return

    setError(null)
    setSuccessMsg(null)

    const qty = Number(offeredQty)
    if (!Number.isFinite(qty) || qty <= 0 || qty > Number(activeBatch.available_quantity)) {
      setError(
        `Offered quantity must be between 0 and ${activeBatch.available_quantity} ${activeProduct.unit}.`,
      )
      return
    }

    const deadlineIso = new Date(collectionDeadline).toISOString()
    if (!isFutureIso(deadlineIso)) {
      setError('Collection deadline must be in the future.')
      return
    }

    const estValue = Number((qty * Number(activeBatch.selling_price_per_unit)).toFixed(2))

    setSubmitting(true)
    try {
      const { error: insertErr } = await supabase.from('donation_offers').insert({
        shop_id: shop.id,
        product_id: activeProduct.id,
        batch_id: activeBatch.id,
        risk_action_id: riskActionId,
        offered_quantity: qty,
        estimated_retail_value: estValue,
        collection_deadline: deadlineIso,
        pickup_instructions: pickupInstructions.trim() || null,
        status: 'open',
        created_by: user.id,
      })

      if (insertErr) {
        setError(insertErr.message)
        return
      }

      setShowOfferForm(false)
      setRiskActionId(null)
      setSuccessMsg(
        `Posted surplus donation offer: ${qty} ${activeProduct.unit} of ${activeProduct.name} (${activeBatch.batch_code}) for verified food banks!`,
      )
      await onDataChanged()
    } finally {
      setSubmitting(false)
    }
  }

  const handleQuickPublishQueued = async (
    batch: InventoryBatch,
    prod: Product,
    act: BatchRiskAction,
  ) => {
    if (!supabase || !user) return
    setBusyId(act.id)
    setError(null)
    setSuccessMsg(null)

    const existing = openOfferByBatch.get(batch.id)
    if (existing) {
      const minQty = Number(existing.claimed_quantity)
      const maxQty = minQty + Number(batch.available_quantity)
      const nextQty = Math.min(Math.max(Number(act.quantity_flagged) + minQty, minQty), maxQty)
      const nextEstValue = Number((nextQty * Number(batch.selling_price_per_unit)).toFixed(2))

      const { error: updErr } = await supabase
        .from('donation_offers')
        .update({
          offered_quantity: nextQty,
          estimated_retail_value: nextEstValue,
        })
        .eq('id', existing.id)

      if (updErr) {
        setBusyId(null)
        setError(updErr.message)
        return
      }

      await supabase
        .from('batch_risk_actions')
        .update({ status: 'published' })
        .eq('id', act.id)

      setBusyId(null)
      setSuccessMsg(
        `Updated existing ${prod.name} (${batch.batch_code}) donation offer to ${nextQty} ${prod.unit}.`,
      )
      await onDataChanged()
      return
    }

    const qty = Math.min(Number(act.quantity_flagged), Number(batch.available_quantity))
    const estValue = Number((qty * Number(batch.selling_price_per_unit)).toFixed(2))
    const deadlineIso = new Date(getDefaultCollectionDeadlineLocal(batch.expiry_date)).toISOString()

    const { error: insertErr } = await supabase.from('donation_offers').insert({
      shop_id: shop.id,
      product_id: prod.id,
      batch_id: batch.id,
      risk_action_id: act.id,
      offered_quantity: qty,
      estimated_retail_value: estValue,
      collection_deadline: deadlineIso,
      pickup_instructions: act.notes || null,
      status: 'open',
      created_by: user.id,
    })

    setBusyId(null)
    if (insertErr) {
      setError(insertErr.message)
      return
    }

    setSuccessMsg(
      `Posted surplus donation offer: ${qty} ${prod.unit} of ${prod.name} (${batch.batch_code})!`,
    )
    await onDataChanged()
  }

  const handleOfferStatusChange = async (offerId: string, nextStatus: DonationOfferStatus) => {
    if (!supabase) return
    setBusyId(offerId)
    setError(null)
    const { error: updateErr } = await supabase
      .from('donation_offers')
      .update({ status: nextStatus })
      .eq('id', offerId)
    setBusyId(null)
    if (updateErr) {
      setError(updateErr.message)
      return
    }
    await onDataChanged()
  }

  const handleApproveClaim = async (claim: ShopDonationClaimRow) => {
    if (!supabase) return
    const rawQty = claimQtyInputs[claim.id] ?? String(claim.quantity)
    const approveQty = Number(rawQty)
    if (!Number.isFinite(approveQty) || approveQty <= 0 || approveQty > Number(claim.quantity)) {
      setError(`Approved quantity must be greater than 0 and at most ${Number(claim.quantity)}.`)
      return
    }

    setBusyId(claim.id)
    setError(null)
    setSuccessMsg(null)
    const { error: rpcErr } = await supabase.rpc('approve_donation_claim', {
      p_claim_id: claim.id,
      p_approved_quantity: approveQty,
    })
    setBusyId(null)
    if (rpcErr) {
      setError(rpcErr.message)
      return
    }
    setSuccessMsg(
      `Approved ${claim.claim_code} (${approveQty} unit(s) reserved for ${
        claim.food_bank?.organization_name ?? 'Food Bank'
      }). Any remaining offer units stay open for donation.`,
    )
    await onDataChanged()
  }

  const handleConfirmCollection = async (claim: ShopDonationClaimRow) => {
    if (!supabase) return
    const rawQty = claimQtyInputs[claim.id] ?? String(claim.quantity)
    const collectedQty = Number(rawQty)
    if (!Number.isFinite(collectedQty) || collectedQty <= 0 || collectedQty > Number(claim.quantity)) {
      setError(`Collected quantity must be greater than 0 and at most ${Number(claim.quantity)}.`)
      return
    }

    setBusyId(claim.id)
    setError(null)
    setSuccessMsg(null)
    const { error: rpcErr } = await supabase.rpc('confirm_donation_collection', {
      p_claim_id: claim.id,
      p_collected_quantity: collectedQty,
    })
    setBusyId(null)
    if (rpcErr) {
      setError(rpcErr.message)
      return
    }
    const uncollected = Number(claim.quantity) - collectedQty
    setSuccessMsg(
      uncollected > 0
        ? `Confirmed ${collectedQty} collected for ${claim.claim_code}! The unused ${uncollected} unit(s) remain open for donation.`
        : `Collection confirmed for ${claim.claim_code}! Physical & reserved stock deducted atomically.`,
    )
    await onDataChanged()
  }

  const handleSaveOfferQty = async (offer: DonationOffer, batch: InventoryBatch | undefined) => {
    if (!supabase) return
    const nextQty = Number(editingOfferQty)
    const minQty = Number(offer.claimed_quantity)
    const maxQty = minQty + Number(batch?.available_quantity ?? 0)
    if (!Number.isFinite(nextQty) || nextQty <= 0 || nextQty < minQty || nextQty > maxQty) {
      setError(
        `Offered quantity must be between ${Math.max(minQty, 0.001)} and ${maxQty}.`,
      )
      return
    }
    setBusyId(offer.id)
    setError(null)
    const nextStatus: DonationOfferStatus =
      nextQty > minQty && offer.status === 'fully_claimed' ? 'open' : offer.status
    const nextEstValue = batch
      ? Number((nextQty * Number(batch.selling_price_per_unit)).toFixed(2))
      : offer.estimated_retail_value

    const { error: updateErr } = await supabase
      .from('donation_offers')
      .update({
        offered_quantity: nextQty,
        estimated_retail_value: nextEstValue,
        status: nextStatus,
      })
      .eq('id', offer.id)

    setBusyId(null)
    if (updateErr) {
      setError(updateErr.message)
      return
    }
    setEditingOfferId(null)
    setSuccessMsg('Updated donation offer quantity.')
    await onDataChanged()
  }

  const handleCancelOrDecline = async (claim: ShopDonationClaimRow) => {
    if (!supabase) return
    setBusyId(claim.id)
    setError(null)
    setSuccessMsg(null)
    const { error: rpcErr } = await supabase.rpc('cancel_donation_claim', {
      p_claim_id: claim.id,
    })
    setBusyId(null)
    if (rpcErr) {
      setError(rpcErr.message)
      return
    }
    setSuccessMsg(
      claim.status === 'pending_approval'
        ? `Declined ${claim.claim_code}.`
        : `Cancelled ${claim.claim_code} and released reserved stock back to available inventory.`,
    )
    await onDataChanged()
  }

  return (
    <div className="space-y-6">
      {/* Header + Post CTA */}
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Food Bank Surplus Donations</h2>
          <p className="text-xs text-slate-500">
            Only admin-verified food banks can request surplus. Approving reserves stock; physical
            stock is deducted only upon confirmed collection. Expired items are strictly blocked.
          </p>
        </div>

        <button
          type="button"
          disabled={postableBatches.length === 0}
          onClick={() => {
            if (showOfferForm) {
              setShowOfferForm(false)
            } else if (postableBatches[0]) {
              openOfferForm(postableBatches[0])
            }
          }}
          title={
            eligibleBatches.length > 0 && postableBatches.length === 0
              ? 'Each batch can only have one open donation offer at a time — edit quantity below'
              : undefined
          }
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          {eligibleBatches.length > 0 && postableBatches.length === 0
            ? 'All Batches Offered (Edit Qty Below)'
            : 'Post Surplus Donation Offer'}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {successMsg && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Ready to Donate from Risk Radar */}
      {queuedDonations.length > 0 && (
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-emerald-700" />
            <h3 className="text-sm font-bold text-slate-900">
              Ready to Donate from Risk Radar ({queuedDonations.length})
            </h3>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {queuedDonations.map((act) => {
              const batch = batchMap.get(act.batch_id)
              const prod = productMap.get(act.product_id)
              if (!batch || !prod) return null
              return (
                <div
                  key={act.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-white p-3.5 text-xs"
                >
                  <div>
                    <p className="font-semibold text-slate-900">
                      {prod.name} · <span className="font-mono">{batch.batch_code}</span>
                    </p>
                    <p className="mt-0.5 text-slate-600">
                      Queued: <strong>{Number(act.quantity_flagged)} {prod.unit}</strong> · Exp{' '}
                      {batch.expiry_date}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <button
                      type="button"
                      disabled={busyId === act.id}
                      onClick={() => void handleQuickPublishQueued(batch, prod, act)}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {busyId === act.id
                        ? 'Saving...'
                        : openOfferByBatch.has(batch.id)
                          ? 'Sync Qty to Open Offer'
                          : 'Post Offer Now'}
                    </button>
                    {!openOfferByBatch.has(batch.id) && (
                      <button
                        type="button"
                        onClick={() => openOfferForm(batch, act)}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Edit
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {/* Post Offer Form */}
      {showOfferForm && activeBatch && activeProduct && (
        <form
          onSubmit={handlePublishOffer}
          className="rounded-2xl border border-emerald-300 bg-white p-5 shadow-xs"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900">Post Surplus Donation Offer</h3>
            <button
              type="button"
              onClick={() => setShowOfferForm(false)}
              className="rounded p-1 text-slate-500 hover:bg-slate-100"
              aria-label="Close offer form"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Valid Non-Expired Batch</label>
              <select
                value={activeBatch.id}
                onChange={(e) => handleBatchSwitch(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {postableBatches.map((b) => {
                  const p = productMap.get(b.product_id)
                  return (
                    <option key={b.id} value={b.id}>
                      {p?.name} · {b.batch_code} ({Number(b.available_quantity)} {p?.unit} avail · Exp{' '}
                      {b.expiry_date})
                    </option>
                  )
                })}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Quantity Offered ({activeProduct.unit}, max {Number(activeBatch.available_quantity)})
              </label>
              <input
                type="number"
                required
                min="0.001"
                max={Number(activeBatch.available_quantity)}
                step="0.001"
                value={offeredQty}
                onChange={(e) => setOfferedQty(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Collection Deadline</label>
              <input
                type="datetime-local"
                required
                value={collectionDeadline}
                onChange={(e) => setCollectionDeadline(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="mt-3 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex-1">
              <label className="block text-xs font-medium text-slate-700">
                Pickup Instructions (Optional)
              </label>
              <input
                type="text"
                value={pickupInstructions}
                onChange={(e) => setPickupInstructions(e.target.value)}
                placeholder="e.g., Back entrance before 7 PM, bring insulated crates"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="rounded-xl bg-slate-50 px-4 py-2 text-xs">
              <span className="text-slate-500">Est. Retail Value</span>
              <p className="font-bold text-slate-900">
                {formatBdt((Number(offeredQty) || 0) * Number(activeBatch.selling_price_per_unit))}
              </p>
            </div>
          </div>

          <div className="mt-4 flex gap-2">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Post Donation Offer
            </button>
            <button
              type="button"
              onClick={() => setShowOfferForm(false)}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Incoming Food Bank Requests & Pickups */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <HeartHandshake className="h-5 w-5 text-emerald-700" />
          <h3 className="text-base font-bold text-slate-900">
            Incoming Food Bank Requests &amp; Pickups ({claims.length})
          </h3>
        </div>

        {claims.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">
            No food bank donation requests yet. Post a surplus offer above for verified food banks
            to request.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {claims.map((claim) => {
              const offer = offerMap.get(claim.offer_id)
              const prod = offer ? productMap.get(offer.product_id) : undefined
              const batch = batchMap.get(claim.batch_id)

              return (
                <div
                  key={claim.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs lg:flex-row lg:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-white px-2 py-0.5 font-mono font-bold text-slate-900 ring-1 ring-slate-200">
                        {claim.claim_code}
                      </span>
                      <span className="text-sm font-bold text-slate-900">
                        {prod?.name ?? 'Surplus Item'}
                      </span>
                      {batch && (
                        <span className="font-mono text-slate-500">{batch.batch_code}</span>
                      )}
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          CLAIM_STATUS_STYLES[claim.status]
                        }`}
                      >
                        {CLAIM_STATUS_LABELS[claim.status]}
                      </span>
                    </div>

                    <p className="text-slate-700">
                      Quantity:{' '}
                      <strong>
                        {Number(claim.quantity)} {prod?.unit ?? 'units'}
                      </strong>{' '}
                      · Requested by:{' '}
                      <strong>{claim.food_bank?.organization_name ?? 'Verified Food Bank'}</strong>
                    </p>

                    {claim.food_bank && (
                      <p className="text-slate-600">
                        Contact: {claim.food_bank.contact_person} ({claim.food_bank.phone}) ·{' '}
                        {claim.food_bank.area}
                        {claim.pickup_window_note ? ` · Pickup note: ${claim.pickup_window_note}` : ''}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {claim.status === 'pending_approval' && (
                      <>
                        <label className="flex items-center gap-1 text-[11px] text-slate-600">
                          Approve Qty:
                          <input
                            type="number"
                            min="0.001"
                            max={Number(claim.quantity)}
                            step="0.001"
                            value={claimQtyInputs[claim.id] ?? String(claim.quantity)}
                            onChange={(e) =>
                              setClaimQtyInputs((prev) => ({
                                ...prev,
                                [claim.id]: e.target.value,
                              }))
                            }
                            className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-semibold text-slate-900"
                          />
                        </label>
                        <button
                          type="button"
                          disabled={busyId === claim.id}
                          onClick={() => void handleApproveClaim(claim)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Approve &amp; Reserve
                        </button>
                        <button
                          type="button"
                          disabled={busyId === claim.id}
                          onClick={() => void handleCancelOrDecline(claim)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-3 py-2 font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                        >
                          <X className="h-3.5 w-3.5" />
                          Decline
                        </button>
                      </>
                    )}

                    {claim.status === 'approved_reserved' && (
                      <>
                        <label className="flex items-center gap-1 text-[11px] text-slate-600">
                          Picked Up Qty:
                          <input
                            type="number"
                            min="0.001"
                            max={Number(claim.quantity)}
                            step="0.001"
                            value={claimQtyInputs[claim.id] ?? String(claim.quantity)}
                            onChange={(e) =>
                              setClaimQtyInputs((prev) => ({
                                ...prev,
                                [claim.id]: e.target.value,
                              }))
                            }
                            className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-semibold text-slate-900"
                          />
                        </label>
                        <button
                          type="button"
                          disabled={busyId === claim.id}
                          onClick={() => void handleConfirmCollection(claim)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Confirm Food Bank Pickup
                        </button>
                        <button
                          type="button"
                          disabled={busyId === claim.id}
                          onClick={() => void handleCancelOrDecline(claim)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-3 py-2 font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                        >
                          <X className="h-3.5 w-3.5" />
                          Cancel &amp; Release Stock
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* Shop's Surplus Offers */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900">
            Your Surplus Donation Offers (
            {showClosedOffers ? offers.length : offers.filter((o) => o.status === 'open').length})
          </h3>
          {offers.some((o) => o.status !== 'open') && (
            <button
              type="button"
              onClick={() => setShowClosedOffers((prev) => !prev)}
              className="text-xs font-semibold text-emerald-700 hover:underline"
            >
              {showClosedOffers
                ? 'Hide Closed / Past History'
                : `Show Closed / Past (${offers.filter((o) => o.status !== 'open').length})`}
            </button>
          )}
        </div>

        {(showClosedOffers ? offers : offers.filter((o) => o.status === 'open')).length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No open surplus donation offers right now.</p>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {(showClosedOffers ? offers : offers.filter((o) => o.status === 'open')).map((offer) => {
              const prod = productMap.get(offer.product_id)
              const batch = batchMap.get(offer.batch_id)
              const isExpiredBatch = batch ? getDaysUntilExpiry(batch.expiry_date) < 0 : false
              const remainingOpen = Math.min(
                Number(batch?.available_quantity ?? 0),
                Math.max(Number(offer.offered_quantity) - Number(offer.claimed_quantity), 0),
              )
              const alsoActiveInDiscounts = discountListings.some(
                (dl) => dl.batch_id === offer.batch_id && dl.status === 'active',
              )

              return (
                <div
                  key={offer.id}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-slate-900">{prod?.name ?? 'Product'}</p>
                      <p className="text-[11px] text-slate-500">
                        {prod ? formatProductSpec(prod) : ''} · Batch {batch?.batch_code ?? ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {offer.status === 'open' && remainingOpen > 0 && !isExpiredBatch && (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                          {remainingOpen} {prod?.unit} remaining open
                        </span>
                      )}
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                          OFFER_STATUS_STYLES[offer.status]
                        }`}
                      >
                        {offer.status.replace('_', ' ')}
                      </span>
                    </div>
                  </div>

                  <p className="mt-2 text-slate-700">
                    Offered: <strong>{Number(offer.offered_quantity)} {prod?.unit}</strong> ·
                    Claimed/Approved: <strong>{Number(offer.claimed_quantity)} {prod?.unit}</strong>{' '}
                    · Est. Value: <strong>{formatBdt(Number(offer.estimated_retail_value))}</strong>
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Batch Avail: <strong>{Number(batch?.available_quantity ?? 0)}</strong> ·
                    Reserved: <strong>{Number(batch?.reserved_quantity ?? 0)}</strong> · Collect
                    by:{' '}
                    {new Date(offer.collection_deadline).toLocaleString('en-BD', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </p>
                  {alsoActiveInDiscounts && (
                    <p className="mt-1 rounded bg-sky-50 px-2 py-1 text-[11px] font-medium text-sky-800">
                      Shared batch: also active in Discount Deals (both draw from the{' '}
                      {Number(batch?.available_quantity ?? 0)} {prod?.unit} storage pool).
                    </p>
                  )}

                  {isExpiredBatch && (
                    <p className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700">
                      <Lock className="h-3 w-3" />
                      Batch expired — offer locked
                    </p>
                  )}

                  {editingOfferId === offer.id ? (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <input
                        type="number"
                        min={Math.max(Number(offer.claimed_quantity), 0.001)}
                        max={Number(offer.claimed_quantity) + Number(batch?.available_quantity ?? 0)}
                        step="0.001"
                        value={editingOfferQty}
                        onChange={(e) => setEditingOfferQty(e.target.value)}
                        className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
                      />
                      <button
                        type="button"
                        disabled={busyId === offer.id}
                        onClick={() => void handleSaveOfferQty(offer, batch)}
                        className="rounded-lg bg-emerald-600 px-2.5 py-1 font-semibold text-white hover:bg-emerald-700"
                      >
                        Save Qty
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingOfferId(null)}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-slate-700"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    !isExpiredBatch && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {(offer.status === 'open' || offer.status === 'fully_claimed') && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingOfferId(offer.id)
                              setEditingOfferQty(String(offer.offered_quantity))
                            }}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            Edit Offered Qty
                          </button>
                        )}
                        {offer.status === 'open' && (
                          <button
                            type="button"
                            disabled={busyId === offer.id}
                            onClick={() => void handleOfferStatusChange(offer.id, 'closed')}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            Close Offer
                          </button>
                        )}
                        {offer.status === 'closed' &&
                          remainingOpen > 0 &&
                          !openOfferByBatch.has(offer.batch_id) && (
                          <button
                            type="button"
                            disabled={busyId === offer.id}
                            onClick={() => void handleOfferStatusChange(offer.id, 'open')}
                            className="rounded-lg border border-emerald-600 bg-white px-2.5 py-1 font-semibold text-emerald-700 hover:bg-emerald-50"
                          >
                            Reopen Remaining ({remainingOpen} {prod?.unit})
                          </button>
                        )}
                      </div>
                    )
                  )}
                </div>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
