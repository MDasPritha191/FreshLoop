import { Check, ReceiptText, X } from 'lucide-react'
import { useState } from 'react'
import { EmptyState } from '../../components/ui/EmptyState'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { useToast } from '../../context/useToast'
import { supabase } from '../../lib/supabase'
import type { DiscountListing, Product } from '../../types/database'
import { formatBdt } from '../halkhata/halkhataUtils'
import type { ShopDiscountOrderRow } from '../marketplace/ShopDealsPanel'

interface SellerOrdersSectionProps {
  products: Product[]
  listings: DiscountListing[]
  orders: ShopDiscountOrderRow[]
  onDataChanged: () => Promise<void>
}

/**
 * Seller Customer Order fulfillment queue (confirm pickup or release stock cleanly).
 */
export function SellerOrdersSection({
  products,
  listings,
  orders,
  onDataChanged,
}: SellerOrdersSectionProps) {
  const { showToast } = useToast()
  const [filter, setFilter] = useState<'reserved' | 'picked_up' | 'all'>('reserved')
  const [busyId, setBusyId] = useState<string | null>(null)

  const productMap = new Map(products.map((p) => [p.id, p]))
  const listingMap = new Map(listings.map((l) => [l.id, l]))

  const visibleOrders = orders.filter((o) =>
    filter === 'all' ? true : o.status === filter,
  )

  const handleOrderRpc = async (
    orderId: string,
    rpc: 'confirm_discount_pickup' | 'cancel_discount_order',
    title: string,
  ) => {
    if (!supabase) return
    setBusyId(orderId)
    const { error } = await supabase.rpc(rpc, { p_order_id: orderId })
    setBusyId(null)
    if (error) {
      showToast({ title: 'Action failed', description: error.message, variant: 'error' })
      return
    }
    showToast({ title, variant: 'coral' })
    await onDataChanged()
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#1C2434]">Orders</h1>
        <p className="text-sm text-[#687181]">
          Confirm customer pickups in-store to finalize stock deduction.
        </p>
      </div>

      <div className="flex gap-2">
        {(
          [
            { id: 'reserved', label: 'Pending Pickup' },
            { id: 'picked_up', label: 'Completed' },
            { id: 'all', label: 'All Orders' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`min-h-[38px] rounded-[10px] border px-4 py-1.5 text-xs font-semibold ${
              filter === tab.id
                ? 'border-[#E85040] bg-[#E85040] text-white'
                : 'border-[#E5E7EB] bg-white text-[#687181]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {visibleOrders.length === 0 ? (
        <EmptyState
          icon={ReceiptText}
          title="No orders here"
          description="Customer reservations for your selling posts will appear here."
        />
      ) : (
        <div className="space-y-3">
          {visibleOrders.map((order) => {
            const listing = listingMap.get(order.listing_id)
            const prod = listing ? productMap.get(listing.product_id) : undefined
            return (
              <div
                key={order.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E5E7EB] bg-white p-5 sm:flex-row sm:items-center"
              >
                <div className="space-y-1 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-[#F8F9FC] px-2 py-0.5 font-mono font-bold text-[#1C2434]">
                      {order.order_code}
                    </span>
                    <span className="text-sm font-bold text-[#1C2434]">
                      {prod?.name ?? 'Order Item'}
                    </span>
                    <StatusBadge
                      label={order.status === 'reserved' ? 'Ready for Pickup' : order.status.replace('_', ' ')}
                      tone={
                        order.status === 'picked_up'
                          ? 'coral'
                          : order.status === 'reserved'
                            ? 'warning'
                            : 'neutral'
                      }
                    />
                  </div>
                  <p className="text-[#687181]">
                    Customer: <strong className="text-[#1C2434]">{order.customer?.full_name || 'Customer'}</strong> ·{' '}
                    {Number(order.quantity)} {prod?.unit ?? 'units'} · Total:{' '}
                    <strong className="text-[#1C2434] tabular-nums">
                      {formatBdt(Number(order.total_amount))}
                    </strong>
                  </p>
                </div>

                {order.status === 'reserved' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busyId === order.id}
                      onClick={() =>
                        void handleOrderRpc(order.id, 'confirm_discount_pickup', 'Order confirmed')
                      }
                      className="inline-flex items-center gap-1 rounded-[10px] bg-[#E85040] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#C63D30]"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Confirm Pickup
                    </button>
                    <button
                      type="button"
                      disabled={busyId === order.id}
                      onClick={() =>
                        void handleOrderRpc(order.id, 'cancel_discount_order', 'Order canceled')
                      }
                      className="inline-flex items-center gap-1 rounded-[10px] border border-red-200 px-3 py-2 text-xs font-semibold text-[#B91C1C]"
                    >
                      <X className="h-3.5 w-3.5" />
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
