import { Check, HeartHandshake, Plus, X } from 'lucide-react'
import { useState } from 'react'
import { EmptyState } from '../../components/ui/EmptyState'
import { ProductVisual } from '../../components/ui/ProductVisual'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { useToast } from '../../context/useToast'
import { supabase } from '../../lib/supabase'
import type {
  Category,
  DonationOffer,
  InventoryBatch,
  Product,
} from '../../types/database'
import type { ShopDonationClaimRow } from '../donations/ShopDonationsPanel'
import { getDaysUntilExpiry } from '../halkhata/halkhataUtils'

interface SellerDonationsSectionProps {
  categories: Category[]
  products: Product[]
  batches: InventoryBatch[]
  offers: DonationOffer[]
  claims: ShopDonationClaimRow[]
  onDataChanged: () => Promise<void>
  onOpenCreateDonationModal: () => void
}

type DonationTab = 'active' | 'fully_claimed' | 'completed' | 'expired'

/**
 * Dedicated Seller Donations Manager (Section 15.2) with Active | Fully Claimed | Completed | Expired tabs
 * plus atomic claim approval / collection controls.
 */
export function SellerDonationsSection({
  categories,
  products,
  batches,
  offers,
  claims,
  onDataChanged,
  onOpenCreateDonationModal,
}: SellerDonationsSectionProps) {
  const { showToast } = useToast()
  const [activeTab, setActiveTab] = useState<DonationTab>('active')
  const [busyClaimId, setBusyClaimId] = useState<string | null>(null)
  const [busyOfferId, setBusyOfferId] = useState<string | null>(null)

  const productMap = new Map(products.map((p) => [p.id, p]))
  const categoryMap = new Map(categories.map((c) => [c.id, c]))
  const batchMap = new Map(batches.map((b) => [b.id, b]))

  const classifyOffer = (offer: DonationOffer): DonationTab => {
    const batch = batchMap.get(offer.batch_id)
    const isExp =
      offer.status === 'expired' ||
      (batch ? batch.status === 'expired' || getDaysUntilExpiry(batch.expiry_date) < 0 : false)
    if (isExp) return 'expired'
    const offerClaims = claims.filter((c) => c.offer_id === offer.id)
    const hasCollected = offerClaims.some((c) => c.status === 'collected')
    const remaining = Math.max(0, Number(offer.offered_quantity) - Number(offer.claimed_quantity))
    if (offer.status === 'closed' || (hasCollected && remaining <= 0)) return 'completed'
    if (offer.status === 'fully_claimed' || remaining <= 0) return 'fully_claimed'
    return 'active'
  }

  const visibleOffers = offers.filter((o) => classifyOffer(o) === activeTab)
  const pendingOrApprovedClaims = claims.filter(
    (c) => c.status === 'pending_approval' || c.status === 'approved_reserved',
  )

  const handleClaimAction = async (
    claimId: string,
    rpcName: 'approve_donation_claim' | 'collect_donation_claim' | 'reject_donation_claim',
    successTitle: string,
  ) => {
    if (!supabase) return
    setBusyClaimId(claimId)
    const payload =
      rpcName === 'reject_donation_claim'
        ? { p_claim_id: claimId, p_reason: 'Declined by store' }
        : { p_claim_id: claimId }
    const { error } = await supabase.rpc(rpcName, payload)
    setBusyClaimId(null)
    if (error) {
      showToast({ title: 'Action failed', description: error.message, variant: 'error' })
      return
    }
    showToast({ title: successTitle, variant: 'coral' })
    await onDataChanged()
  }

  const handleCloseOffer = async (offerId: string) => {
    if (!supabase) return
    setBusyOfferId(offerId)
    const { error } = await supabase
      .from('donation_offers')
      .update({ status: 'closed' })
      .eq('id', offerId)
    setBusyOfferId(null)
    if (error) {
      showToast({ title: 'Update failed', description: error.message, variant: 'error' })
      return
    }
    showToast({ title: 'Changes saved', description: 'Donation listing closed.' })
    await onDataChanged()
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1C2434]">Donations</h1>
          <p className="text-sm text-[#687181]">
            Manage FREE surplus donations and approve organization pickup requests.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenCreateDonationModal}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] bg-[#E85040] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#C63D30]"
        >
          <Plus className="h-4 w-4" />
          Create Donation
        </button>
      </div>

      {/* Incoming Organization Requests */}
      {pendingOrApprovedClaims.length > 0 && (
        <section className="rounded-2xl border border-[#E85040]/25 bg-[#FDECE7]/40 p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#1C2434]">
            Organization Pickup Requests ({pendingOrApprovedClaims.length})
          </h2>
          <div className="space-y-2.5">
            {pendingOrApprovedClaims.map((claim) => {
              const prod = offers.find((o) => o.id === claim.offer_id)
                ? productMap.get(offers.find((o) => o.id === claim.offer_id)!.product_id)
                : undefined
              return (
                <div
                  key={claim.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-[#F8F9FC] px-2 py-0.5 font-mono font-bold text-[#1C2434]">
                        {claim.claim_code}
                      </span>
                      <span className="text-sm font-bold text-[#1C2434]">
                        {claim.food_bank?.organization_name ?? 'Verified Organization'}
                      </span>
                      <StatusBadge
                        label={claim.status === 'pending_approval' ? 'Pending Approval' : 'Approved'}
                        tone={claim.status === 'pending_approval' ? 'warning' : 'coral'}
                      />
                    </div>
                    <p className="text-[#687181]">
                      Item: <strong className="text-[#1C2434]">{prod?.name ?? 'Surplus'}</strong> ·{' '}
                      Requested: <strong>{Number(claim.quantity)} {prod?.unit ?? 'units'}</strong>
                      {claim.pickup_window_note ? ` · Note: ${claim.pickup_window_note}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {claim.status === 'pending_approval' ? (
                      <>
                        <button
                          type="button"
                          disabled={busyClaimId === claim.id}
                          onClick={() =>
                            void handleClaimAction(claim.id, 'approve_donation_claim', 'Claim approved')
                          }
                          className="inline-flex items-center gap-1 rounded-[10px] bg-[#E85040] px-3 py-2 text-xs font-semibold text-white hover:bg-[#C63D30]"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busyClaimId === claim.id}
                          onClick={() =>
                            void handleClaimAction(claim.id, 'reject_donation_claim', 'Claim declined')
                          }
                          className="inline-flex items-center gap-1 rounded-[10px] border border-red-200 px-3 py-2 text-xs font-semibold text-[#B91C1C]"
                        >
                          <X className="h-3.5 w-3.5" />
                          Decline
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={busyClaimId === claim.id}
                        onClick={() =>
                          void handleClaimAction(
                            claim.id,
                            'collect_donation_claim',
                            'Pickup confirmed',
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-[10px] bg-[#E85040] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#C63D30]"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Confirm Collected
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 rounded-2xl border border-[#E5E7EB] bg-white p-2">
        {(
          [
            { id: 'active', label: 'Active' },
            { id: 'fully_claimed', label: 'Fully Claimed' },
            { id: 'completed', label: 'Completed' },
            { id: 'expired', label: 'Expired' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`min-h-[38px] rounded-[10px] px-4 py-1.5 text-xs font-semibold sm:text-sm ${
              activeTab === tab.id
                ? 'bg-[#E85040] text-white'
                : 'text-[#687181] hover:bg-[#F8F9FC] hover:text-[#1C2434]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {visibleOffers.length === 0 ? (
        <EmptyState
          icon={HeartHandshake}
          title={`No ${activeTab.replace('_', ' ')} donations`}
          description="Create a FREE surplus donation from My Stock or click Create Donation above."
          actionLabel={activeTab === 'active' ? 'Create Donation' : undefined}
          onAction={activeTab === 'active' ? onOpenCreateDonationModal : undefined}
        />
      ) : (
        <div className="space-y-3">
          {visibleOffers.map((offer) => {
            const prod = productMap.get(offer.product_id)
            const batch = batchMap.get(offer.batch_id)
            const cat = prod ? categoryMap.get(prod.category_id) : undefined
            if (!prod || !batch) return null
            const remaining = Math.max(
              0,
              Math.min(
                Number(batch.available_quantity),
                Number(offer.offered_quantity) - Number(offer.claimed_quantity ?? 0),
              ),
            )
            return (
              <div
                key={offer.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E5E7EB] bg-white p-5 sm:flex-row sm:items-center"
              >
                <div className="flex items-start gap-3.5">
                  <ProductVisual
                    productName={prod.name}
                    categoryName={cat?.name}
                    size="sm"
                    className="h-14 w-14 shrink-0 rounded-xl"
                  />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-[#1C2434]">{prod.name}</h3>
                      <StatusBadge label="FREE" tone="peach" />
                      <StatusBadge label={activeTab.replace('_', ' ')} tone="neutral" />
                    </div>
                    <p className="mt-1 text-xs text-[#687181] tabular-nums">
                      Donated: <strong className="text-[#1C2434]">{Number(offer.offered_quantity)} {prod.unit}</strong> · Remaining:{' '}
                      <strong className="text-[#1C2434]">{remaining} {prod.unit}</strong> · Expires{' '}
                      {batch.expiry_date}
                    </p>
                  </div>
                </div>

                {activeTab === 'active' && (
                  <button
                    type="button"
                    disabled={busyOfferId === offer.id}
                    onClick={() => void handleCloseOffer(offer.id)}
                    className="rounded-[10px] border border-[#E5E7EB] px-3.5 py-2 text-xs font-semibold text-[#687181] hover:text-[#1C2434]"
                  >
                    Close Donation
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
