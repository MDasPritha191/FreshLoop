import {
  ChevronDown,
  ChevronRight,
  HeartHandshake,
  Loader2,
  MoreVertical,
  Package,
  PackagePlus,
  Plus,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { ConfirmationDialog } from '../../components/ui/ConfirmationDialog'
import { EmptyState } from '../../components/ui/EmptyState'
import { ProductVisual } from '../../components/ui/ProductVisual'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { useAuth } from '../../context/useAuth'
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
import { BatchEditInlineForm } from '../halkhata/BatchEditInlineForm'
import {
  addDaysToIso,
  formatBdt,
  formatProductSpec,
  getBatchRiskTier,
  getDaysUntilExpiry,
  getLocalTodayIso,
} from '../halkhata/halkhataUtils'
import { roundTo3 } from '../marketplace/weightPricingUtils'

interface MyStockSectionProps {
  shop: Shop
  categories: Category[]
  products: Product[]
  batches: InventoryBatch[]
  listings: DiscountListing[]
  offers: DonationOffer[]
  onDataChanged: () => Promise<void>
  onOpenSellModal: (batchId: string) => void
  onOpenDonateModal: (batchId: string) => void
}

type StockTab = 'all' | 'unallocated' | 'listed' | 'expiring' | 'expired'

const MEASUREMENT_UNITS = [
  'kg',
  'g',
  'mg',
  'liter',
  'ml',
  'pcs',
  'pack',
  'box',
  'bottle',
  'dozen',
  'carton',
]

/**
 * Seller Central Inventory Management (Section 13):
 * Clean table (desktop) + compact cards (mobile), segmented Stock Details drawer,
 * and streamlined Add Stock modal with post-save Sell / Donate choices.
 */
export function MyStockSection({
  shop,
  categories,
  products,
  batches,
  listings,
  offers,
  onDataChanged,
  onOpenSellModal,
  onOpenDonateModal,
}: MyStockSectionProps) {
  const { user } = useAuth()
  const { showToast } = useToast()

  const [activeTab, setActiveTab] = useState<StockTab>('all')
  const [searchTerm, setSearchTerm] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [sortKey, setSortKey] = useState<'expiry' | 'name' | 'stock'>('expiry')

  const [openMenuBatchId, setOpenMenuBatchId] = useState<string | null>(null)
  const [detailsBatchId, setDetailsBatchId] = useState<string | null>(null)
  const [editingBatchId, setEditingBatchId] = useState<string | null>(null)
  const [confirmDiscardBatch, setConfirmDiscardBatch] = useState<InventoryBatch | null>(null)
  const [busyDiscard, setBusyDiscard] = useState(false)

  // Add Stock Modal state
  const [addModalOpen, setAddModalOpen] = useState(false)
  const [addMode, setAddMode] = useState<'new_product' | 'existing_product'>('new_product')
  const [savedBatchResult, setSavedBatchResult] = useState<{
    batchId: string
    productName: string
  } | null>(null)

  const todayIso = getLocalTodayIso()
  const [existingProductId, setExistingProductId] = useState(products[0]?.id ?? '')
  const [productName, setProductName] = useState('')
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? '')
  const [unit, setUnit] = useState('kg')
  const [quantity, setQuantity] = useState('')
  const [sellingPrice, setSellingPrice] = useState('')
  const [purchasedDate, setPurchasedDate] = useState(todayIso)
  const [expiryDate, setExpiryDate] = useState(
    addDaysToIso(todayIso, categories[0]?.default_shelf_life_days ?? 7),
  )
  const [showAdditional, setShowAdditional] = useState(false)
  const [costPrice, setCostPrice] = useState('')
  const [lowStockThreshold, setLowStockThreshold] = useState('5')
  const [packageSize, setPackageSize] = useState('1')
  const [packageUnit, setPackageUnit] = useState('kg')
  const [savingStock, setSavingStock] = useState(false)
  const [stockError, setStockError] = useState<string | null>(null)

  const productMap = new Map(products.map((p) => [p.id, p]))
  const categoryMap = new Map(categories.map((c) => [c.id, c]))

  const activeListingByBatch = new Map(
    listings
      .filter((l) => l.status === 'active' || l.status === 'paused')
      .map((l) => [l.batch_id, l]),
  )
  const openOfferByBatch = new Map(
    offers.filter((o) => o.status === 'open').map((o) => [o.batch_id, o]),
  )

  const getAllocations = (batch: InventoryBatch) => {
    const avail = Math.max(0, Number(batch.available_quantity))
    const listing = activeListingByBatch.get(batch.id)
    const offer = openOfferByBatch.get(batch.id)
    const forSale = listing
      ? Math.min(avail, Math.max(0, Number(listing.listed_quantity) - Number(listing.claimed_quantity ?? 0)))
      : 0
    const forDonation = offer
      ? Math.min(avail, Math.max(0, Number(offer.offered_quantity) - Number(offer.claimed_quantity ?? 0)))
      : 0
    const totalAllocated = Math.min(avail, forSale + forDonation)
    const unallocated = Math.max(0, roundTo3(avail - totalAllocated))
    return { avail, forSale, forDonation, unallocated }
  }

  const openAddStockModal = (presetProductId?: string) => {
    setSavedBatchResult(null)
    setStockError(null)
    const defaultCat = categories[0]
    if (presetProductId) {
      const prod = productMap.get(presetProductId)
      setAddMode('existing_product')
      setExistingProductId(presetProductId)
      setSellingPrice(prod ? String(prod.default_selling_price) : '')
      const cat = prod ? categoryMap.get(prod.category_id) : defaultCat
      setExpiryDate(addDaysToIso(todayIso, cat?.default_shelf_life_days ?? 7))
    } else {
      setAddMode(products.length > 0 ? 'new_product' : 'new_product')
      setProductName('')
      setQuantity('')
      setSellingPrice('')
      setCostPrice('')
      setCategoryId(defaultCat?.id ?? '')
      setUnit('kg')
      setPackageSize('1')
      setPackageUnit('kg')
      setPurchasedDate(todayIso)
      setExpiryDate(addDaysToIso(todayIso, defaultCat?.default_shelf_life_days ?? 7))
    }
    setAddModalOpen(true)
  }

  const handleSaveStock = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase) return
    setStockError(null)

    const qtyNum = Number(quantity)
    const priceNum = Number(sellingPrice)
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      setStockError('Available quantity must be greater than 0.')
      return
    }
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      setStockError('Enter a valid selling price.')
      return
    }
    if (expiryDate < purchasedDate) {
      setStockError('Expiration date cannot be earlier than arrival date.')
      return
    }

    setSavingStock(true)
    try {
      let targetProductId = existingProductId
      let targetProductName = productMap.get(existingProductId)?.name ?? ''

      if (addMode === 'new_product' || products.length === 0) {
        const chosenCat = categoryId || categories[0]?.id
        if (!chosenCat) {
          setStockError('Categories are unavailable.')
          return
        }
        const { data: prodRow, error: prodErr } = await supabase
          .from('products')
          .insert({
            shop_id: shop.id,
            category_id: chosenCat,
            name: productName.trim(),
            unit,
            package_size: Number(packageSize) || 1,
            package_unit: packageUnit || unit,
            default_selling_price: priceNum,
            low_stock_threshold: Number(lowStockThreshold) || 5,
          })
          .select('*')
          .single<Product>()

        if (prodErr || !prodRow) {
          setStockError(prodErr?.message ?? 'Failed to save product.')
          return
        }
        targetProductId = prodRow.id
        targetProductName = prodRow.name
      }

      const { data: batchRow, error: batchErr } = await supabase
        .from('inventory_batches')
        .insert({
          shop_id: shop.id,
          product_id: targetProductId,
          batch_code: '',
          physical_quantity: qtyNum,
          cost_price_per_unit: Number(costPrice) || 0,
          selling_price_per_unit: priceNum,
          purchased_date: purchasedDate,
          expiry_date: expiryDate,
        })
        .select('*')
        .single<InventoryBatch>()

      if (batchErr || !batchRow) {
        setStockError(batchErr?.message ?? 'Failed to save stock batch.')
        return
      }

      showToast({
        title: 'Stock added successfully',
        description: `${targetProductName} (${qtyNum}) saved to inventory.`,
        variant: 'coral',
      })
      setSavedBatchResult({ batchId: batchRow.id, productName: targetProductName })
      await onDataChanged()
    } finally {
      setSavingStock(false)
    }
  }

  const handleConfirmDiscard = async () => {
    if (!supabase || !user || !confirmDiscardBatch) return
    setBusyDiscard(true)
    const { error: actionErr } = await supabase.from('batch_risk_actions').insert({
      shop_id: shop.id,
      batch_id: confirmDiscardBatch.id,
      product_id: confirmDiscardBatch.product_id,
      action_type: 'discarded_expired',
      quantity_flagged: Number(confirmDiscardBatch.available_quantity),
      status: 'completed',
      notes: 'Removed from inventory',
      created_by: user.id,
    })

    if (!actionErr) {
      await supabase
        .from('inventory_batches')
        .update({
          physical_quantity: Number(confirmDiscardBatch.reserved_quantity),
          status:
            getDaysUntilExpiry(confirmDiscardBatch.expiry_date) < 0 ? 'expired' : 'depleted',
        })
        .eq('id', confirmDiscardBatch.id)
    }
    setBusyDiscard(false)
    setConfirmDiscardBatch(null)
    showToast({ title: 'Stock updated', description: 'Inventory item removed from active stock.' })
    await onDataChanged()
  }

  const filteredBatches = batches
    .filter((b) => {
      if (Number(b.physical_quantity) <= 0 && activeTab !== 'expired') return false
      const prod = productMap.get(b.product_id)
      if (!prod) return false
      if (categoryFilter !== 'all' && prod.category_id !== categoryFilter) return false

      const q = searchTerm.trim().toLowerCase()
      if (
        q &&
        !prod.name.toLowerCase().includes(q) &&
        !b.batch_code.toLowerCase().includes(q)
      ) {
        return false
      }

      const tier = getBatchRiskTier(
        b,
        shop.critical_threshold_days,
        shop.warning_threshold_days,
      )
      const alloc = getAllocations(b)

      if (activeTab === 'expired') return tier === 'expired'
      if (activeTab === 'expiring') return tier === 'critical' || tier === 'warning'
      if (activeTab === 'listed') return alloc.forSale > 0 || alloc.forDonation > 0
      if (activeTab === 'unallocated') return tier !== 'expired' && alloc.unallocated > 0
      return true
    })
    .sort((a, b) => {
      if (sortKey === 'name') {
        const na = productMap.get(a.product_id)?.name ?? ''
        const nb = productMap.get(b.product_id)?.name ?? ''
        return na.localeCompare(nb)
      }
      if (sortKey === 'stock') {
        return Number(b.available_quantity) - Number(a.available_quantity)
      }
      return a.expiry_date.localeCompare(b.expiry_date)
    })

  const detailsBatch = detailsBatchId ? batches.find((b) => b.id === detailsBatchId) ?? null : null
  const detailsProduct = detailsBatch ? productMap.get(detailsBatch.product_id) ?? null : null

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1C2434]">My Stock</h1>
          <p className="text-sm text-[#687181]">
            Add stock first, then choose whether to sell, donate, or keep it in store.
          </p>
        </div>

        <button
          type="button"
          onClick={() => openAddStockModal()}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] bg-[#E85040] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#C63D30]"
        >
          <Plus className="h-4 w-4" />
          Add Stock
        </button>
      </div>

      {/* Tabs + Search/Filters */}
      <div className="space-y-3 rounded-2xl border border-[#E5E7EB] bg-white p-4">
        <div className="flex flex-wrap gap-1.5 border-b border-[#E5E7EB] pb-3">
          {(
            [
              { id: 'all', label: 'All Stock' },
              { id: 'unallocated', label: 'Unallocated' },
              { id: 'listed', label: 'Listed' },
              { id: 'expiring', label: 'Expiring Soon' },
              { id: 'expired', label: 'Expired' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[36px] rounded-[10px] px-3.5 py-1.5 text-xs font-semibold ${
                activeTab === tab.id
                  ? 'bg-[#E85040] text-white'
                  : 'bg-[#F8F9FC] text-[#687181] hover:text-[#1C2434]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2.5">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#687181]" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search product name or batch code"
              className="h-10 w-full rounded-[10px] border border-[#E5E7EB] pr-3 pl-9 text-sm focus:border-[#E85040] focus:outline-none"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="h-10 rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-sm"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value as 'expiry' | 'name' | 'stock')}
            aria-label="Sort stock"
            className="h-10 rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-sm"
          >
            <option value="expiry">Sort: Expiration</option>
            <option value="name">Sort: Product Name</option>
            <option value="stock">Sort: Most Stock</option>
          </select>
        </div>
      </div>

      {/* Inline Batch Editor when triggered */}
      {editingBatchId && (() => {
        const b = batches.find((row) => row.id === editingBatchId)
        const p = b ? productMap.get(b.product_id) : undefined
        if (!b || !p) return null
        return (
          <BatchEditInlineForm
            batch={b}
            unit={p.unit}
            onSaved={async () => {
              setEditingBatchId(null)
              showToast({ title: 'Changes saved', description: `${p.name} stock updated.` })
              await onDataChanged()
            }}
            onCancel={() => setEditingBatchId(null)}
          />
        )
      })()}

      {/* Stock List: Empty / Desktop Table / Mobile Cards */}
      {filteredBatches.length === 0 ? (
        <EmptyState
          icon={Package}
          title="Your stock list is empty."
          description="Add your first product to start managing inventory."
          actionLabel="Add Stock"
          onAction={() => openAddStockModal()}
        />
      ) : (
        <>
          {/* Desktop Clean Table */}
          <div className="hidden overflow-x-auto rounded-2xl border border-[#E5E7EB] bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E5E7EB] bg-[#F8F9FC] text-xs font-semibold text-[#687181]">
                <tr>
                  <th className="px-4 py-3.5">Product</th>
                  <th className="px-4 py-3.5">Available Stock</th>
                  <th className="px-4 py-3.5">For Sale</th>
                  <th className="px-4 py-3.5">For Donation</th>
                  <th className="px-4 py-3.5">Expiration</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {filteredBatches.map((batch) => {
                  const prod = productMap.get(batch.product_id)
                  if (!prod) return null
                  const cat = categoryMap.get(prod.category_id)
                  const tier = getBatchRiskTier(
                    batch,
                    shop.critical_threshold_days,
                    shop.warning_threshold_days,
                  )
                  const alloc = getAllocations(batch)
                  const canList = tier !== 'expired' && alloc.avail > 0
                  const menuOpen = openMenuBatchId === batch.id

                  return (
                    <tr key={batch.id} className="hover:bg-[#F8F9FC]/60">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <ProductVisual
                            productName={prod.name}
                            categoryName={cat?.name}
                            size="sm"
                            className="h-10 w-10 shrink-0 rounded-xl"
                          />
                          <div>
                            <button
                              type="button"
                              onClick={() => setDetailsBatchId(batch.id)}
                              className="font-semibold text-[#1C2434] hover:text-[#E85040]"
                            >
                              {prod.name}
                            </button>
                            <p className="text-xs text-[#687181]">
                              {formatBdt(Number(batch.selling_price_per_unit))}/{prod.unit}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3 font-semibold text-[#1C2434] tabular-nums">
                        {alloc.avail} {prod.unit}
                      </td>
                      <td className="px-4 py-3 text-[#687181] tabular-nums">
                        {alloc.forSale > 0 ? `${alloc.forSale} ${prod.unit}` : '—'}
                      </td>
                      <td className="px-4 py-3 text-[#687181] tabular-nums">
                        {alloc.forDonation > 0 ? `${alloc.forDonation} ${prod.unit}` : '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#1C2434]">{batch.expiry_date}</td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          label={
                            tier === 'expired'
                              ? 'Expired'
                              : tier === 'critical'
                                ? 'Critical'
                                : tier === 'warning'
                                  ? 'Expiring Soon'
                                  : 'Fresh'
                          }
                          tone={
                            tier === 'expired'
                              ? 'danger'
                              : tier === 'critical' || tier === 'warning'
                                ? 'warning'
                                : 'peach'
                          }
                        />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="relative inline-flex items-center gap-1.5">
                          {canList && (
                            <>
                              <button
                                type="button"
                                onClick={() => onOpenSellModal(batch.id)}
                                className="rounded-lg bg-[#E85040] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#C63D30]"
                              >
                                Sell
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenDonateModal(batch.id)}
                                className="rounded-lg border border-[#E85040]/30 bg-[#FDECE7] px-2.5 py-1.5 text-xs font-semibold text-[#C63D30] hover:bg-[#E85040] hover:text-white"
                              >
                                Donate
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setOpenMenuBatchId((prev) => (prev === batch.id ? null : batch.id))
                            }
                            aria-label={`More actions for ${prod.name}`}
                            className="rounded-lg p-1.5 text-[#687181] hover:bg-[#F8F9FC]"
                          >
                            <MoreVertical className="h-4 w-4" />
                          </button>

                          {menuOpen && (
                            <>
                              <div
                                className="fixed inset-0 z-30"
                                onClick={() => setOpenMenuBatchId(null)}
                              />
                              <div className="absolute top-9 right-0 z-40 w-44 rounded-xl border border-[#E5E7EB] bg-white p-1.5 text-left shadow-xl">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuBatchId(null)
                                    setDetailsBatchId(batch.id)
                                  }}
                                  className="block w-full rounded-lg px-3 py-1.5 text-xs font-medium text-[#1C2434] hover:bg-[#F8F9FC]"
                                >
                                  View Details
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuBatchId(null)
                                    setEditingBatchId(batch.id)
                                  }}
                                  className="block w-full rounded-lg px-3 py-1.5 text-xs font-medium text-[#1C2434] hover:bg-[#F8F9FC]"
                                >
                                  Edit Stock
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuBatchId(null)
                                    openAddStockModal(prod.id)
                                  }}
                                  className="block w-full rounded-lg px-3 py-1.5 text-xs font-medium text-[#1C2434] hover:bg-[#F8F9FC]"
                                >
                                  Add More Stock
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuBatchId(null)
                                    setConfirmDiscardBatch(batch)
                                  }}
                                  className="flex w-full items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-[#B91C1C] hover:bg-red-50"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  Remove
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Compact Cards */}
          <div className="space-y-3 md:hidden">
            {filteredBatches.map((batch) => {
              const prod = productMap.get(batch.product_id)
              if (!prod) return null
              const cat = categoryMap.get(prod.category_id)
              const tier = getBatchRiskTier(
                batch,
                shop.critical_threshold_days,
                shop.warning_threshold_days,
              )
              const alloc = getAllocations(batch)
              const canList = tier !== 'expired' && alloc.avail > 0
              return (
                <div
                  key={batch.id}
                  className="rounded-2xl border border-[#E5E7EB] bg-white p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <ProductVisual
                        productName={prod.name}
                        categoryName={cat?.name}
                        size="sm"
                        className="h-11 w-11 shrink-0 rounded-xl"
                      />
                      <div>
                        <button
                          type="button"
                          onClick={() => setDetailsBatchId(batch.id)}
                          className="text-left text-sm font-bold text-[#1C2434]"
                        >
                          {prod.name}
                        </button>
                        <p className="text-xs text-[#687181]">
                          {alloc.avail} {prod.unit} · Exp {batch.expiry_date}
                        </p>
                      </div>
                    </div>
                    <StatusBadge
                      label={tier === 'expired' ? 'Expired' : tier === 'fresh' ? 'Fresh' : 'Expiring'}
                      tone={tier === 'expired' ? 'danger' : tier === 'fresh' ? 'peach' : 'warning'}
                    />
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {canList && (
                      <>
                        <button
                          type="button"
                          onClick={() => onOpenSellModal(batch.id)}
                          className="flex-1 rounded-[10px] bg-[#E85040] py-2 text-xs font-semibold text-white"
                        >
                          Sell
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenDonateModal(batch.id)}
                          className="flex-1 rounded-[10px] border border-[#E85040]/30 bg-[#FDECE7] py-2 text-xs font-semibold text-[#C63D30]"
                        >
                          Donate
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setDetailsBatchId(batch.id)}
                      className="rounded-[10px] border border-[#E5E7EB] px-3 py-2 text-xs font-semibold text-[#1C2434]"
                    >
                      Details
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}

      {/* Stock Details Drawer w/ Segmented Inventory Bar (Section 13.4) */}
      {detailsBatch && detailsProduct && (() => {
        const alloc = getAllocations(detailsBatch)
        const denom = Math.max(alloc.avail, alloc.forSale + alloc.forDonation + alloc.unallocated, 1)
        const salePct = Math.round((alloc.forSale / denom) * 100)
        const donPct = Math.round((alloc.forDonation / denom) * 100)
        const unallocPct = Math.max(0, 100 - salePct - donPct)

        return (
          <div
            className="fixed inset-0 z-50 flex justify-end bg-[#1C2434]/40 backdrop-blur-[1px]"
            onClick={() => setDetailsBatchId(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              className="flex h-full w-full max-w-md flex-col justify-between bg-white p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="space-y-5 overflow-y-auto">
                <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3.5">
                  <div>
                    <h2 className="text-lg font-bold text-[#1C2434]">{detailsProduct.name}</h2>
                    <p className="text-xs text-[#687181]">
                      {formatProductSpec(detailsProduct)} · Batch {detailsBatch.batch_code}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDetailsBatchId(null)}
                    aria-label="Close stock details"
                    className="rounded-lg p-1.5 text-[#687181]"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                {/* Segmented Inventory Distribution Bar */}
                <div className="rounded-2xl border border-[#E5E7EB] bg-[#F8F9FC] p-4 space-y-3">
                  <div className="flex justify-between text-xs font-bold text-[#1C2434]">
                    <span>Total Available Stock</span>
                    <span>
                      {alloc.avail} {detailsProduct.unit}
                    </span>
                  </div>

                  <div className="flex h-3 w-full overflow-hidden rounded-full bg-white border border-[#E5E7EB]">
                    {salePct > 0 && (
                      <div className="bg-[#E85040]" style={{ width: `${salePct}%` }} />
                    )}
                    {donPct > 0 && (
                      <div className="bg-[#F59E0B]" style={{ width: `${donPct}%` }} />
                    )}
                    {unallocPct > 0 && (
                      <div className="bg-slate-200" style={{ width: `${unallocPct}%` }} />
                    )}
                  </div>

                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 text-[#687181]">
                        <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                        Unallocated
                      </span>
                      <strong className="text-[#1C2434]">
                        {alloc.unallocated} {detailsProduct.unit}
                      </strong>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 text-[#687181]">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#E85040]" />
                        Allocated for sale
                      </span>
                      <strong className="text-[#1C2434]">
                        {alloc.forSale} {detailsProduct.unit}
                      </strong>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 text-[#687181]">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#F59E0B]" />
                        Allocated for donation
                      </span>
                      <strong className="text-[#1C2434]">
                        {alloc.forDonation} {detailsProduct.unit}
                      </strong>
                    </div>
                  </div>
                </div>

                <div className="space-y-2 text-xs text-[#687181]">
                  <p>
                    Original price:{' '}
                    <strong className="text-[#1C2434]">
                      {formatBdt(Number(detailsBatch.selling_price_per_unit))} / {detailsProduct.unit}
                    </strong>
                  </p>
                  <p>
                    Arrival date: <strong className="text-[#1C2434]">{detailsBatch.purchased_date}</strong>
                  </p>
                  <p>
                    Expiration date: <strong className="text-[#1C2434]">{detailsBatch.expiry_date}</strong>
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 border-t border-[#E5E7EB] pt-4">
                <button
                  type="button"
                  onClick={() => {
                    const id = detailsBatch.id
                    setDetailsBatchId(null)
                    onOpenSellModal(id)
                  }}
                  className="flex-1 rounded-[10px] bg-[#E85040] py-2.5 text-sm font-semibold text-white hover:bg-[#C63D30]"
                >
                  Sell
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = detailsBatch.id
                    setDetailsBatchId(null)
                    onOpenDonateModal(id)
                  }}
                  className="flex-1 rounded-[10px] border border-[#E85040]/30 bg-[#FDECE7] py-2.5 text-sm font-semibold text-[#C63D30]"
                >
                  Donate
                </button>
              </div>
            </div>
          </div>
        )
      })()}

      {/* Simplified Sectioned Add Stock Modal (Section 13.3) */}
      {addModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C2434]/40 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label="Add stock"
          onClick={() => {
            if (!savingStock) setAddModalOpen(false)
          }}
        >
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3.5">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FDECE7] text-[#E85040]">
                  <PackagePlus className="h-4 w-4" />
                </span>
                <h2 className="text-base font-bold text-[#1C2434]">Add Stock</h2>
              </div>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                aria-label="Close Add Stock"
                className="rounded-lg p-1.5 text-[#687181]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {savedBatchResult ? (
              /* Post-Save Actions: Sell / Donate / Return to Stock */
              <div className="mt-5 space-y-4 text-center">
                <div className="rounded-xl border border-[#E85040]/20 bg-[#FDECE7]/50 p-4">
                  <p className="text-sm font-bold text-[#1C2434]">
                    {savedBatchResult.productName} saved to stock!
                  </p>
                  <p className="mt-1 text-xs text-[#687181]">
                    Choose what you want to do next with this stock:
                  </p>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => {
                      const id = savedBatchResult.batchId
                      setAddModalOpen(false)
                      onOpenSellModal(id)
                    }}
                    className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-[10px] bg-[#E85040] px-4 text-sm font-semibold text-white hover:bg-[#C63D30]"
                  >
                    <Tag className="h-4 w-4" />
                    Sell this product
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const id = savedBatchResult.batchId
                      setAddModalOpen(false)
                      onOpenDonateModal(id)
                    }}
                    className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-[10px] border border-[#E85040]/30 bg-[#FDECE7] px-4 text-sm font-semibold text-[#C63D30]"
                  >
                    <HeartHandshake className="h-4 w-4" />
                    Donate this product
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="text-xs font-semibold text-[#687181] hover:text-[#1C2434] hover:underline"
                >
                  Return to stock
                </button>
              </div>
            ) : (
              <form onSubmit={handleSaveStock} className="mt-4 space-y-5">
                {stockError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#B91C1C]">
                    {stockError}
                  </div>
                )}

                {products.length > 0 && (
                  <div className="grid grid-cols-2 gap-1.5 rounded-[10px] border border-[#E5E7EB] bg-[#F8F9FC] p-1">
                    <button
                      type="button"
                      onClick={() => setAddMode('new_product')}
                      className={`rounded-lg py-1.5 text-xs font-semibold ${
                        addMode === 'new_product' ? 'bg-[#E85040] text-white' : 'text-[#687181]'
                      }`}
                    >
                      New Product
                    </button>
                    <button
                      type="button"
                      onClick={() => setAddMode('existing_product')}
                      className={`rounded-lg py-1.5 text-xs font-semibold ${
                        addMode === 'existing_product' ? 'bg-[#E85040] text-white' : 'text-[#687181]'
                      }`}
                    >
                      Existing Product
                    </button>
                  </div>
                )}

                {/* Section 1: Product Information */}
                <fieldset className="space-y-3">
                  <legend className="text-xs font-bold tracking-wide text-[#687181] uppercase">
                    Product Information
                  </legend>
                  {addMode === 'existing_product' && products.length > 0 ? (
                    <div>
                      <label className="block text-xs font-medium text-[#1C2434]">Product</label>
                      <select
                        value={existingProductId}
                        onChange={(e) => {
                          setExistingProductId(e.target.value)
                          const p = productMap.get(e.target.value)
                          if (p) setSellingPrice(String(p.default_selling_price))
                        }}
                        className="mt-1 min-h-[42px] w-full rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-sm"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.unit})
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-medium text-[#1C2434]">
                          Product Name
                        </label>
                        <input
                          type="text"
                          required
                          value={productName}
                          onChange={(e) => setProductName(e.target.value)}
                          placeholder="e.g., Fresh Tomatoes"
                          className="mt-1 min-h-[42px] w-full rounded-[10px] border border-[#E5E7EB] px-3 text-sm focus:border-[#E85040] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#1C2434]">Category</label>
                        <select
                          value={categoryId}
                          onChange={(e) => {
                            setCategoryId(e.target.value)
                            const c = categoryMap.get(e.target.value)
                            if (c) setExpiryDate(addDaysToIso(purchasedDate, c.default_shelf_life_days))
                          }}
                          className="mt-1 min-h-[42px] w-full rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-sm"
                        >
                          {categories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}
                </fieldset>

                {/* Section 2: Stock Information */}
                <fieldset className="space-y-3">
                  <legend className="text-xs font-bold tracking-wide text-[#687181] uppercase">
                    Stock Information
                  </legend>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="block text-xs font-medium text-[#1C2434]">
                        Available Quantity
                      </label>
                      <input
                        type="number"
                        required
                        step="0.001"
                        min="0.001"
                        value={quantity}
                        onChange={(e) => setQuantity(e.target.value)}
                        placeholder="e.g., 25"
                        className="mt-1 min-h-[42px] w-full rounded-[10px] border border-[#E5E7EB] px-3 text-sm focus:border-[#E85040] focus:outline-none"
                      />
                    </div>
                    {addMode === 'new_product' && (
                      <div>
                        <label className="block text-xs font-medium text-[#1C2434]">Unit</label>
                        <select
                          value={unit}
                          onChange={(e) => {
                            setUnit(e.target.value)
                            setPackageUnit(e.target.value)
                          }}
                          className="mt-1 min-h-[42px] w-full rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-sm"
                        >
                          {MEASUREMENT_UNITS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div>
                      <label className="block text-xs font-medium text-[#1C2434]">
                        Original Price (৳)
                      </label>
                      <input
                        type="number"
                        required
                        step="0.01"
                        min="0.01"
                        value={sellingPrice}
                        onChange={(e) => setSellingPrice(e.target.value)}
                        placeholder="e.g., 120"
                        className="mt-1 min-h-[42px] w-full rounded-[10px] border border-[#E5E7EB] px-3 text-sm focus:border-[#E85040] focus:outline-none"
                      />
                    </div>
                  </div>
                </fieldset>

                {/* Section 3: Dates & Alerts */}
                <fieldset className="space-y-3">
                  <legend className="text-xs font-bold tracking-wide text-[#687181] uppercase">
                    Dates &amp; Alerts
                  </legend>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-medium text-[#1C2434]">
                        Stock Arrival Date
                      </label>
                      <input
                        type="date"
                        required
                        value={purchasedDate}
                        onChange={(e) => setPurchasedDate(e.target.value)}
                        className="mt-1 min-h-[42px] w-full rounded-[10px] border border-[#E5E7EB] px-3 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#1C2434]">
                        Expiration Date
                      </label>
                      <input
                        type="date"
                        required
                        value={expiryDate}
                        onChange={(e) => setExpiryDate(e.target.value)}
                        className="mt-1 min-h-[42px] w-full rounded-[10px] border border-[#E5E7EB] px-3 text-sm"
                      />
                    </div>
                  </div>
                </fieldset>

                {/* Expandable Section 4: Additional Information */}
                <div className="rounded-xl border border-[#E5E7EB] bg-[#F8F9FC] p-3">
                  <button
                    type="button"
                    onClick={() => setShowAdditional((prev) => !prev)}
                    className="flex w-full items-center justify-between text-xs font-semibold text-[#1C2434]"
                  >
                    <span>Additional Details (Cost price, Pack size)</span>
                    {showAdditional ? (
                      <ChevronDown className="h-4 w-4" />
                    ) : (
                      <ChevronRight className="h-4 w-4" />
                    )}
                  </button>

                  {showAdditional && (
                    <div className="mt-3 grid gap-3 sm:grid-cols-3">
                      <div>
                        <label className="block text-[11px] font-medium text-[#687181]">
                          Cost Price (৳)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={costPrice}
                          onChange={(e) => setCostPrice(e.target.value)}
                          placeholder="0"
                          className="mt-1 w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      {addMode === 'new_product' && (
                        <>
                          <div>
                            <label className="block text-[11px] font-medium text-[#687181]">
                              Pack Size
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              value={packageSize}
                              onChange={(e) => setPackageSize(e.target.value)}
                              className="mt-1 w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-[#687181]">
                              Low Stock Alert
                            </label>
                            <input
                              type="number"
                              min="1"
                              value={lowStockThreshold}
                              onChange={(e) => setLowStockThreshold(e.target.value)}
                              className="mt-1 w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs"
                            />
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={savingStock}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[10px] bg-[#E85040] px-4 text-sm font-semibold text-white hover:bg-[#C63D30] disabled:opacity-60"
                >
                  {savingStock && <Loader2 className="h-4 w-4 animate-spin" />}
                  Save Stock
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      <ConfirmationDialog
        open={Boolean(confirmDiscardBatch)}
        destructive
        busy={busyDiscard}
        title="Remove stock item?"
        description={`Remove unreserved stock from batch ${confirmDiscardBatch?.batch_code ?? ''}?`}
        confirmLabel="Remove Stock"
        onConfirm={handleConfirmDiscard}
        onCancel={() => setConfirmDiscardBatch(null)}
      />
    </div>
  )
}
