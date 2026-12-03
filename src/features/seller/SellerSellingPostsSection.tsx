import { MoreVertical, Plus, Tag } from 'lucide-react'
import { useState } from 'react'
import { EmptyState } from '../../components/ui/EmptyState'
import { ProductVisual } from '../../components/ui/ProductVisual'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { useToast } from '../../context/useToast'
import { supabase } from '../../lib/supabase'
import type {
  Category,
  DiscountListing,
  DonationOffer,
  InventoryBatch,
  Product,
  Shop,
} from '../../types/database'
import { formatBdt, getDaysUntilExpiry } from '../halkhata/halkhataUtils'
import { roundTo2 } from '../marketplace/weightPricingUtils'
import { ConvertListingToDonationDialog } from './ConvertListingToDonationDialog'

interface SellerSellingPostsSectionProps {
  shop: Shop
  categories: Category[]
  products: Product[]
  batches: InventoryBatch[]
  listings: DiscountListing[]
  donationOffers: DonationOffer[]
  onDataChanged: () => Promise<void>
  onOpenCreateSellModal: () => void
}

type ListingTab = 'active' | 'paused' | 'sold_out' | 'expired'

/**
 * Dedicated Selling Posts manager (Section 15.1) with Active | Paused | Out of Stock | Expired tabs
 * and quick Edit, Increase Discount, Donate (stock transfer), and Pause actions.
 */
export function SellerSellingPostsSection({
  shop,
  categories,
  products,
  batches,
  listings,
  donationOffers,
  onDataChanged,
  onOpenCreateSellModal,
}: SellerSellingPostsSectionProps) {
  const { showToast } = useToast()
  const [activeTab, setActiveTab] = useState<ListingTab>('active')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [menuId, setMenuId] = useState<string | null>(null)
  const [editingQtyId, setEditingQtyId] = useState<string | null>(null)
  const [qtyInput, setQtyInput] = useState('')
  const [boostingId, setBoostingId] = useState<string | null>(null)
  const [boostPct, setBoostPct] = useState('')
  const [convertingListing, setConvertingListing] = useState<DiscountListing | null>(null)

  const productMap = new Map(products.map((p) => [p.id, p]))
  const categoryMap = new Map(categories.map((c) => [c.id, c]))
  const batchMap = new Map(batches.map((b) => [b.id, b]))

  const classifyListing = (l: DiscountListing): ListingTab | 'cancelled' => {
    const batch = batchMap.get(l.batch_id)
    const isExp =
      l.status === 'expired' ||
      (batch ? batch.status === 'expired' || getDaysUntilExpiry(batch.expiry_date) < 0 : false)
    if (isExp) return 'expired'
    if (l.status === 'paused') return 'paused'
    if (
      l.status === 'sold_out' ||
      Number(l.listed_quantity) - Number(l.claimed_quantity ?? 0) <= 0
    ) {
      return 'sold_out'
    }
    if (l.status === 'cancelled') return 'cancelled'
    return 'active'
  }

  const visibleListings = listings.filter((l) => classifyListing(l) === activeTab)

  const handleTogglePause = async (l: DiscountListing, nextStatus: 'active' | 'paused' | 'cancelled') => {
    if (!supabase) return
    setBusyId(l.id)
    const { error } = await supabase
      .from('discount_listings')
      .update({ status: nextStatus })
      .eq('id', l.id)
    setBusyId(null)
    if (error) {
      showToast({ title: 'Update failed', description: error.message, variant: 'error' })
      return
    }
    showToast({ title: 'Changes saved', description: `Listing updated to ${nextStatus}.` })
    await onDataChanged()
  }

  const handleSaveQtyEdit = async (l: DiscountListing) => {
    if (!supabase) return
    const nextQty = Number(qtyInput)
    const claimed = Number(l.claimed_quantity ?? 0)
    const batch = batchMap.get(l.batch_id)
    const maxAvail = batch ? claimed + Number(batch.available_quantity) : nextQty

    if (!Number.isFinite(nextQty) || nextQty < claimed || nextQty > maxAvail) {
      showToast({
        title: 'Invalid quantity',
        description: `Quantity must be between ${claimed} and ${maxAvail}.`,
        variant: 'error',
      })
      return
    }

    setBusyId(l.id)
    const { error } = await supabase
      .from('discount_listings')
      .update({ listed_quantity: nextQty })
      .eq('id', l.id)
    setBusyId(null)
    if (error) {
      showToast({ title: 'Could not update', description: error.message, variant: 'error' })
      return
    }
    setEditingQtyId(null)
    showToast({ title: 'Changes saved', description: 'Selling quantity updated.' })
    await onDataChanged()
  }

  const handleSaveBoostDiscount = async (l: DiscountListing) => {
    if (!supabase) return
    const nextPct = Number(boostPct)
    const orig = Number(l.original_unit_price)
    if (!Number.isFinite(nextPct) || nextPct <= Number(l.discount_percent) || nextPct >= 95) {
      showToast({
        title: 'Enter a higher discount',
        description: `New discount must be higher than ${l.discount_percent}% and below 95%.`,
        variant: 'error',
      })
      return
    }
    const nextPrice = roundTo2(orig * (1 - nextPct / 100))
    setBusyId(l.id)
    const { error } = await supabase
      .from('discount_listings')
      .update({
        discount_percent: nextPct,
        discounted_unit_price: nextPrice,
      })
      .eq('id', l.id)
    setBusyId(null)
    if (error) {
      showToast({ title: 'Update failed', description: error.message, variant: 'error' })
      return
    }
    setBoostingId(null)
    showToast({ title: 'Changes saved', description: `Discount increased to ${nextPct}%.`, variant: 'coral' })
    await onDataChanged()
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1C2434]">Selling Posts</h1>
          <p className="text-sm text-[#687181]">
            Manage active discounts, adjust markdowns, or transfer stock to free donations.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenCreateSellModal}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] bg-[#E85040] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#C63D30]"
        >
          <Plus className="h-4 w-4" />
          Create Sell Post
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 rounded-2xl border border-[#E5E7EB] bg-white p-2">
        {(
          [
            { id: 'active', label: 'Active' },
            { id: 'paused', label: 'Paused' },
            { id: 'sold_out', label: 'Out of Stock' },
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

      {visibleListings.length === 0 ? (
        <EmptyState
          icon={Tag}
          title={`No ${activeTab.replace('_', ' ')} selling posts`}
          description={
            activeTab === 'active'
              ? 'Publish discounted stock from My Stock or click Create Sell Post above.'
              : 'Listings in this status will appear here.'
          }
          actionLabel={activeTab === 'active' ? 'Create Sell Post' : undefined}
          onAction={activeTab === 'active' ? onOpenCreateSellModal : undefined}
        />
      ) : (
        <div className="space-y-3">
          {visibleListings.map((listing) => {
            const prod = productMap.get(listing.product_id)
            const batch = batchMap.get(listing.batch_id)
            const cat = prod ? categoryMap.get(prod.category_id) : undefined
            if (!prod || !batch) return null

            const remaining = Math.max(
              0,
              Math.min(
                Number(batch.available_quantity),
                Number(listing.listed_quantity) - Number(listing.claimed_quantity ?? 0),
              ),
            )
            const canDonate = activeTab !== 'expired' && remaining > 0

            return (
              <div
                key={listing.id}
                className="rounded-2xl border border-[#E5E7EB] bg-white p-5 space-y-4"
              >
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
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
                        <StatusBadge label={`${Number(listing.discount_percent)}% OFF`} tone="coral" />
                        <StatusBadge
                          label={listing.status.replace('_', ' ')}
                          tone={activeTab === 'expired' ? 'danger' : 'neutral'}
                        />
                      </div>
                      <p className="mt-1 text-xs text-[#687181] tabular-nums">
                        Current price: <strong className="text-[#1C2434]">{formatBdt(Number(listing.discounted_unit_price))}</strong>{' '}
                        <span className="line-through">{formatBdt(Number(listing.original_unit_price))}</span> / {prod.unit} · Available selling quantity:{' '}
                        <strong className="text-[#1C2434]">{remaining} {prod.unit}</strong> · Expires{' '}
                        {batch.expiry_date}
                      </p>
                    </div>
                  </div>

                  {/* Quick Actions + 3-dot Menu */}
                  <div className="relative flex flex-wrap items-center gap-2">
                    {activeTab !== 'expired' && activeTab !== 'sold_out' && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingQtyId((prev) => (prev === listing.id ? null : listing.id))
                            setQtyInput(String(listing.listed_quantity))
                            setBoostingId(null)
                          }}
                          className="rounded-[10px] border border-[#E5E7EB] px-3 py-1.5 text-xs font-semibold text-[#1C2434] hover:bg-[#F8F9FC]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setBoostingId((prev) => (prev === listing.id ? null : listing.id))
                            setBoostPct(String(Math.min(80, Number(listing.discount_percent) + 10)))
                            setEditingQtyId(null)
                          }}
                          className="rounded-[10px] border border-[#E85040]/30 bg-[#FDECE7] px-3 py-1.5 text-xs font-semibold text-[#C63D30]"
                        >
                          Increase Discount
                        </button>
                        {canDonate && (
                          <button
                            type="button"
                            onClick={() => setConvertingListing(listing)}
                            className="rounded-[10px] border border-[#E5E7EB] px-3 py-1.5 text-xs font-semibold text-[#1C2434] hover:bg-[#F8F9FC]"
                          >
                            Donate
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyId === listing.id}
                          onClick={() =>
                            void handleTogglePause(
                              listing,
                              listing.status === 'active' ? 'paused' : 'active',
                            )
                          }
                          className="rounded-[10px] border border-[#E5E7EB] px-3 py-1.5 text-xs font-semibold text-[#687181] hover:text-[#1C2434]"
                        >
                          {listing.status === 'active' ? 'Pause' : 'Resume'}
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => setMenuId((prev) => (prev === listing.id ? null : listing.id))}
                      aria-label="More listing options"
                      className="rounded-lg p-1.5 text-[#687181] hover:bg-[#F8F9FC]"
                    >
                      <MoreVertical className="h-4 w-4" />
                    </button>

                    {menuId === listing.id && (
                      <>
                        <div className="fixed inset-0 z-30" onClick={() => setMenuId(null)} />
                        <div className="absolute top-10 right-0 z-40 w-40 rounded-xl border border-[#E5E7EB] bg-white p-1.5 shadow-xl">
                          <button
                            type="button"
                            onClick={() => {
                              setMenuId(null)
                              void handleTogglePause(listing, 'cancelled')
                            }}
                            className="block w-full rounded-lg px-3 py-1.5 text-left text-xs font-semibold text-[#B91C1C] hover:bg-red-50"
                          >
                            Close Listing
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Inline Edit Quantity */}
                {editingQtyId === listing.id && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-[#E5E7EB] pt-3">
                    <label className="text-xs font-medium text-[#1C2434]">
                      Total listed quantity ({prod.unit}):
                    </label>
                    <input
                      type="number"
                      step="0.001"
                      value={qtyInput}
                      onChange={(e) => setQtyInput(e.target.value)}
                      className="w-28 rounded-[10px] border border-[#E5E7EB] px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSaveQtyEdit(listing)}
                      className="rounded-[10px] bg-[#E85040] px-3.5 py-1.5 text-xs font-semibold text-white"
                    >
                      Save
                    </button>
                  </div>
                )}

                {/* Inline Increase Discount */}
                {boostingId === listing.id && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-[#E5E7EB] pt-3">
                    <label className="text-xs font-medium text-[#1C2434]">New discount (%):</label>
                    <input
                      type="number"
                      min={Number(listing.discount_percent) + 1}
                      max={95}
                      value={boostPct}
                      onChange={(e) => setBoostPct(e.target.value)}
                      className="w-24 rounded-[10px] border border-[#E5E7EB] px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSaveBoostDiscount(listing)}
                      className="rounded-[10px] bg-[#E85040] px-3.5 py-1.5 text-xs font-semibold text-white"
                    >
                      Apply Discount
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      <ConvertListingToDonationDialog
        key={convertingListing?.id ?? 'none'}
        listing={convertingListing}
        product={convertingListing ? productMap.get(convertingListing.product_id) ?? null : null}
        batch={convertingListing ? batchMap.get(convertingListing.batch_id) ?? null : null}
        shop={shop}
        existingOffers={donationOffers}
        onClose={() => setConvertingListing(null)}
        onConverted={onDataChanged}
      />
    </div>
  )
}
