import {
  ArrowLeft,
  CheckCircle2,
  HeartHandshake,
  Loader2,
  Pencil,
  ShoppingBag,
  ShoppingCart,
  Store,
  Trash2,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ProductVisual } from '../../components/ui/ProductVisual'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { useAuth } from '../../context/useAuth'
import type { BasketItem } from '../../context/cartStore'
import { useCart } from '../../context/useCart'
import { useToast } from '../../context/useToast'
import { supabase } from '../../lib/supabase'
import type { DiscountOrder, DonationClaim } from '../../types/database'
import { formatBdt } from '../halkhata/halkhataUtils'
import { MeasurementPurchaseSelector } from './MeasurementPurchaseSelector'
import { formatMeasurementFromUnits } from './weightPricingUtils'

/**
 * Modern slide-over Cart & 1-step Checkout Drawer grouped by Store,
 * cleanly separating FREE donations (for organizations) from paid items.
 */
export function CartDrawer() {
  const { user, profile, foodBank } = useAuth()
  const {
    items,
    donationItems,
    totalCount,
    totalOriginal,
    totalPayable,
    totalSavings,
    isDrawerOpen,
    closeCart,
    upsertItem,
    removeItem,
    removeDonationItem,
  } = useCart()
  const { showToast } = useToast()
  const navigate = useNavigate()

  const [step, setStep] = useState<'cart' | 'checkout'>('cart')
  const [editingListingId, setEditingListingId] = useState<string | null>(null)
  const [pickupNote, setPickupNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!isDrawerOpen) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) closeCart()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [closeCart, isDrawerOpen, submitting])

  if (!isDrawerOpen) return null

  const groupedByStore = items.reduce<
    Array<{ shopId: string; shopName: string; shopArea: string; storeItems: BasketItem[] }>
  >((acc, item) => {
    const existing = acc.find((g) => g.shopId === item.shopId)
    if (existing) {
      existing.storeItems.push(item)
    } else {
      acc.push({
        shopId: item.shopId,
        shopName: item.shopName,
        shopArea: item.shopArea,
        storeItems: [item],
      })
    }
    return acc
  }, [])

  const handleSaveEdit = (
    item: BasketItem,
    next: {
      quantityUnits: number
      grams: number | null
      totalPrice: number
      originalTotalPrice: number
      savingsAmount: number
      mode: 'weight' | 'amount'
      rawInput: string
    },
  ) => {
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
    showToast({ title: 'Changes saved', description: `${item.productName} updated in cart.` })
  }

  const handleConfirmCheckout = async () => {
    if (!supabase || !user || totalCount === 0) return
    setError(null)
    setSubmitting(true)

    const confirmedOrders: DiscountOrder[] = []
    const confirmedClaims: DonationClaim[] = []
    const failures: string[] = []

    try {
      for (const item of items) {
        const { data, error: rpcErr } = await supabase.rpc('reserve_discount_order', {
          p_listing_id: item.listingId,
          p_quantity: item.quantityUnits,
          p_customer_note: pickupNote.trim() || null,
        })
        if (rpcErr) {
          failures.push(`${item.productName}: ${rpcErr.message}`)
        } else if (data) {
          confirmedOrders.push(data as DiscountOrder)
          removeItem(item.listingId)
        }
      }

      for (const don of donationItems) {
        const { data, error: donErr } = await supabase.rpc('request_donation_claim', {
          p_offer_id: don.offerId,
          p_quantity: don.quantityUnits,
          p_pickup_window_note: don.pickupNote.trim() || pickupNote.trim() || null,
        })
        if (donErr) {
          failures.push(`${don.productName} (Donation): ${donErr.message}`)
        } else if (data) {
          confirmedClaims.push(data as DonationClaim)
          removeDonationItem(don.offerId)
        }
      }

      if (confirmedOrders.length > 0 || confirmedClaims.length > 0) {
        setPickupNote('')
        setStep('cart')
        showToast({
          title: 'Order confirmed',
          description: `Confirmed ${confirmedOrders.length + confirmedClaims.length} item(s). View pickup details in My Orders.`,
          variant: 'coral',
        })
        if (failures.length === 0) {
          closeCart()
          navigate('/orders')
        }
      }

      if (failures.length > 0) {
        setError(failures.join(' · '))
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#1C2434]/40 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Shopping Cart"
      onClick={() => {
        if (!submitting) closeCart()
      }}
    >
      <div
        className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E5E7EB] px-5 py-4">
          <div className="flex items-center gap-2.5">
            {step === 'checkout' ? (
              <button
                type="button"
                onClick={() => setStep('cart')}
                aria-label="Back to cart"
                className="rounded-lg p-1 text-[#687181] hover:bg-[#F8F9FC] hover:text-[#1C2434]"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
            ) : (
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FDECE7] text-[#E85040]">
                <ShoppingCart className="h-5 w-5" />
              </span>
            )}
            <div>
              <h2 className="text-base font-bold text-[#1C2434]">
                {step === 'checkout' ? 'Confirm Order' : 'Your Cart'}
              </h2>
              <p className="text-xs text-[#687181]">
                {totalCount === 0
                  ? 'No items added yet'
                  : `${totalCount} item${totalCount > 1 ? 's' : ''}`}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={closeCart}
            aria-label="Close cart"
            className="rounded-lg p-1.5 text-[#687181] hover:bg-[#F8F9FC] hover:text-[#1C2434]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#B91C1C]">
              {error}
            </div>
          )}

          {totalCount === 0 ? (
            <div className="flex h-full flex-col items-center justify-center py-12 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FDECE7] text-[#E85040]">
                <ShoppingBag className="h-6 w-6" />
              </span>
              <p className="mt-4 text-base font-semibold text-[#1C2434]">Your cart is empty</p>
              <p className="mt-1 max-w-xs text-sm text-[#687181]">
                Explore fresh discounted groceries from nearby stores and add them to your cart.
              </p>
              <Link
                to="/marketplace"
                onClick={closeCart}
                className="mt-5 rounded-[10px] bg-[#E85040] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#C63D30]"
              >
                Explore Products
              </Link>
            </div>
          ) : step === 'cart' ? (
            <>
              {/* Donation Items Section (for Organizations) */}
              {donationItems.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <p className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wide text-[#C63D30] uppercase">
                      <HeartHandshake className="h-3.5 w-3.5" />
                      Donation Claims (FREE · ৳0)
                    </p>
                    <StatusBadge label="No Payment" tone="peach" />
                  </div>
                  {donationItems.map((don) => (
                    <div
                      key={don.offerId}
                      className="rounded-[14px] border border-[#E85040]/25 bg-[#FDECE7]/40 p-3.5"
                    >
                      <div className="flex items-start gap-3">
                        <ProductVisual
                          productName={don.productName}
                          categoryName={don.categoryName}
                          size="sm"
                          className="h-12 w-12 shrink-0 rounded-xl"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="truncate text-sm font-semibold text-[#1C2434]">
                              {don.productName}
                            </p>
                            <button
                              type="button"
                              onClick={() => removeDonationItem(don.offerId)}
                              aria-label={`Remove donation ${don.productName}`}
                              className="rounded-lg p-1 text-[#687181] hover:text-[#B91C1C]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <p className="text-xs text-[#687181]">{don.shopName}</p>
                          <div className="mt-1.5 flex items-center justify-between text-xs">
                            <span className="font-medium text-[#1C2434]">
                              {formatMeasurementFromUnits(don.quantityUnits, {
                                unit: don.unit,
                                package_size: don.packageSize,
                                package_unit: don.packageUnit,
                              })}
                            </span>
                            <span className="font-bold text-[#C63D30]">FREE (৳0)</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Paid Items Grouped by Store */}
              {groupedByStore.map((group) => (
                <div key={group.shopId} className="space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#1C2434]">
                    <Store className="h-3.5 w-3.5 text-[#E85040]" />
                    <span>{group.shopName}</span>
                    <span className="font-normal text-[#687181]">· {group.shopArea}</span>
                  </div>

                  {group.storeItems.map((item) => {
                    const isEditing = editingListingId === item.listingId
                    const prodSpec = {
                      name: item.productName,
                      unit: item.unit,
                      package_size: item.packageSize,
                      package_unit: item.packageUnit,
                    }
                    return (
                      <div
                        key={item.listingId}
                        className="rounded-[14px] border border-[#E5E7EB] bg-[#F8F9FC]/60 p-3.5"
                      >
                        <div className="flex items-start gap-3">
                          <ProductVisual
                            productName={item.productName}
                            categoryName={item.categoryName}
                            size="sm"
                            className="h-14 w-14 shrink-0 rounded-xl"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <Link
                                to={`/marketplace/deal/${item.listingId}`}
                                onClick={closeCart}
                                className="line-clamp-1 text-sm font-semibold text-[#1C2434] hover:text-[#E85040]"
                              >
                                {item.productName}
                              </Link>
                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingListingId((prev) =>
                                      prev === item.listingId ? null : item.listingId,
                                    )
                                  }
                                  aria-label={`Edit ${item.productName}`}
                                  className="rounded-lg p-1 text-[#687181] hover:bg-white hover:text-[#E85040]"
                                >
                                  {isEditing ? (
                                    <X className="h-3.5 w-3.5" />
                                  ) : (
                                    <Pencil className="h-3.5 w-3.5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removeItem(item.listingId)}
                                  aria-label={`Remove ${item.productName}`}
                                  className="rounded-lg p-1 text-[#687181] hover:bg-white hover:text-[#B91C1C]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="mt-1.5 flex items-baseline justify-between gap-2 text-xs">
                              <span className="font-medium text-[#687181] tabular-nums">
                                {formatMeasurementFromUnits(item.quantityUnits, prodSpec)}
                              </span>
                              <span className="text-sm font-bold text-[#1C2434] tabular-nums">
                                {formatBdt(item.totalPrice)}
                              </span>
                            </div>
                          </div>
                        </div>

                        {isEditing && (
                          <div className="mt-3 border-t border-[#E5E7EB] pt-3">
                            <MeasurementPurchaseSelector
                              product={prodSpec}
                              discountedUnitPrice={item.discountedUnitPrice}
                              originalUnitPrice={item.originalUnitPrice}
                              maxAvailableUnits={item.maxAvailableUnits}
                              initialMode={item.inputMode}
                              initialRawValue={item.rawInput}
                              submitLabel="Save Update"
                              onSubmitSelection={(calc, mode, rawInput) =>
                                handleSaveEdit(item, {
                                  quantityUnits: calc.quantityUnits,
                                  grams: calc.grams,
                                  totalPrice: calc.totalPrice,
                                  originalTotalPrice: calc.originalTotalPrice,
                                  savingsAmount: calc.savingsAmount,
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
                </div>
              ))}
            </>
          ) : (
            /* Short 1-Page Checkout View */
            <div className="space-y-4">
              <div className="rounded-[14px] border border-[#E5E7EB] bg-[#F8F9FC] p-4 text-xs">
                <p className="font-bold text-[#1C2434]">1. Pickup Account</p>
                <p className="mt-1 text-sm font-semibold text-[#1C2434]">
                  {foodBank?.organization_name || profile?.full_name || user?.email}
                </p>
                <p className="text-[#687181]">{profile?.email}</p>
              </div>

              <div className="rounded-[14px] border border-[#E5E7EB] bg-white p-4">
                <label htmlFor="checkoutPickupNote" className="block text-xs font-bold text-[#1C2434]">
                  2. Pickup / Fulfillment Note (Optional)
                </label>
                <input
                  id="checkoutPickupNote"
                  type="text"
                  value={pickupNote}
                  onChange={(e) => setPickupNote(e.target.value)}
                  placeholder="e.g., Will arrive around 6:30 PM"
                  className="mt-2 min-h-[42px] w-full rounded-[10px] border border-[#E5E7EB] px-3 py-2 text-sm focus:border-[#E85040] focus:outline-none"
                />
              </div>

              <div className="rounded-[14px] border border-[#E5E7EB] bg-white p-4 text-xs">
                <p className="font-bold text-[#1C2434]">3. Order Items ({totalCount})</p>
                <div className="mt-2.5 space-y-2">
                  {items.map((item) => (
                    <div key={item.listingId} className="flex justify-between gap-2">
                      <span className="text-[#1C2434]">
                        {item.productName} ({formatMeasurementFromUnits(item.quantityUnits, {
                          unit: item.unit,
                          package_size: item.packageSize,
                          package_unit: item.packageUnit,
                        })})
                      </span>
                      <span className="font-semibold text-[#1C2434] tabular-nums">
                        {formatBdt(item.totalPrice)}
                      </span>
                    </div>
                  ))}
                  {donationItems.map((don) => (
                    <div key={don.offerId} className="flex justify-between gap-2 text-[#C63D30]">
                      <span>
                        {don.productName} (Donation · {don.quantityUnits} {don.unit})
                      </span>
                      <span className="font-bold">FREE</span>
                    </div>
                  ))}
                </div>
              </div>

              {items.length > 0 && (
                <div className="rounded-[14px] border border-[#E5E7EB] bg-[#F8F9FC] p-4 text-xs">
                  <p className="font-bold text-[#1C2434]">4. Payment Method</p>
                  <p className="mt-1 text-[#687181]">
                    Pay at store pickup (Cash / bKash / Nagad accepted in-store). Pricing, stock,
                    and expiration are re-verified on confirmation.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Order Summary */}
        {totalCount > 0 && (
          <div className="border-t border-[#E5E7EB] bg-white p-5">
            <div className="space-y-1.5 text-xs">
              {items.length > 0 && (
                <>
                  <div className="flex justify-between text-[#687181]">
                    <span>Subtotal</span>
                    <span className="tabular-nums">{formatBdt(totalOriginal)}</span>
                  </div>
                  {totalSavings > 0 && (
                    <div className="flex justify-between font-semibold text-[#E85040]">
                      <span>Discount Savings</span>
                      <span className="tabular-nums">-{formatBdt(totalSavings)}</span>
                    </div>
                  )}
                </>
              )}
              {donationItems.length > 0 && (
                <div className="flex justify-between font-medium text-[#C63D30]">
                  <span>Donations ({donationItems.length})</span>
                  <span>৳0 (FREE)</span>
                </div>
              )}
              <div className="flex justify-between border-t border-[#E5E7EB] pt-2 text-base font-bold text-[#1C2434]">
                <span>Total Payable</span>
                <span className="tabular-nums">{formatBdt(totalPayable)}</span>
              </div>
            </div>

            {step === 'cart' ? (
              !user ? (
                <Link
                  to="/auth"
                  onClick={closeCart}
                  className="mt-4 flex min-h-[46px] w-full items-center justify-center rounded-[10px] bg-[#E85040] px-4 text-sm font-semibold text-white hover:bg-[#C63D30]"
                >
                  Sign In to Checkout
                </Link>
              ) : (
                <button
                  type="button"
                  disabled={editingListingId !== null}
                  onClick={() => setStep('checkout')}
                  className="mt-4 flex min-h-[46px] w-full items-center justify-center rounded-[10px] bg-[#E85040] px-4 text-sm font-semibold text-white hover:bg-[#C63D30] disabled:opacity-50"
                >
                  {editingListingId !== null ? 'Save item edit first' : 'Proceed to Checkout'}
                </button>
              )
            ) : (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleConfirmCheckout()}
                className="mt-4 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[10px] bg-[#E85040] px-4 text-sm font-semibold text-white hover:bg-[#C63D30] disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                Confirm Order
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
