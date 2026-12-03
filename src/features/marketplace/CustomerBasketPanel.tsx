import { CheckCircle2, Loader2, Pencil, ShoppingBasket, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import type { BasketItem } from '../../context/cartStore'
import { useCart } from '../../context/useCart'
import { supabase } from '../../lib/supabase'
import type { DiscountOrder } from '../../types/database'
import { formatBdt } from '../halkhata/halkhataUtils'
import { WeightAmountSelector } from './WeightAmountSelector'
import { formatGrams } from './weightPricingUtils'

interface CustomerBasketPanelProps {
  onReservedOrders: (createdOrders: DiscountOrder[]) => Promise<void>
}

/**
 * Editable Customer Basket showing selected products, weight/quantity, BDT prices,
 * live total calculations, inline edit/remove actions, and one-click reservation checkout.
 */
export function CustomerBasketPanel({ onReservedOrders }: CustomerBasketPanelProps) {
  const { items, itemCount, totalPayable, totalSavings, totalGrams, upsertItem, removeItem } =
    useCart()
  const [editingListingId, setEditingListingId] = useState<string | null>(null)
  const [pickupNote, setPickupNote] = useState('')
  const [reserving, setReserving] = useState(false)
  const [checkoutError, setCheckoutError] = useState<string | null>(null)

  const handleSaveEdit = (item: BasketItem, next: {
    quantityUnits: number
    grams: number | null
    totalPrice: number
    originalTotalPrice: number
    savingsAmount: number
    mode: 'weight' | 'amount'
    rawInput: string
  }) => {
    upsertItem({
      ...item,
      inputMode: next.mode,
      rawInput: next.rawInput,
      quantityUnits: next.quantityUnits,
      grams: next.grams,
      totalPrice: next.totalPrice,
      originalTotalPrice: next.originalTotalPrice,
      savingsAmount: next.savingsAmount,
    })
    setEditingListingId(null)
    setCheckoutError(null)
  }

  const handleCheckoutAll = async () => {
    if (!supabase || items.length === 0) return
    setCheckoutError(null)
    setReserving(true)

    const confirmed: DiscountOrder[] = []
    const failures: string[] = []

    try {
      for (const item of items) {
        const { data, error } = await supabase.rpc('reserve_discount_order', {
          p_listing_id: item.listingId,
          p_quantity: item.quantityUnits,
          p_customer_note: pickupNote.trim() || null,
        })

        if (error) {
          failures.push(`${item.productName}: ${error.message}`)
        } else if (data) {
          confirmed.push(data as DiscountOrder)
          removeItem(item.listingId)
        }
      }

      if (confirmed.length > 0) {
        setPickupNote('')
        await onReservedOrders(confirmed)
      }

      if (failures.length > 0) {
        setCheckoutError(failures.join(' | '))
      }
    } finally {
      setReserving(false)
    }
  }

  return (
    <aside
      id="basket-panel"
      className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs lg:sticky lg:top-20"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <ShoppingBasket className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-bold text-slate-900">Your Basket</h2>
            <p className="text-xs text-slate-500">
              {itemCount === 0 ? 'No items selected yet' : `${itemCount} item${itemCount > 1 ? 's' : ''} ready`}
            </p>
          </div>
        </div>
        {itemCount > 0 && (
          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
            {formatBdt(totalPayable)}
          </span>
        )}
      </div>

      {checkoutError && (
        <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-800">
          {checkoutError}
        </div>
      )}

      {items.length === 0 ? (
        <div className="py-8 text-center">
          <p className="text-sm font-medium text-slate-700">Your basket is empty</p>
          <p className="mt-1 text-xs text-slate-500">
            Choose <strong>By Weight (g)</strong> or <strong>By Amount (৳)</strong> on any product
            to add it here.
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {items.map((item) => {
            const isEditing = editingListingId === item.listingId
            return (
              <div
                key={item.listingId}
                className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">{item.productName}</p>
                    <p className="text-xs text-slate-500">
                      {item.shopName} · {item.shopArea}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setEditingListingId((prev) =>
                          prev === item.listingId ? null : item.listingId,
                        )
                      }
                      aria-label={isEditing ? `Cancel editing ${item.productName}` : `Edit ${item.productName}`}
                      className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-white hover:text-emerald-700"
                    >
                      {isEditing ? <X className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (isEditing) setEditingListingId(null)
                        removeItem(item.listingId)
                      }}
                      aria-label={`Remove ${item.productName}`}
                      className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-white hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {!isEditing ? (
                  <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-2 border-t border-slate-200/70 pt-2 text-xs">
                    <span className="font-medium text-slate-700 tabular-nums">
                      {item.grams !== null
                        ? formatGrams(item.grams)
                        : `${item.quantityUnits} ${item.unit}`}
                    </span>
                    <div className="text-right tabular-nums">
                      <span className="text-sm font-bold text-slate-900">
                        {formatBdt(item.totalPrice)}
                      </span>
                      {item.savingsAmount > 0 && (
                        <span className="ml-1.5 text-[11px] font-semibold text-emerald-700">
                          (-{formatBdt(item.savingsAmount)})
                        </span>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 border-t border-slate-200 pt-3">
                    <WeightAmountSelector
                      compact
                      product={{
                        name: item.productName,
                        unit: item.unit,
                        package_size: item.packageSize,
                        package_unit: item.packageUnit,
                      }}
                      discountedUnitPrice={item.discountedUnitPrice}
                      originalUnitPrice={item.originalUnitPrice}
                      maxAvailableUnits={item.maxAvailableUnits}
                      initialMode={item.inputMode}
                      initialRawValue={item.rawInput}
                      submitLabel="Save Update"
                      onSubmitSelection={(result, mode, rawInput) =>
                        handleSaveEdit(item, {
                          quantityUnits: result.quantityUnits,
                          grams: result.grams,
                          totalPrice: result.totalPrice,
                          originalTotalPrice: result.originalTotalPrice,
                          savingsAmount: result.savingsAmount,
                          mode,
                          rawInput,
                        })
                      }
                    />
                  </div>
                )}
              </div>
            )
          })}

          {/* Summary Totals */}
          <div className="space-y-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs">
            {totalGrams > 0 && (
              <div className="flex items-center justify-between text-slate-700">
                <span>Selected Weight Total</span>
                <span className="font-semibold tabular-nums">{formatGrams(totalGrams)}</span>
              </div>
            )}
            {totalSavings > 0 && (
              <div className="flex items-center justify-between text-emerald-800">
                <span>Discount Savings</span>
                <span className="font-semibold tabular-nums">-{formatBdt(totalSavings)}</span>
              </div>
            )}
            <div className="flex items-center justify-between border-t border-emerald-200/80 pt-2 text-sm font-bold text-slate-900">
              <span>Total Payable at Pickup</span>
              <span className="text-base text-emerald-800 tabular-nums">
                {formatBdt(totalPayable)}
              </span>
            </div>
          </div>

          <div>
            <label htmlFor="basketPickupNote" className="block text-xs font-medium text-slate-700">
              Pickup Note (Optional)
            </label>
            <input
              id="basketPickupNote"
              type="text"
              value={pickupNote}
              onChange={(e) => setPickupNote(e.target.value)}
              placeholder="e.g., Will arrive around 6:30 PM"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <button
            type="button"
            disabled={reserving || editingListingId !== null}
            onClick={() => void handleCheckoutAll()}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {reserving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            {editingListingId !== null
              ? 'Save item edit first'
              : `Confirm & Reserve (${itemCount})`}
          </button>
        </div>
      )}
    </aside>
  )
}
