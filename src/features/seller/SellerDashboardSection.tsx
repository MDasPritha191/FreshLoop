import {
  AlertTriangle,
  BarChart3,
  ChevronDown,
  ChevronRight,
  Clock,
  HeartHandshake,
  Package,
  Plus,
  ShoppingBag,
  Tag,
} from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { StatusBadge } from '../../components/ui/StatusBadge'
import type {
  BatchRiskAction,
  Category,
  DiscountListing,
  DonationOffer,
  InventoryBatch,
  Product,
  SalesTransaction,
  Shop,
} from '../../types/database'
import { ShopImpactPanel } from '../analytics/ShopImpactPanel'
import type { ShopDonationClaimRow } from '../donations/ShopDonationsPanel'
import { assessBatchesRisk } from '../expiry-risk/riskPredictionEngine'
import { formatBdt, getDaysUntilExpiry } from '../halkhata/halkhataUtils'
import type { ShopDiscountOrderRow } from '../marketplace/ShopDealsPanel'

interface SellerDashboardSectionProps {
  shop: Shop
  categories: Category[]
  products: Product[]
  batches: InventoryBatch[]
  sales: SalesTransaction[]
  riskActions: BatchRiskAction[]
  listings: DiscountListing[]
  orders: ShopDiscountOrderRow[]
  donationOffers: DonationOffer[]
  donationClaims: ShopDonationClaimRow[]
  onOpenSellModal: (batchId?: string, discountPct?: number) => void
  onOpenDonateModal: (batchId?: string) => void
}

/**
 * Organized Seller Homepage (Section 12.2 & 12.3):
 * - "Welcome back, [Store Name]" + 3 Quick Actions
 * - Maximum 4 primary summary cards
 * - Products Requiring Attention + Recent Orders + Inventory Overview + Expandable Analytics
 */
export function SellerDashboardSection({
  shop,
  categories,
  products,
  batches,
  sales,
  riskActions,
  listings,
  orders,
  donationOffers,
  donationClaims,
  onOpenSellModal,
  onOpenDonateModal,
}: SellerDashboardSectionProps) {
  const navigate = useNavigate()
  const [showAnalytics, setShowAnalytics] = useState(false)

  const productMap = new Map(products.map((p) => [p.id, p]))
  const activeBatches = batches.filter(
    (b) => b.status === 'active' && getDaysUntilExpiry(b.expiry_date) >= 0 && Number(b.available_quantity) > 0,
  )
  const activeListings = listings.filter((l) => l.status === 'active')
  const expiringSoonBatches = activeBatches.filter(
    (b) => getDaysUntilExpiry(b.expiry_date) <= shop.warning_threshold_days,
  )
  const pendingOrders = orders.filter((o) => o.status === 'reserved')

  const riskAssessments = assessBatchesRisk({
    batches,
    products,
    categories,
    sales,
    criticalThresholdDays: shop.critical_threshold_days,
    warningThresholdDays: shop.warning_threshold_days,
  })

  const attentionItems = riskAssessments
    .filter((a) => a.riskLevel !== 'Low Risk' && a.riskLevel !== 'Expired' && a.batch.available_quantity > 0)
    .slice(0, 6)

  const summaryCards = [
    {
      label: 'Available Stock Batches',
      value: String(activeBatches.length),
      icon: Package,
      to: '/shop?tab=stock',
    },
    {
      label: 'Active Listings',
      value: String(activeListings.length),
      icon: Tag,
      to: '/shop?tab=deals',
    },
    {
      label: 'Expiring Soon',
      value: String(expiringSoonBatches.length),
      icon: Clock,
      to: '/shop?tab=expiring',
    },
    {
      label: 'Pending Orders',
      value: String(pendingOrders.length),
      icon: ShoppingBag,
      to: '/shop?tab=orders',
    },
  ]

  return (
    <div className="space-y-6">
      {/* Welcome & 3 Quick Actions */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E5E7EB] bg-white p-5 sm:flex-row sm:items-center sm:p-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1C2434]">
            Welcome back, {shop.name}
          </h1>
          <p className="mt-0.5 text-sm text-[#687181]">
            Manage your inventory, expiring items, selling posts, and surplus donations.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => navigate('/shop?tab=stock')}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-[10px] bg-[#E85040] px-4 text-xs font-semibold text-white hover:bg-[#C63D30] sm:text-sm"
          >
            <Plus className="h-4 w-4" />
            Add Stock
          </button>
          <button
            type="button"
            onClick={() => onOpenSellModal()}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-[10px] border border-[#E5E7EB] bg-white px-3.5 text-xs font-semibold text-[#1C2434] hover:bg-[#F8F9FC] sm:text-sm"
          >
            <Tag className="h-4 w-4 text-[#E85040]" />
            Create Sell Post
          </button>
          <button
            type="button"
            onClick={() => onOpenDonateModal()}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-[10px] border border-[#E85040]/30 bg-[#FDECE7] px-3.5 text-xs font-semibold text-[#C63D30] hover:bg-[#E85040] hover:text-white sm:text-sm"
          >
            <HeartHandshake className="h-4 w-4" />
            Create Donation
          </button>
        </div>
      </div>

      {/* Maximum 4 Compact Summary Cards */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        {summaryCards.map((card) => {
          const Icon = card.icon
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => navigate(card.to)}
              className="flex items-center justify-between rounded-2xl border border-[#E5E7EB] bg-white p-4 text-left hover:border-[#E85040]/40"
            >
              <div>
                <p className="text-xs font-medium text-[#687181]">{card.label}</p>
                <p className="mt-1 text-2xl font-bold text-[#1C2434] tabular-nums">{card.value}</p>
              </div>
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FDECE7] text-[#E85040]">
                <Icon className="h-5 w-5" />
              </span>
            </button>
          )
        })}
      </div>

      {/* 1. Products Requiring Attention */}
      <section className="rounded-2xl border border-[#E5E7EB] bg-white p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-[#F59E0B]" />
            <h2 className="text-lg font-bold text-[#1C2434]">Products Requiring Attention</h2>
          </div>
          <button
            type="button"
            onClick={() => navigate('/shop?tab=expiring')}
            className="text-xs font-semibold text-[#E85040] hover:underline"
          >
            Manage Expiration →
          </button>
        </div>

        {attentionItems.length === 0 ? (
          <p className="mt-4 text-sm text-[#687181]">
            All active stock batches look healthy right now.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-[#E5E7EB]">
            {attentionItems.map((item) => {
              const hasActiveListing = activeListings.some((l) => l.batch_id === item.batch.id)
              return (
                <div
                  key={item.batch.id}
                  className="flex flex-col justify-between gap-3 py-3 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[#1C2434]">{item.product.name}</span>
                      <StatusBadge
                        label={
                          item.daysRemaining === 0
                            ? 'Expiring Today'
                            : `${item.daysRemaining}d left`
                        }
                        tone={item.daysRemaining <= 1 ? 'danger' : 'warning'}
                      />
                    </div>
                    <p className="mt-0.5 text-xs text-[#687181]">
                      Remaining: <strong>{Number(item.batch.available_quantity)} {item.product.unit}</strong> · Expires {item.batch.expiry_date}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {hasActiveListing ? (
                      <button
                        type="button"
                        onClick={() => navigate('/shop?tab=deals')}
                        className="rounded-lg border border-[#E85040]/30 bg-[#FDECE7] px-3 py-1.5 text-xs font-semibold text-[#C63D30]"
                      >
                        Increase Discount
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenSellModal(item.batch.id, item.recommendedDiscountPct ?? 30)
                        }
                        className="rounded-lg bg-[#E85040] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#C63D30]"
                      >
                        Sell
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenDonateModal(item.batch.id)}
                      className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C2434] hover:bg-[#F8F9FC]"
                    >
                      Donate
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/shop?tab=stock')}
                      className="rounded-lg border border-[#E5E7EB] bg-[#F8F9FC] px-3 py-1.5 text-xs font-semibold text-[#687181]"
                    >
                      View Stock
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* 2. Recent Orders & Inventory Overview */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#1C2434]">Recent Orders</h2>
            <button
              type="button"
              onClick={() => navigate('/shop?tab=orders')}
              className="text-xs font-semibold text-[#E85040] hover:underline"
            >
              View All →
            </button>
          </div>
          {orders.length === 0 ? (
            <p className="mt-4 text-sm text-[#687181]">No customer orders yet.</p>
          ) : (
            <div className="mt-3 divide-y divide-[#E5E7EB]">
              {orders.slice(0, 4).map((ord) => {
                const prod = products.find((p) =>
                  listings.some((l) => l.id === ord.listing_id && l.product_id === p.id),
                )
                return (
                  <div key={ord.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                    <div>
                      <p className="font-semibold text-[#1C2434]">
                        {ord.order_code} · {prod?.name ?? 'Order'}
                      </p>
                      <p className="text-[#687181]">
                        {ord.customer?.full_name || 'Customer'} · {Number(ord.quantity)}{' '}
                        {prod?.unit ?? 'units'}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-[#1C2434] tabular-nums">
                        {formatBdt(Number(ord.total_amount))}
                      </p>
                      <p className="text-[11px] text-[#687181] capitalize">{ord.status.replace('_', ' ')}</p>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#1C2434]">Inventory &amp; Recent Activity</h2>
            <button
              type="button"
              onClick={() => navigate('/shop?tab=stock')}
              className="text-xs font-semibold text-[#E85040] hover:underline"
            >
              My Stock →
            </button>
          </div>
          <div className="mt-3 divide-y divide-[#E5E7EB]">
            {activeBatches.slice(0, 4).map((b) => {
              const p = productMap.get(b.product_id)
              return (
                <div key={b.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                  <div>
                    <p className="font-semibold text-[#1C2434]">{p?.name ?? 'Item'}</p>
                    <p className="text-[#687181]">Batch {b.batch_code} · Exp {b.expiry_date}</p>
                  </div>
                  <span className="font-bold text-[#1C2434] tabular-nums">
                    {Number(b.available_quantity)} {p?.unit ?? ''}
                  </span>
                </div>
              )
            })}
            {activeBatches.length === 0 && (
              <p className="py-4 text-sm text-[#687181]">No active inventory batches yet.</p>
            )}
          </div>
        </section>
      </div>

      {/* Expandable Sales & Impact Analytics Accordion */}
      <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
        <button
          type="button"
          onClick={() => setShowAnalytics((prev) => !prev)}
          className="flex w-full items-center justify-between text-left"
        >
          <span className="inline-flex items-center gap-2 text-sm font-bold text-[#1C2434]">
            <BarChart3 className="h-4 w-4 text-[#E85040]" />
            Sales &amp; Impact Analytics
          </span>
          {showAnalytics ? (
            <ChevronDown className="h-4 w-4 text-[#687181]" />
          ) : (
            <ChevronRight className="h-4 w-4 text-[#687181]" />
          )}
        </button>

        {showAnalytics && (
          <div className="mt-5 border-t border-[#E5E7EB] pt-5">
            <ShopImpactPanel
              shop={shop}
              products={products}
              batches={batches}
              sales={sales}
              discountListings={listings}
              discountOrders={orders}
              donationOffers={donationOffers}
              donationClaims={donationClaims}
              riskActions={riskActions}
            />
          </div>
        )}
      </div>
    </div>
  )
}
