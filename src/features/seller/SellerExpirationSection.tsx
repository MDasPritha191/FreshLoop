import { Clock, Lock } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { EmptyState } from '../../components/ui/EmptyState'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { useAuth } from '../../context/useAuth'
import { useToast } from '../../context/useToast'
import { supabase } from '../../lib/supabase'
import type {
  DiscountListing,
  InventoryBatch,
  Product,
  Shop,
} from '../../types/database'
import { getDaysUntilExpiry } from '../halkhata/halkhataUtils'

interface SellerExpirationSectionProps {
  shop: Shop
  products: Product[]
  batches: InventoryBatch[]
  listings: DiscountListing[]
  onDataChanged: () => Promise<void>
  onOpenSellModal: (batchId: string) => void
  onOpenDonateModal: (batchId: string) => void
}

type ExpiryTab = 'today' | '3d' | '7d' | 'upcoming' | 'expired'

/**
 * Dedicated Expiration Management page (Section 15.3):
 * Organizes batches by urgency while enforcing hard blocks on expired items.
 */
export function SellerExpirationSection({
  shop,
  products,
  batches,
  listings,
  onDataChanged,
  onOpenSellModal,
  onOpenDonateModal,
}: SellerExpirationSectionProps) {
  const { user } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const [activeTab, setActiveTab] = useState<ExpiryTab>('today')
  const [busyId, setBusyId] = useState<string | null>(null)

  const productMap = new Map(products.map((p) => [p.id, p]))
  const activeListings = listings.filter((l) => l.status === 'active')

  const visibleBatches = batches.filter((b) => {
    if (Number(b.physical_quantity) <= 0) return false
    const days = getDaysUntilExpiry(b.expiry_date)
    const isExp = b.status === 'expired' || days < 0
    if (activeTab === 'expired') return isExp
    if (isExp) return false
    if (activeTab === 'today') return days === 0
    if (activeTab === '3d') return days >= 1 && days <= 3
    if (activeTab === '7d') return days >= 4 && days <= 7
    return days > 7
  })

  const handleWriteOffExpired = async (batch: InventoryBatch) => {
    if (!supabase || !user) return
    setBusyId(batch.id)
    await supabase.from('batch_risk_actions').insert({
      shop_id: shop.id,
      batch_id: batch.id,
      product_id: batch.product_id,
      action_type: 'discarded_expired',
      quantity_flagged: Number(batch.available_quantity),
      status: 'completed',
      notes: 'Expired batch removed from active inventory',
      created_by: user.id,
    })
    await supabase
      .from('inventory_batches')
      .update({
        physical_quantity: Number(batch.reserved_quantity),
        status: 'expired',
      })
      .eq('id', batch.id)
    setBusyId(null)
    showToast({ title: 'Expired stock logged', description: 'Removed safely from sellable stock.' })
    await onDataChanged()
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1C2434]">Expiring Soon</h1>
          <p className="text-sm text-[#687181]">
            Custom store alerts: Critical ≤ {shop.critical_threshold_days}d · Warning ≤{' '}
            {shop.warning_threshold_days}d. Expired products are locked automatically.
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate('/shop?tab=settings')}
          className="rounded-[10px] border border-[#E5E7EB] bg-white px-3.5 py-2 text-xs font-semibold text-[#1C2434] hover:bg-[#F8F9FC]"
        >
          Alert Thresholds
        </button>
      </div>

      {/* Urgency Tabs */}
      <div className="flex flex-wrap gap-2 rounded-2xl border border-[#E5E7EB] bg-white p-2">
        {(
          [
            { id: 'today', label: 'Expiring Today' },
            { id: '3d', label: 'Within 3 Days' },
            { id: '7d', label: 'Within 7 Days' },
            { id: 'upcoming', label: 'Upcoming' },
            { id: 'expired', label: 'Expired' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`min-h-[38px] rounded-[10px] px-3.5 py-1.5 text-xs font-semibold sm:text-sm ${
              activeTab === tab.id
                ? 'bg-[#E85040] text-white'
                : 'text-[#687181] hover:bg-[#F8F9FC] hover:text-[#1C2434]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {visibleBatches.length === 0 ? (
        <EmptyState
          icon={Clock}
          title="No items in this urgency window"
          description="Great news — nothing requires action in this expiration window."
        />
      ) : (
        <div className="space-y-3">
          {visibleBatches.map((batch) => {
            const prod = productMap.get(batch.product_id)
            if (!prod) return null
            const days = getDaysUntilExpiry(batch.expiry_date)
            const hasListing = activeListings.some((l) => l.batch_id === batch.id)
            const isExpired = activeTab === 'expired'

            return (
              <div
                key={batch.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E5E7EB] bg-white p-5 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-[#1C2434]">{prod.name}</h3>
                    <StatusBadge
                      icon={isExpired ? Lock : Clock}
                      label={
                        isExpired
                          ? 'Expired · Locked'
                          : days === 0
                            ? 'Expires today'
                            : `${days}d left`
                      }
                      tone={isExpired ? 'danger' : days <= shop.critical_threshold_days ? 'warning' : 'peach'}
                    />
                  </div>
                  <p className="mt-1 text-xs text-[#687181]">
                    Batch {batch.batch_code} · Remaining:{' '}
                    <strong className="text-[#1C2434]">
                      {Number(batch.available_quantity)} {prod.unit}
                    </strong>{' '}
                    · Expiry date: {batch.expiry_date}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {isExpired ? (
                    <button
                      type="button"
                      disabled={busyId === batch.id}
                      onClick={() => void handleWriteOffExpired(batch)}
                      className="rounded-[10px] border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-[#B91C1C]"
                    >
                      Log &amp; Remove Expired
                    </button>
                  ) : (
                    <>
                      {hasListing ? (
                        <button
                          type="button"
                          onClick={() => navigate('/shop?tab=deals')}
                          className="rounded-[10px] border border-[#E85040]/30 bg-[#FDECE7] px-3 py-2 text-xs font-semibold text-[#C63D30]"
                        >
                          Increase Discount
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onOpenSellModal(batch.id)}
                          className="rounded-[10px] bg-[#E85040] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#C63D30]"
                        >
                          Create Selling Post
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenDonateModal(batch.id)}
                        className="rounded-[10px] border border-[#E5E7EB] px-3 py-2 text-xs font-semibold text-[#1C2434] hover:bg-[#F8F9FC]"
                      >
                        Donate
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('/shop?tab=stock')}
                        className="rounded-[10px] border border-[#E5E7EB] bg-[#F8F9FC] px-3 py-2 text-xs font-semibold text-[#687181]"
                      >
                        View Stock
                      </button>
                    </>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
