import {
  Check,
  CheckCircle2,
  Loader2,
  Pause,
  Play,
  Plus,
  ShoppingBag,
  Sparkles,
  Tag,
  X,
} from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useAuth } from '../../context/useAuth'
import { supabase } from '../../lib/supabase'
import type {
  BatchRiskAction,
  DiscountListing,
  DiscountListingStatus,
  DiscountOrder,
  DonationOffer,
  InventoryBatch,
  Product,
  Shop,
} from '../../types/database'
import { formatBdt, formatProductSpec, getDaysUntilExpiry, getLocalTodayIso } from '../halkhata/halkhataUtils'

export interface ShopDiscountOrderRow extends DiscountOrder {
  customer: { full_name: string; phone: string | null } | null
}

interface ShopDealsPanelProps {
  shop: Shop
  products: Product[]
  batches: InventoryBatch[]
  riskActions: BatchRiskAction[]
  listings: DiscountListing[]
  orders: ShopDiscountOrderRow[]
  donationOffers: DonationOffer[]
  onDataChanged: () => Promise<void>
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

const LISTING_STATUS_STYLES: Record<DiscountListingStatus, string> = {
  active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  paused: 'bg-amber-50 text-amber-800 border-amber-200',
  sold_out: 'bg-sky-50 text-sky-800 border-sky-200',
  expired: 'bg-rose-50 text-rose-800 border-rose-200',
  cancelled: 'bg-slate-100 text-slate-600 border-slate-200',
}

/**
 * Shopkeeper Discount Deal Manager:
 * - One-click publish from queued Risk Radar actions or any valid non-expired batch
 * - Manage active/paused listings and confirm/cancel customer reservations
 */
export function ShopDealsPanel({
  shop,
  products,
  batches,
  riskActions,
  listings,
  orders,
  donationOffers,
  onDataChanged,
}: ShopDealsPanelProps) {
  const { user } = useAuth()
  const [showPublishForm, setShowPublishForm] = useState(false)
  const [selectedBatchId, setSelectedBatchId] = useState('')
  const [riskActionId, setRiskActionId] = useState<string | null>(null)
  const [discountPct, setDiscountPct] = useState('30')
  const [discountedPrice, setDiscountedPrice] = useState('')
  const [listedQty, setListedQty] = useState('')
  const [pickupDeadline, setPickupDeadline] = useState('')
  const [pickupInstructions, setPickupInstructions] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [editingListingId, setEditingListingId] = useState<string | null>(null)
  const [editingListingQty, setEditingListingQty] = useState('')
  const [showPastListings, setShowPastListings] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  const productMap = new Map(products.map((p) => [p.id, p]))
  const batchMap = new Map(batches.map((b) => [b.id, b]))

  const activeListingByBatch = new Map(
    listings
      .filter((l) => l.status === 'active' || l.status === 'paused')
      .map((l) => [l.batch_id, l]),
  )

  const eligibleBatches = batches.filter(
    (b) =>
      b.status === 'active' &&
      getDaysUntilExpiry(b.expiry_date) >= 0 &&
      Number(b.available_quantity) > 0,
  )

  const publishableBatches = eligibleBatches.filter((b) => !activeListingByBatch.has(b.id))

  const queuedMarkdowns = riskActions.filter((act) => {
    if (act.action_type !== 'markdown_queued' || act.status !== 'queued') return false
    const batch = batchMap.get(act.batch_id)
    return Boolean(
      batch &&
        batch.status === 'active' &&
        getDaysUntilExpiry(batch.expiry_date) >= 0 &&
        Number(batch.available_quantity) > 0,
    )
  })

  const openPublishForm = (
    batch: InventoryBatch,
    queuedAction?: BatchRiskAction,
  ) => {
    const pct = queuedAction?.recommended_discount_pct ?? 30
    const orig = Number(batch.selling_price_per_unit)
    const calcPrice =
      queuedAction?.suggested_price ?? Number((orig * (1 - pct / 100)).toFixed(2))
    const defaultQty = queuedAction
      ? Math.min(Number(queuedAction.quantity_flagged), Number(batch.available_quantity))
      : Number(batch.available_quantity)

    setSelectedBatchId(batch.id)
    setRiskActionId(queuedAction?.id ?? null)
    setDiscountPct(String(pct))
    setDiscountedPrice(String(calcPrice))
    setListedQty(String(defaultQty))
    setPickupDeadline(getDefaultPickupDeadlineLocal(batch.expiry_date))
    setPickupInstructions(queuedAction?.notes ?? '')
    setError(null)
    setSuccessMsg(null)
    setShowPublishForm(true)
  }

  const activeBatch =
    publishableBatches.find((b) => b.id === selectedBatchId) ?? publishableBatches[0] ?? null
  const activeProduct = activeBatch ? productMap.get(activeBatch.product_id) ?? null : null

  const handleBatchSwitch = (nextBatchId: string) => {
    const target = publishableBatches.find((b) => b.id === nextBatchId)
    if (!target) return
    setSelectedBatchId(nextBatchId)
    setRiskActionId(null)
    const pct = Number(discountPct) || 30
    setDiscountedPrice(String(Number((Number(target.selling_price_per_unit) * (1 - pct / 100)).toFixed(2))))
    setListedQty(String(target.available_quantity))
    setPickupDeadline(getDefaultPickupDeadlineLocal(target.expiry_date))
  }

  const handlePctChange = (nextPctStr: string) => {
    setDiscountPct(nextPctStr)
    if (!activeBatch) return
    const pct = Number(nextPctStr)
    if (Number.isFinite(pct) && pct > 0 && pct < 100) {
      setDiscountedPrice(
        String(Number((Number(activeBatch.selling_price_per_unit) * (1 - pct / 100)).toFixed(2))),
      )
    }
  }

  const handleDiscountedPriceChange = (nextPriceStr: string) => {
    setDiscountedPrice(nextPriceStr)
    if (!activeBatch) return
    const price = Number(nextPriceStr)
    const orig = Number(activeBatch.selling_price_per_unit)
    if (orig > 0 && Number.isFinite(price) && price > 0 && price < orig) {
      setDiscountPct(String(Math.round(((orig - price) / orig) * 100)))
    }
  }

  const handlePublish = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase || !user || !activeBatch || !activeProduct) return

    setError(null)
    setSuccessMsg(null)

    const origPrice = Number(activeBatch.selling_price_per_unit)
    const discPrice = Number(discountedPrice)
    const qty = Number(listedQty)

    if (discPrice <= 0 || discPrice >= origPrice) {
      setError(`Discounted price must be greater than ৳0 and less than original price (${formatBdt(origPrice)}).`)
      return
    }
    if (!Number.isFinite(qty) || qty <= 0 || qty > Number(activeBatch.available_quantity)) {
      setError(`Listed quantity must be between 0 and ${activeBatch.available_quantity} ${activeProduct.unit}.`)
      return
    }

    const deadlineIso = new Date(pickupDeadline).toISOString()
    if (!isFutureIso(deadlineIso)) {
      setError('Pickup deadline must be in the future.')
      return
    }

    const computedPct = Number((((origPrice - discPrice) / origPrice) * 100).toFixed(2))

    setSubmitting(true)
    try {
      const { error: insertError } = await supabase.from('discount_listings').insert({
        shop_id: shop.id,
        product_id: activeProduct.id,
        batch_id: activeBatch.id,
        risk_action_id: riskActionId,
        original_unit_price: origPrice,
        discounted_unit_price: discPrice,
        discount_percent: computedPct,
        listed_quantity: qty,
        pickup_deadline: deadlineIso,
        pickup_instructions: pickupInstructions.trim() || null,
        status: 'active',
        created_by: user.id,
      })

      if (insertError) {
        setError(insertError.message)
        return
      }

      setShowPublishForm(false)
      setRiskActionId(null)
      setSuccessMsg(
        `Published ${activeProduct.name} (${activeBatch.batch_code}) at ${formatBdt(discPrice)}/${activeProduct.unit} (${computedPct}% off)!`,
      )
      await onDataChanged()
    } finally {
      setSubmitting(false)
    }
  }

  const handleListingStatus = async (listingId: string, nextStatus: DiscountListingStatus) => {
    if (!supabase) return
    setBusyId(listingId)
    setError(null)
    const { error: updateErr } = await supabase
      .from('discount_listings')
      .update({ status: nextStatus })
      .eq('id', listingId)
    setBusyId(null)
    if (updateErr) {
      setError(updateErr.message)
      return
    }
    await onDataChanged()
  }

  const handleConfirmPickup = async (order: ShopDiscountOrderRow) => {
    if (!supabase) return
    setBusyId(order.id)
    setError(null)
    setSuccessMsg(null)
    const { error: rpcErr } = await supabase.rpc('confirm_discount_pickup', {
      p_order_id: order.id,
    })
    setBusyId(null)
    if (rpcErr) {
      setError(rpcErr.message)
      return
    }
    setSuccessMsg(
      `Pickup confirmed for ${order.order_code}! Physical & reserved stock updated atomically.`,
    )
    await onDataChanged()
  }

  const handleCancelOrder = async (order: ShopDiscountOrderRow) => {
    if (!supabase) return
    setBusyId(order.id)
    setError(null)
    setSuccessMsg(null)
    const { error: rpcErr } = await supabase.rpc('cancel_discount_order', {
      p_order_id: order.id,
    })
    setBusyId(null)
    if (rpcErr) {
      setError(rpcErr.message)
      return
    }
    setSuccessMsg(`Cancelled ${order.order_code} and released reserved stock back to available inventory.`)
    await onDataChanged()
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

    const existing = activeListingByBatch.get(batch.id)
    if (existing) {
      const minQty = Number(existing.claimed_quantity ?? 0)
      const maxQty = minQty + Number(batch.available_quantity)
      const nextQty = Math.min(Math.max(Number(act.quantity_flagged) + minQty, minQty), maxQty)

      const { error: updErr } = await supabase
        .from('discount_listings')
        .update({ listed_quantity: nextQty })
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
        `Updated existing ${prod.name} (${batch.batch_code}) deal quantity to ${nextQty} ${prod.unit}.`,
      )
      await onDataChanged()
      return
    }

    const origPrice = Number(batch.selling_price_per_unit)
    const pct = act.recommended_discount_pct ?? 30
    const discPrice =
      act.suggested_price && act.suggested_price > 0 && act.suggested_price < origPrice
        ? Number(act.suggested_price)
        : Number((origPrice * (1 - pct / 100)).toFixed(2))
    const qty = Math.min(Number(act.quantity_flagged), Number(batch.available_quantity))
    const computedPct = Number((((origPrice - discPrice) / origPrice) * 100).toFixed(2))
    const deadlineIso = new Date(getDefaultPickupDeadlineLocal(batch.expiry_date)).toISOString()

    const { error: insertErr } = await supabase.from('discount_listings').insert({
      shop_id: shop.id,
      product_id: prod.id,
      batch_id: batch.id,
      risk_action_id: act.id,
      original_unit_price: origPrice,
      discounted_unit_price: discPrice,
      discount_percent: computedPct,
      listed_quantity: qty,
      pickup_deadline: deadlineIso,
      pickup_instructions: act.notes || null,
      status: 'active',
      created_by: user.id,
    })

    setBusyId(null)
    if (insertErr) {
      setError(insertErr.message)
      return
    }

    setSuccessMsg(
      `Published ${prod.name} (${batch.batch_code}) live at ${formatBdt(discPrice)}/${prod.unit} (${computedPct}% off)!`,
    )
    await onDataChanged()
  }

  const handleSaveListingQty = async (
    listing: DiscountListing,
    batch: InventoryBatch | undefined,
  ) => {
    if (!supabase) return
    const nextQty = Number(editingListingQty)
    const minQty = Number(listing.claimed_quantity ?? 0)
    const maxQty = minQty + Number(batch?.available_quantity ?? 0)
    if (!Number.isFinite(nextQty) || nextQty <= 0 || nextQty < minQty || nextQty > maxQty) {
      setError(`Listed quantity must be between ${Math.max(minQty, 0.001)} and ${maxQty}.`)
      return
    }
    setBusyId(listing.id)
    setError(null)
    const { error: updateErr } = await supabase
      .from('discount_listings')
      .update({ listed_quantity: nextQty })
      .eq('id', listing.id)
    setBusyId(null)
    if (updateErr) {
      setError(updateErr.message)
      return
    }
    setEditingListingId(null)
    setSuccessMsg('Updated discount deal quantity.')
    await onDataChanged()
  }

  const listingMap = new Map(listings.map((l) => [l.id, l]))
  const visibleListings = showPastListings
    ? listings
    : listings.filter((l) => l.status === 'active' || l.status === 'paused')
  const hiddenPastListingsCount =
    listings.length - listings.filter((l) => l.status === 'active' || l.status === 'paused').length

  return (
    <div className="space-y-6">
      {/* Header + Publish CTA */}
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Smart Discount Marketplace Deals</h2>
          <p className="text-xs text-slate-500">
            Reservations hold stock without deducting physical inventory until pickup is confirmed.
            Expired batches are strictly blocked.
          </p>
        </div>

        <button
          type="button"
          disabled={publishableBatches.length === 0}
          onClick={() => {
            if (showPublishForm) {
              setShowPublishForm(false)
            } else if (publishableBatches[0]) {
              openPublishForm(publishableBatches[0])
            }
          }}
          title={
            eligibleBatches.length > 0 && publishableBatches.length === 0
              ? 'Each batch can only have one active deal at a time — edit quantity below'
              : undefined
          }
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          {eligibleBatches.length > 0 && publishableBatches.length === 0
            ? 'All Batches Listed (Edit Qty Below)'
            : 'Publish Discount Deal'}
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

      {/* Ready to Publish from Risk Radar */}
      {queuedMarkdowns.length > 0 && (
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-emerald-700" />
            <h3 className="text-sm font-bold text-slate-900">
              Ready to Publish from Risk Radar ({queuedMarkdowns.length})
            </h3>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {queuedMarkdowns.map((act) => {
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
                      Queued: {Number(act.quantity_flagged)} {prod.unit} ·{' '}
                      <strong>{act.recommended_discount_pct}% off</strong> (
                      {formatBdt(Number(act.suggested_price ?? 0))}/{prod.unit})
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={busyId === act.id}
                      onClick={() => void handleQuickPublishQueued(batch, prod, act)}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {busyId === act.id
                        ? 'Saving...'
                        : activeListingByBatch.has(batch.id)
                          ? 'Sync Qty to Active Deal'
                          : 'Publish Live Now'}
                    </button>
                    {!activeListingByBatch.has(batch.id) && (
                      <button
                        type="button"
                        onClick={() => openPublishForm(batch, act)}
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

      {/* Publish Form */}
      {showPublishForm && activeBatch && activeProduct && (
        <form
          onSubmit={handlePublish}
          className="rounded-2xl border border-emerald-300 bg-white p-5 shadow-xs"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900">Publish Live Marketplace Deal</h3>
            <button
              type="button"
              onClick={() => setShowPublishForm(false)}
              className="rounded p-1 text-slate-500 hover:bg-slate-100"
              aria-label="Close publish form"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Valid Batch</label>
              <select
                value={activeBatch.id}
                onChange={(e) => handleBatchSwitch(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {publishableBatches.map((b) => {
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
                Original Price (৳ / {activeProduct.unit})
              </label>
              <input
                type="text"
                disabled
                value={formatBdt(Number(activeBatch.selling_price_per_unit))}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 text-sm text-slate-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Discount (%)</label>
              <input
                type="number"
                required
                min={1}
                max={95}
                step="1"
                value={discountPct}
                onChange={(e) => handlePctChange(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Discounted Price (৳ / {activeProduct.unit})
              </label>
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                value={discountedPrice}
                onChange={(e) => handleDiscountedPriceChange(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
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
                value={listedQty}
                onChange={(e) => setListedQty(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Pickup Deadline</label>
              <input
                type="datetime-local"
                required
                value={pickupDeadline}
                onChange={(e) => setPickupDeadline(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="mt-3">
            <label className="block text-xs font-medium text-slate-700">
              Pickup Instructions (Optional)
            </label>
            <input
              type="text"
              value={pickupInstructions}
              onChange={(e) => setPickupInstructions(e.target.value)}
              placeholder="e.g., Ask at main counter and mention your ORD code"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="mt-4 flex gap-2">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Publish Live Deal
            </button>
            <button
              type="button"
              onClick={() => setShowPublishForm(false)}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Incoming Customer Reservations */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-5 w-5 text-emerald-700" />
          <h3 className="text-base font-bold text-slate-900">
            Customer Reservations ({orders.length})
          </h3>
        </div>

        {orders.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">
            No customer reservations yet. Publish a deal so customers can reserve from the Discount
            Market.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {orders.map((order) => {
              const listing = listingMap.get(order.listing_id)
              const prod = listing ? productMap.get(listing.product_id) : undefined
              const batch = batchMap.get(order.batch_id)
              const isReserved = order.status === 'reserved'

              return (
                <div
                  key={order.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs lg:flex-row lg:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-white px-2 py-0.5 font-mono font-bold text-slate-900 ring-1 ring-slate-200">
                        {order.order_code}
                      </span>
                      <span className="text-sm font-bold text-slate-900">
                        {prod?.name ?? 'Item'}
                      </span>
                      {batch && (
                        <span className="font-mono text-slate-500">{batch.batch_code}</span>
                      )}
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                          order.status === 'picked_up'
                            ? 'bg-emerald-100 text-emerald-800'
                            : order.status === 'reserved'
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {order.status.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="text-slate-700">
                      Qty: <strong>{Number(order.quantity)} {prod?.unit ?? 'units'}</strong> ×{' '}
                      {formatBdt(Number(order.unit_price))} ={' '}
                      <strong>{formatBdt(Number(order.total_amount))}</strong>
                    </p>
                    <p className="text-slate-600">
                      Customer: <strong>{order.customer?.full_name || 'Customer'}</strong>
                      {order.customer?.phone ? ` (${order.customer.phone})` : ''}
                      {order.customer_note ? ` · Note: ${order.customer_note}` : ''} · Pickup by:{' '}
                      {new Date(order.pickup_by).toLocaleString('en-BD', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </p>
                  </div>

                  {isReserved && (
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() => void handleConfirmPickup(order)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Confirm Pickup
                      </button>
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() => void handleCancelOrder(order)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-3 py-2 font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                      >
                        <X className="h-3.5 w-3.5" />
                        Cancel / Release Stock
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* Shop's Discount Listings */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Tag className="h-5 w-5 text-emerald-700" />
            <h3 className="text-base font-bold text-slate-900">
              Your Marketplace Listings ({visibleListings.length})
            </h3>
          </div>
          {hiddenPastListingsCount > 0 && (
            <button
              type="button"
              onClick={() => setShowPastListings((prev) => !prev)}
              className="text-xs font-semibold text-emerald-700 hover:underline"
            >
              {showPastListings
                ? 'Hide Closed / Past History'
                : `Show Closed / Past (${hiddenPastListingsCount})`}
            </button>
          )}
        </div>

        {visibleListings.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No active marketplace discount listings right now.</p>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {visibleListings.map((listing) => {
              const prod = productMap.get(listing.product_id)
              const batch = batchMap.get(listing.batch_id)
              const actualRemaining = Math.min(
                Number(batch?.available_quantity ?? 0),
                Math.max(Number(listing.listed_quantity) - Number(listing.claimed_quantity ?? 0), 0),
              )
              const alsoOpenInDonations = donationOffers.some(
                (o) => o.batch_id === listing.batch_id && o.status === 'open',
              )

              return (
                <div
                  key={listing.id}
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
                      {listing.status === 'active' && actualRemaining > 0 && (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                          {actualRemaining} {prod?.unit} left
                        </span>
                      )}
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                          LISTING_STATUS_STYLES[listing.status]
                        }`}
                      >
                        {listing.status.replace('_', ' ')}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-baseline gap-2">
                    <span className="text-base font-bold text-emerald-700">
                      {formatBdt(Number(listing.discounted_unit_price))}
                    </span>
                    <span className="text-slate-400 line-through">
                      {formatBdt(Number(listing.original_unit_price))}
                    </span>
                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-800">
                      {Number(listing.discount_percent)}% OFF
                    </span>
                  </div>

                  <p className="mt-2 text-slate-600">
                    Listed: <strong>{Number(listing.listed_quantity)} {prod?.unit}</strong> · Claimed:{' '}
                    <strong>{Number(listing.claimed_quantity ?? 0)}</strong> · Batch Avail:{' '}
                    <strong>{Number(batch?.available_quantity ?? 0)}</strong> · Reserved:{' '}
                    <strong>{Number(batch?.reserved_quantity ?? 0)}</strong>
                  </p>
                  {alsoOpenInDonations && (
                    <p className="mt-1 rounded bg-sky-50 px-2 py-1 text-[11px] font-medium text-sky-800">
                      Shared batch: also open in Food Bank Donations (both draw from the{' '}
                      {Number(batch?.available_quantity ?? 0)} {prod?.unit} storage pool).
                    </p>
                  )}
                  <p className="mt-1 text-[11px] text-slate-500">
                    Pickup by:{' '}
                    {new Date(listing.pickup_deadline).toLocaleString('en-BD', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </p>

                  {(listing.status === 'active' || listing.status === 'paused') &&
                    (editingListingId === listing.id ? (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <input
                          type="number"
                          min={Math.max(Number(listing.claimed_quantity ?? 0), 0.001)}
                          max={
                            Number(listing.claimed_quantity ?? 0) +
                            Number(batch?.available_quantity ?? 0)
                          }
                          step="0.001"
                          value={editingListingQty}
                          onChange={(e) => setEditingListingQty(e.target.value)}
                          className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
                        />
                        <button
                          type="button"
                          disabled={busyId === listing.id}
                          onClick={() => void handleSaveListingQty(listing, batch)}
                          className="rounded-lg bg-emerald-600 px-2.5 py-1 font-semibold text-white hover:bg-emerald-700"
                        >
                          Save Qty
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingListingId(null)}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-slate-700"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingListingId(listing.id)
                            setEditingListingQty(String(listing.listed_quantity))
                          }}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          Edit Qty
                        </button>
                        {listing.status === 'active' ? (
                          <button
                            type="button"
                            disabled={busyId === listing.id}
                            onClick={() => void handleListingStatus(listing.id, 'paused')}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            <Pause className="h-3 w-3" />
                            Pause
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId === listing.id}
                            onClick={() => void handleListingStatus(listing.id, 'active')}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-600 bg-white px-2.5 py-1 font-semibold text-emerald-700 hover:bg-emerald-50"
                          >
                            <Play className="h-3 w-3" />
                            Resume
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyId === listing.id}
                          onClick={() => void handleListingStatus(listing.id, 'cancelled')}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 font-semibold text-rose-700 hover:bg-rose-50"
                        >
                          <X className="h-3 w-3" />
                          Cancel Deal
                        </button>
                      </div>
                    ))}
                </div>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
