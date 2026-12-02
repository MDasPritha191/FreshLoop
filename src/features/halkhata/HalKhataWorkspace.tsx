import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  HeartHandshake,
  Loader2,
  Package,
  Settings,
  ShoppingCart,
  Tag,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import type {
  BatchRiskAction,
  Category,
  DiscountListing,
  DiscountOrder,
  DonationClaim,
  DonationOffer,
  FoodBank,
  InventoryBatch,
  Product,
  SalesTransaction,
  Shop,
} from '../../types/database'
import { ShopImpactPanel } from '../analytics/ShopImpactPanel'
import { ShopDonationsPanel, type ShopDonationClaimRow } from '../donations/ShopDonationsPanel'
import { ExpiryRiskRadarPanel } from '../expiry-risk/ExpiryRiskRadarPanel'
import { assessBatchesRisk } from '../expiry-risk/riskPredictionEngine'
import { ShopDealsPanel, type ShopDiscountOrderRow } from '../marketplace/ShopDealsPanel'
import { LedgerSummaryCards, type SummaryCardKey } from './LedgerSummaryCards'
import { ProductsAndBatchesPanel } from './ProductsAndBatchesPanel'
import { QuickSalePanel } from './QuickSalePanel'
import { RecentSalesLedger } from './RecentSalesLedger'
import { SummaryDetailDrawer } from './SummaryDetailDrawer'

interface HalKhataWorkspaceProps {
  shop: Shop
  settingsSlot: React.ReactNode
  onShopUpdated: () => Promise<void>
}

interface HalKhataSnapshot {
  categories: Category[]
  products: Product[]
  batches: InventoryBatch[]
  sales: SalesTransaction[]
  riskActions: BatchRiskAction[]
  listings: DiscountListing[]
  orders: ShopDiscountOrderRow[]
  donationOffers: DonationOffer[]
  donationClaims: ShopDonationClaimRow[]
  error: string | null
}

async function loadHalKhataSnapshot(shopId: string): Promise<HalKhataSnapshot> {
  const client = supabase
  if (!client) {
    return {
      categories: [],
      products: [],
      batches: [],
      sales: [],
      riskActions: [],
      listings: [],
      orders: [],
      donationOffers: [],
      donationClaims: [],
      error: null,
    }
  }

  const [catRes, prodRes, batchRes, salesRes, riskRes, listRes, orderRes, offerRes, claimRes] =
    await Promise.all([
      client.from('categories').select('*').order('name', { ascending: true }),
      client.from('products').select('*').eq('shop_id', shopId).order('name', { ascending: true }),
      client
        .from('inventory_batches')
        .select('*')
        .eq('shop_id', shopId)
        .order('expiry_date', { ascending: true }),
      client
        .from('sales_transactions')
        .select('*')
        .eq('shop_id', shopId)
        .order('created_at', { ascending: false })
        .limit(500),
      client
        .from('batch_risk_actions')
        .select('*')
        .eq('shop_id', shopId)
        .order('created_at', { ascending: false })
        .limit(100),
      client
        .from('discount_listings')
        .select('*')
        .eq('shop_id', shopId)
        .order('created_at', { ascending: false }),
      client
        .from('discount_orders')
        .select('*, customer:profiles!customer_id(full_name, phone)')
        .eq('shop_id', shopId)
        .order('created_at', { ascending: false })
        .limit(100),
      client
        .from('donation_offers')
        .select('*')
        .eq('shop_id', shopId)
        .order('created_at', { ascending: false }),
      client
        .from('donation_claims')
        .select(
          '*, food_bank:food_banks(id, organization_name, contact_person, phone, area, address)',
        )
        .eq('shop_id', shopId)
        .order('created_at', { ascending: false })
        .limit(100),
    ])

  const rawOrders = (orderRes.data ?? []) as Array<
    DiscountOrder & {
      customer:
        | { full_name: string; phone: string | null }
        | Array<{ full_name: string; phone: string | null }>
        | null
    }
  >

  const orders: ShopDiscountOrderRow[] = rawOrders.map((o) => ({
    ...o,
    customer: Array.isArray(o.customer) ? (o.customer[0] ?? null) : o.customer,
  }))

  type FoodBankSummary = Pick<
    FoodBank,
    'id' | 'organization_name' | 'contact_person' | 'phone' | 'area' | 'address'
  >

  const rawClaims = (claimRes.data ?? []) as Array<
    DonationClaim & {
      food_bank: FoodBankSummary | FoodBankSummary[] | null
    }
  >

  const donationClaims: ShopDonationClaimRow[] = rawClaims.map((c) => ({
    ...c,
    food_bank: Array.isArray(c.food_bank) ? (c.food_bank[0] ?? null) : c.food_bank,
  }))

  const error =
    catRes.error?.message ??
    prodRes.error?.message ??
    batchRes.error?.message ??
    salesRes.error?.message ??
    riskRes.error?.message ??
    listRes.error?.message ??
    orderRes.error?.message ??
    offerRes.error?.message ??
    claimRes.error?.message ??
    null

  return {
    categories: (catRes.data as Category[] | null) ?? [],
    products: (prodRes.data as Product[] | null) ?? [],
    batches: (batchRes.data as InventoryBatch[] | null) ?? [],
    sales: (salesRes.data as SalesTransaction[] | null) ?? [],
    riskActions: (riskRes.data as BatchRiskAction[] | null) ?? [],
    listings: (listRes.data as DiscountListing[] | null) ?? [],
    orders,
    donationOffers: (offerRes.data as DonationOffer[] | null) ?? [],
    donationClaims,
    error,
  }
}

type HalKhataTab =
  | 'stock'
  | 'sale'
  | 'risk'
  | 'deals'
  | 'donations'
  | 'impact'
  | 'ledger'
  | 'settings'

/**
 * Main mobile-first Shopkeeper workspace combining Digital Hal-Khata, Risk Radar, Deals, and Donations.
 */
export function HalKhataWorkspace({
  shop,
  settingsSlot,
  onShopUpdated,
}: HalKhataWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<HalKhataTab>('stock')
  const [activeDetail, setActiveDetail] = useState<SummaryCardKey | null>(null)
  const [categories, setCategories] = useState<Category[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [batches, setBatches] = useState<InventoryBatch[]>([])
  const [sales, setSales] = useState<SalesTransaction[]>([])
  const [riskActions, setRiskActions] = useState<BatchRiskAction[]>([])
  const [listings, setListings] = useState<DiscountListing[]>([])
  const [orders, setOrders] = useState<ShopDiscountOrderRow[]>([])
  const [donationOffers, setDonationOffers] = useState<DonationOffer[]>([])
  const [donationClaims, setDonationClaims] = useState<ShopDonationClaimRow[]>([])
  const [loadedShopId, setLoadedShopId] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  const applySnapshot = useCallback((shopId: string, snapshot: HalKhataSnapshot) => {
    setCategories(snapshot.categories)
    setProducts(snapshot.products)
    setBatches(snapshot.batches)
    setSales(snapshot.sales)
    setRiskActions(snapshot.riskActions)
    setListings(snapshot.listings)
    setOrders(snapshot.orders)
    setDonationOffers(snapshot.donationOffers)
    setDonationClaims(snapshot.donationClaims)
    setLoadError(snapshot.error)
    setLoadedShopId(shopId)
  }, [])

  const refreshData = useCallback(async () => {
    const snapshot = await loadHalKhataSnapshot(shop.id)
    applySnapshot(shop.id, snapshot)
  }, [applySnapshot, shop.id])

  useEffect(() => {
    let active = true
    void loadHalKhataSnapshot(shop.id).then((snapshot) => {
      if (!active) return
      applySnapshot(shop.id, snapshot)
    })

    return () => {
      active = false
    }
  }, [applySnapshot, shop.id])

  const loading = loadedShopId !== shop.id

  if (loading) {
    return (
      <div className="flex min-h-[30vh] items-center justify-center text-sm text-slate-600">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-600" />
        Loading Digital Hal-Khata &amp; Redistribution...
      </div>
    )
  }

  const handleToggleDetail = (key: SummaryCardKey) => {
    setActiveDetail((prev) => (prev === key ? null : key))
  }

  const atRiskAssessments = assessBatchesRisk({
    batches,
    products,
    categories,
    sales,
    criticalThresholdDays: shop.critical_threshold_days,
    warningThresholdDays: shop.warning_threshold_days,
  }).filter((a) => a.riskLevel !== 'Low Risk')

  const riskAlertCount = atRiskAssessments.length
  const pendingPickupCount = orders.filter((o) => o.status === 'reserved').length
  const activeDonationRequestsCount = donationClaims.filter(
    (c) => c.status === 'pending_approval' || c.status === 'approved_reserved',
  ).length

  const tabs: {
    id: HalKhataTab
    label: string
    icon: typeof Package
    badgeCount?: number
  }[] = [
    { id: 'stock', label: `Stock & Batches (${batches.length})`, icon: Package },
    { id: 'sale', label: 'Quick Sale', icon: ShoppingCart },
    {
      id: 'risk',
      label: 'Expiry & AI Risk Radar',
      icon: AlertTriangle,
      badgeCount: riskAlertCount,
    },
    {
      id: 'deals',
      label: 'Discount Deals',
      icon: Tag,
      badgeCount: pendingPickupCount,
    },
    {
      id: 'donations',
      label: 'Food Bank Donations',
      icon: HeartHandshake,
      badgeCount: activeDonationRequestsCount,
    },
    { id: 'impact', label: 'Impact Analytics', icon: BarChart3 },
    { id: 'ledger', label: `Sales Ledger (${sales.length})`, icon: BookOpen },
    { id: 'settings', label: 'Shop Settings', icon: Settings },
  ]

  return (
    <div className="space-y-6">
      {loadError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {loadError}
        </div>
      )}

      <LedgerSummaryCards
        sales={sales}
        batches={batches}
        warningThresholdDays={shop.warning_threshold_days}
        activeDetail={activeDetail}
        onToggleDetail={handleToggleDetail}
      />

      {activeDetail && (
        <SummaryDetailDrawer
          detailKey={activeDetail}
          sales={sales}
          products={products}
          batches={batches}
          criticalThresholdDays={shop.critical_threshold_days}
          warningThresholdDays={shop.warning_threshold_days}
          onClose={() => setActiveDetail(null)}
        />
      )}

      {/* Mobile-friendly tab switcher */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {tabs.map((tab) => {
          const Icon = tab.icon
          const isSelected = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold transition-colors sm:text-sm ${
                isSelected
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
              {typeof tab.badgeCount === 'number' && tab.badgeCount > 0 && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                    isSelected
                      ? 'bg-white text-emerald-700'
                      : 'bg-amber-100 text-amber-900'
                  }`}
                >
                  {tab.badgeCount}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {activeTab === 'stock' && (
        <ProductsAndBatchesPanel
          shop={shop}
          categories={categories}
          products={products}
          batches={batches}
          onDataChanged={refreshData}
        />
      )}

      {activeTab === 'sale' && (
        <QuickSalePanel
          shop={shop}
          products={products}
          batches={batches}
          onSaleRecorded={refreshData}
        />
      )}

      {activeTab === 'risk' && (
        <ExpiryRiskRadarPanel
          shop={shop}
          categories={categories}
          products={products}
          batches={batches}
          sales={sales}
          riskActions={riskActions}
          onDataChanged={refreshData}
          onShopUpdated={onShopUpdated}
          onOpenDealsTab={() => setActiveTab('deals')}
          onOpenDonationsTab={() => setActiveTab('donations')}
        />
      )}

      {activeTab === 'deals' && (
        <ShopDealsPanel
          shop={shop}
          products={products}
          batches={batches}
          riskActions={riskActions}
          listings={listings}
          orders={orders}
          donationOffers={donationOffers}
          onDataChanged={refreshData}
        />
      )}

      {activeTab === 'donations' && (
        <ShopDonationsPanel
          shop={shop}
          products={products}
          batches={batches}
          riskActions={riskActions}
          offers={donationOffers}
          claims={donationClaims}
          discountListings={listings}
          onDataChanged={refreshData}
        />
      )}

      {activeTab === 'impact' && (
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
      )}

      {activeTab === 'ledger' && (
        <RecentSalesLedger sales={sales.slice(0, 50)} products={products} batches={batches} />
      )}

      {activeTab === 'settings' && settingsSlot}
    </div>
  )
}
