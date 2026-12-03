import {
  CheckCircle2,
  Clock,
  HeartHandshake,
  ReceiptText,
  ShoppingBag,
  Star,
  XCircle,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ConfirmationDialog } from '../components/ui/ConfirmationDialog'
import { EmptyState } from '../components/ui/EmptyState'
import { ListRowsSkeleton } from '../components/ui/LoadingSkeleton'
import { StatusBadge } from '../components/ui/StatusBadge'
import { useAuth } from '../context/useAuth'
import { useToast } from '../context/useToast'
import { formatBdt } from '../features/halkhata/halkhataUtils'
import { unwrapOne } from '../features/marketplace/marketplaceData'
import { formatMeasurementFromUnits } from '../features/marketplace/weightPricingUtils'
import { supabase } from '../lib/supabase'
import type {
  DiscountListing,
  DiscountOrder,
  DonationClaim,
  DonationOffer,
  Product,
  Shop,
} from '../types/database'

interface OrderHistoryRow extends DiscountOrder {
  listing:
    | (Pick<DiscountListing, 'id' | 'pickup_instructions' | 'product_id'> & {
        product: Pick<Product, 'id' | 'name' | 'unit' | 'package_size' | 'package_unit'> | null
      })
    | null
  shop: Pick<Shop, 'id' | 'name' | 'area' | 'address' | 'phone'> | null
}

interface ClaimHistoryRow extends DonationClaim {
  offer:
    | (Pick<DonationOffer, 'id' | 'collection_deadline' | 'pickup_instructions' | 'product_id'> & {
        product: Pick<Product, 'id' | 'name' | 'unit' | 'package_size' | 'package_unit'> | null
      })
    | null
  shop: Pick<Shop, 'id' | 'name' | 'area' | 'address' | 'phone'> | null
}

type OrderTab = 'active' | 'completed' | 'canceled'

function OrderStatusTimeline({ steps, currentStep }: { steps: string[]; currentStep: number }) {
  return (
    <div className="mt-3 flex items-center gap-1.5 text-[11px]">
      {steps.map((label, idx) => {
        const done = idx <= currentStep
        return (
          <div key={label} className="flex items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${
                done ? 'bg-[#FDECE7] text-[#C63D30]' : 'bg-[#F8F9FC] text-[#687181]'
              }`}
            >
              {label}
            </span>
            {idx < steps.length - 1 && <span className="text-[#E5E7EB]">→</span>}
          </div>
        )
      })}
    </div>
  )
}

/**
 * Unified Order History page (/orders) for Customers and Organizations
 * featuring Active | Completed | Canceled tabs, status timelines, and rating actions.
 */
export function OrdersPage() {
  const { user, profile, foodBank } = useAuth()
  const { showToast } = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const tabParam = searchParams.get('tab')
  const activeTab: OrderTab =
    tabParam === 'completed' || tabParam === 'canceled' ? tabParam : 'active'

  const [orders, setOrders] = useState<OrderHistoryRow[]>([])
  const [claims, setClaims] = useState<ClaimHistoryRow[]>([])
  const [loading, setLoading] = useState(true)
  const [confirmCancelOrder, setConfirmCancelOrder] = useState<OrderHistoryRow | null>(null)
  const [confirmCancelClaim, setConfirmCancelClaim] = useState<ClaimHistoryRow | null>(null)
  const [busyCancel, setBusyCancel] = useState(false)

  const loadHistory = useCallback(async () => {
    const client = supabase
    if (!client || !user) {
      setLoading(false)
      return
    }

    const [ordersRes, claimsRes] = await Promise.all([
      client
        .from('discount_orders')
        .select(
          '*, listing:discount_listings(id, pickup_instructions, product_id, product:products(id, name, unit, package_size, package_unit)), shop:shops(id, name, area, address, phone)',
        )
        .eq('customer_id', user.id)
        .order('created_at', { ascending: false }),
      profile?.role === 'food_bank' && foodBank?.id
        ? client
            .from('donation_claims')
            .select(
              '*, offer:donation_offers(id, collection_deadline, pickup_instructions, product_id, product:products(id, name, unit, package_size, package_unit)), shop:shops(id, name, area, address, phone)',
            )
            .eq('food_bank_id', foodBank.id)
            .order('created_at', { ascending: false })
        : Promise.resolve({ data: [] as ClaimHistoryRow[] }),
    ])

    const rawOrders = (ordersRes.data ?? []) as Array<
      DiscountOrder & {
        listing:
          | (Pick<DiscountListing, 'id' | 'pickup_instructions' | 'product_id'> & {
              product:
                | Pick<Product, 'id' | 'name' | 'unit' | 'package_size' | 'package_unit'>
                | Pick<Product, 'id' | 'name' | 'unit' | 'package_size' | 'package_unit'>[]
                | null
            })
          | null
        shop: OrderHistoryRow['shop'] | OrderHistoryRow['shop'][]
      }
    >

    setOrders(
      rawOrders.map((o) => {
        const l = unwrapOne(o.listing)
        return {
          ...o,
          listing: l ? { ...l, product: unwrapOne(l.product) } : null,
          shop: unwrapOne(o.shop),
        }
      }),
    )

    const rawClaims = (claimsRes.data ?? []) as Array<
      DonationClaim & {
        offer:
          | (Pick<DonationOffer, 'id' | 'collection_deadline' | 'pickup_instructions' | 'product_id'> & {
              product:
                | Pick<Product, 'id' | 'name' | 'unit' | 'package_size' | 'package_unit'>
                | Pick<Product, 'id' | 'name' | 'unit' | 'package_size' | 'package_unit'>[]
                | null
            })
          | null
        shop: ClaimHistoryRow['shop'] | ClaimHistoryRow['shop'][]
      }
    >

    setClaims(
      rawClaims.map((c) => {
        const off = unwrapOne(c.offer)
        return {
          ...c,
          offer: off ? { ...off, product: unwrapOne(off.product) } : null,
          shop: unwrapOne(c.shop),
        }
      }),
    )

    setLoading(false)
  }, [foodBank, profile?.role, user])

  useEffect(() => {
    void Promise.resolve().then(() => loadHistory())
  }, [loadHistory])

  if (!user) {
    return (
      <EmptyState
        icon={ReceiptText}
        title="Sign in to view your orders"
        description="Track active pickups, completed orders, and store reviews here."
        actionLabel="Sign In"
        actionTo="/auth"
      />
    )
  }

  const filteredOrders = orders.filter((o) => {
    if (activeTab === 'active') return o.status === 'reserved'
    if (activeTab === 'completed') return o.status === 'picked_up'
    return o.status === 'cancelled' || o.status === 'expired'
  })

  const filteredClaims = claims.filter((c) => {
    if (activeTab === 'active') {
      return c.status === 'pending_approval' || c.status === 'approved_reserved'
    }
    if (activeTab === 'completed') return c.status === 'collected'
    return c.status === 'rejected' || c.status === 'cancelled'
  })

  const handleConfirmCancelOrder = async () => {
    if (!supabase || !confirmCancelOrder) return
    setBusyCancel(true)
    const { error } = await supabase.rpc('cancel_discount_order', {
      p_order_id: confirmCancelOrder.id,
    })
    setBusyCancel(false)
    setConfirmCancelOrder(null)
    if (error) {
      showToast({ title: 'Could not cancel order', description: error.message, variant: 'error' })
      return
    }
    showToast({ title: 'Order canceled', description: 'Reserved stock returned to store.' })
    await loadHistory()
  }

  const handleConfirmCancelClaim = async () => {
    if (!supabase || !confirmCancelClaim) return
    setBusyCancel(true)
    const { error } = await supabase.rpc('cancel_donation_claim', {
      p_claim_id: confirmCancelClaim.id,
    })
    setBusyCancel(false)
    setConfirmCancelClaim(null)
    if (error) {
      showToast({ title: 'Could not cancel claim', description: error.message, variant: 'error' })
      return
    }
    showToast({ title: 'Claim canceled', description: 'Donation claim canceled.' })
    await loadHistory()
  }

  const totalCountInTab = filteredOrders.length + filteredClaims.length

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#1C2434] sm:text-[28px]">
          My Orders
        </h1>
        <p className="text-sm text-[#687181]">
          Track pickup progress, view order codes, and rate stores after pickup.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-[#E5E7EB] pb-3">
        {(
          [
            { id: 'active', label: 'Active' },
            { id: 'completed', label: 'Completed' },
            { id: 'canceled', label: 'Canceled' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSearchParams(tab.id === 'active' ? {} : { tab: tab.id })}
            className={`min-h-[40px] rounded-[10px] px-4 py-2 text-xs font-semibold sm:text-sm ${
              activeTab === tab.id
                ? 'bg-[#E85040] text-white'
                : 'bg-white text-[#687181] border border-[#E5E7EB] hover:text-[#1C2434]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <ListRowsSkeleton count={4} />
      ) : totalCountInTab === 0 ? (
        <EmptyState
          icon={ReceiptText}
          title={`No ${activeTab} orders`}
          description={
            activeTab === 'active'
              ? 'Explore discounted products or surplus donations to place an order.'
              : 'Orders in this category will appear here.'
          }
          actionLabel={activeTab === 'active' ? 'Explore Marketplace' : undefined}
          actionTo={activeTab === 'active' ? '/marketplace' : undefined}
        />
      ) : (
        <div className="space-y-3">
          {/* Donation Claims (for Organizations) */}
          {filteredClaims.map((claim) => {
            const prod = claim.offer?.product ?? null
            const stepIndex =
              claim.status === 'pending_approval'
                ? 0
                : claim.status === 'approved_reserved'
                  ? 1
                  : claim.status === 'collected'
                    ? 2
                    : -1
            return (
              <div
                key={`claim-${claim.id}`}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E5E7EB] bg-white p-5 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-lg bg-[#FDECE7] px-2 py-0.5 font-mono text-xs font-bold text-[#C63D30]">
                      {claim.claim_code}
                    </span>
                    <StatusBadge icon={HeartHandshake} label="Donation · FREE" tone="peach" />
                    <StatusBadge
                      icon={
                        claim.status === 'collected'
                          ? CheckCircle2
                          : claim.status === 'cancelled' || claim.status === 'rejected'
                            ? XCircle
                            : Clock
                      }
                      label={claim.status.replace('_', ' ')}
                      tone={
                        claim.status === 'collected'
                          ? 'coral'
                          : claim.status === 'approved_reserved'
                            ? 'warning'
                            : claim.status === 'pending_approval'
                              ? 'neutral'
                              : 'danger'
                      }
                    />
                  </div>

                  <p className="mt-2 text-base font-bold text-[#1C2434]">
                    {prod?.name ?? 'Surplus Donation'}
                  </p>
                  <p className="text-xs text-[#687181]">
                    {claim.shop?.name} ·{' '}
                    {prod
                      ? formatMeasurementFromUnits(Number(claim.quantity), prod)
                      : `${Number(claim.quantity)} units`}{' '}
                    · Total: <strong className="text-[#C63D30]">৳0 (FREE)</strong>
                  </p>

                  {stepIndex >= 0 && (
                    <OrderStatusTimeline
                      steps={['Requested', 'Approved', 'Collected']}
                      currentStep={stepIndex}
                    />
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {claim.offer && (
                    <Link
                      to={`/redistribution/offer/${claim.offer.id}`}
                      className="rounded-[10px] border border-[#E5E7EB] px-3.5 py-2 text-xs font-semibold text-[#1C2434] hover:bg-[#F8F9FC]"
                    >
                      View Details
                    </Link>
                  )}
                  {(claim.status === 'pending_approval' || claim.status === 'approved_reserved') && (
                    <button
                      type="button"
                      onClick={() => setConfirmCancelClaim(claim)}
                      className="rounded-[10px] border border-red-200 px-3.5 py-2 text-xs font-semibold text-[#B91C1C] hover:bg-red-50"
                    >
                      Cancel
                    </button>
                  )}
                  {claim.status === 'collected' && claim.shop && (
                    <Link
                      to={`/stores/${claim.shop.id}?tab=reviews`}
                      className="inline-flex items-center gap-1 rounded-[10px] bg-[#FDECE7] px-3.5 py-2 text-xs font-semibold text-[#C63D30]"
                    >
                      <Star className="h-3.5 w-3.5 fill-[#F59E0B] text-[#F59E0B]" />
                      Rate Store
                    </Link>
                  )}
                </div>
              </div>
            )
          })}

          {/* Discount Orders */}
          {filteredOrders.map((order) => {
            const prod = order.listing?.product ?? null
            const stepIndex =
              order.status === 'reserved' ? 1 : order.status === 'picked_up' ? 2 : -1
            return (
              <div
                key={`ord-${order.id}`}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E5E7EB] bg-white p-5 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-lg bg-[#F8F9FC] px-2 py-0.5 font-mono text-xs font-bold text-[#1C2434]">
                      {order.order_code}
                    </span>
                    <StatusBadge
                      icon={
                        order.status === 'picked_up'
                          ? CheckCircle2
                          : order.status === 'reserved'
                            ? ShoppingBag
                            : XCircle
                      }
                      label={
                        order.status === 'reserved'
                          ? 'Ready for Pickup'
                          : order.status === 'picked_up'
                            ? 'Picked Up'
                            : order.status
                      }
                      tone={
                        order.status === 'picked_up'
                          ? 'coral'
                          : order.status === 'reserved'
                            ? 'warning'
                            : 'danger'
                      }
                    />
                  </div>

                  <p className="mt-2 text-base font-bold text-[#1C2434]">
                    {prod?.name ?? 'Grocery Order'}
                  </p>
                  <p className="text-xs text-[#687181]">
                    {order.shop?.name} ·{' '}
                    {prod
                      ? formatMeasurementFromUnits(Number(order.quantity), prod)
                      : `${Number(order.quantity)} units`}{' '}
                    · Total:{' '}
                    <strong className="text-[#1C2434] tabular-nums">
                      {formatBdt(Number(order.total_amount))}
                    </strong>
                  </p>
                  <p className="mt-1 text-xs text-[#687181]">
                    Ordered {new Date(order.created_at).toLocaleDateString('en-BD', { dateStyle: 'medium' })}
                  </p>

                  {stepIndex >= 0 && (
                    <OrderStatusTimeline
                      steps={['Reserved', 'Ready for Pickup', 'Completed']}
                      currentStep={stepIndex}
                    />
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {order.listing && (
                    <Link
                      to={`/marketplace/deal/${order.listing.id}`}
                      className="rounded-[10px] border border-[#E5E7EB] px-3.5 py-2 text-xs font-semibold text-[#1C2434] hover:bg-[#F8F9FC]"
                    >
                      View Details
                    </Link>
                  )}

                  {order.status === 'reserved' && (
                    <button
                      type="button"
                      onClick={() => setConfirmCancelOrder(order)}
                      className="rounded-[10px] border border-red-200 px-3.5 py-2 text-xs font-semibold text-[#B91C1C] hover:bg-red-50"
                    >
                      Cancel
                    </button>
                  )}

                  {order.status === 'picked_up' && order.shop && (
                    <>
                      <Link
                        to={`/stores/${order.shop.id}?tab=reviews`}
                        className="inline-flex items-center gap-1 rounded-[10px] bg-[#FDECE7] px-3.5 py-2 text-xs font-semibold text-[#C63D30]"
                      >
                        <Star className="h-3.5 w-3.5 fill-[#F59E0B] text-[#F59E0B]" />
                        Rate Store
                      </Link>
                      {order.listing && (
                        <Link
                          to={`/marketplace/deal/${order.listing.id}`}
                          className="rounded-[10px] border border-[#E5E7EB] px-3.5 py-2 text-xs font-semibold text-[#1C2434] hover:bg-[#F8F9FC]"
                        >
                          Rate Product
                        </Link>
                      )}
                    </>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <ConfirmationDialog
        open={Boolean(confirmCancelOrder)}
        destructive
        busy={busyCancel}
        title="Cancel this order?"
        description={`Cancel ${confirmCancelOrder?.order_code ?? ''}? Reserved stock will be returned to the store immediately.`}
        confirmLabel="Cancel Order"
        onConfirm={handleConfirmCancelOrder}
        onCancel={() => setConfirmCancelOrder(null)}
      />

      <ConfirmationDialog
        open={Boolean(confirmCancelClaim)}
        destructive
        busy={busyCancel}
        title="Cancel donation claim?"
        description={`Cancel donation claim ${confirmCancelClaim?.claim_code ?? ''}?`}
        confirmLabel="Cancel Claim"
        onConfirm={handleConfirmCancelClaim}
        onCancel={() => setConfirmCancelClaim(null)}
      />
    </div>
  )
}
