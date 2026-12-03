import { ExternalLink, MapPin, Phone, Star, Store } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { SellerSectionKey } from '../../components/layout/SellerSidebar'
import { ListRowsSkeleton } from '../../components/ui/LoadingSkeleton'
import { StoreCoverVisual } from '../../components/ui/ProductVisual'
import { StatusBadge } from '../../components/ui/StatusBadge'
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
  Review,
  SalesTransaction,
  Shop,
} from '../../types/database'
import type { ShopDonationClaimRow } from '../donations/ShopDonationsPanel'
import type { ShopDiscountOrderRow } from '../marketplace/ShopDealsPanel'
import { CreateDonationDialog } from '../seller/CreateDonationDialog'
import { CreateListingDialog } from '../seller/CreateListingDialog'
import { MyStockSection } from '../seller/MyStockSection'
import { SellerDashboardSection } from '../seller/SellerDashboardSection'
import { SellerDonationsSection } from '../seller/SellerDonationsSection'
import { SellerExpirationSection } from '../seller/SellerExpirationSection'
import { SellerOrdersSection } from '../seller/SellerOrdersSection'
import { SellerSellingPostsSection } from '../seller/SellerSellingPostsSection'
import { LedgerSummaryCards, type SummaryCardKey } from './LedgerSummaryCards'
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
  reviews: Review[]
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
      reviews: [],
      error: null,
    }
  }

  const [
    catRes,
    prodRes,
    batchRes,
    salesRes,
    riskRes,
    listRes,
    orderRes,
    offerRes,
    claimRes,
    revRes,
  ] = await Promise.all([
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
      .select('*, food_bank:food_banks(id, organization_name, contact_person, phone, area, address)')
      .eq('shop_id', shopId)
      .order('created_at', { ascending: false })
      .limit(100),
    client
      .from('reviews')
      .select('*')
      .eq('target_type', 'shop')
      .eq('target_shop_id', shopId)
      .order('updated_at', { ascending: false }),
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
    reviews: (revRes.data as Review[] | null) ?? [],
    error,
  }
}

/**
 * Seller Business Workspace synced with SellerSidebar navigation tabs.
 */
export function HalKhataWorkspace({ shop, settingsSlot }: HalKhataWorkspaceProps) {
  const [searchParams] = useSearchParams()
  const activeSection = (searchParams.get('tab') as SellerSectionKey) || 'dashboard'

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
  const [reviews, setReviews] = useState<Review[]>([])
  const [loadedShopId, setLoadedShopId] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [sellModalBatchId, setSellModalBatchId] = useState<string | null>(null)
  const [sellModalDiscountPct, setSellModalDiscountPct] = useState<number>(30)
  const [sellModalOpen, setSellModalOpen] = useState(false)

  const [donateModalBatchId, setDonateModalBatchId] = useState<string | null>(null)
  const [donateModalOpen, setDonateModalOpen] = useState(false)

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
    setReviews(snapshot.reviews)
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
      if (active) applySnapshot(shop.id, snapshot)
    })
    return () => {
      active = false
    }
  }, [applySnapshot, shop.id])

  const loading = loadedShopId !== shop.id

  if (loading) {
    return <ListRowsSkeleton count={5} />
  }

  const openSellModal = (batchId?: string, discountPct = 30) => {
    setSellModalBatchId(batchId ?? null)
    setSellModalDiscountPct(discountPct)
    setSellModalOpen(true)
  }

  const openDonateModal = (batchId?: string) => {
    setDonateModalBatchId(batchId ?? null)
    setDonateModalOpen(true)
  }

  const avgRating =
    reviews.length > 0
      ? (reviews.reduce((s, r) => s + Number(r.rating), 0) / reviews.length).toFixed(1)
      : null

  return (
    <div className="space-y-6">
      {loadError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#B91C1C]">
          {loadError}
        </div>
      )}

      {activeSection === 'dashboard' && (
        <SellerDashboardSection
          shop={shop}
          categories={categories}
          products={products}
          batches={batches}
          sales={sales}
          riskActions={riskActions}
          listings={listings}
          orders={orders}
          donationOffers={donationOffers}
          donationClaims={donationClaims}
          onOpenSellModal={openSellModal}
          onOpenDonateModal={openDonateModal}
        />
      )}

      {activeSection === 'stock' && (
        <MyStockSection
          shop={shop}
          categories={categories}
          products={products}
          batches={batches}
          listings={listings}
          offers={donationOffers}
          onDataChanged={refreshData}
          onOpenSellModal={(batchId) => openSellModal(batchId)}
          onOpenDonateModal={(batchId) => openDonateModal(batchId)}
        />
      )}

      {activeSection === 'expiring' && (
        <SellerExpirationSection
          shop={shop}
          products={products}
          batches={batches}
          listings={listings}
          onDataChanged={refreshData}
          onOpenSellModal={(batchId) => openSellModal(batchId)}
          onOpenDonateModal={(batchId) => openDonateModal(batchId)}
        />
      )}

      {activeSection === 'deals' && (
        <SellerSellingPostsSection
          shop={shop}
          categories={categories}
          products={products}
          batches={batches}
          listings={listings}
          donationOffers={donationOffers}
          onDataChanged={refreshData}
          onOpenCreateSellModal={() => openSellModal()}
        />
      )}

      {activeSection === 'donations' && (
        <SellerDonationsSection
          categories={categories}
          products={products}
          batches={batches}
          offers={donationOffers}
          claims={donationClaims}
          onDataChanged={refreshData}
          onOpenCreateDonationModal={() => openDonateModal()}
        />
      )}

      {activeSection === 'orders' && (
        <SellerOrdersSection
          products={products}
          listings={listings}
          orders={orders}
          onDataChanged={refreshData}
        />
      )}

      {activeSection === 'sale' && (
        <div className="space-y-6">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#1C2434]">POS &amp; Quick Sale</h1>
            <p className="text-sm text-[#687181]">
              Record in-store sales with automatic FEFO batch selection and payment tracking.
            </p>
          </div>
          <LedgerSummaryCards
            sales={sales}
            batches={batches}
            warningThresholdDays={shop.warning_threshold_days}
            activeDetail={activeDetail}
            onToggleDetail={(k) => setActiveDetail((prev) => (prev === k ? null : k))}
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
          <QuickSalePanel
            shop={shop}
            products={products}
            batches={batches}
            onSaleRecorded={refreshData}
          />
          <RecentSalesLedger sales={sales} products={products} batches={batches} />
        </div>
      )}

      {activeSection === 'store' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-[#1C2434]">My Store</h1>
              <p className="text-sm text-[#687181]">Your public storefront profile seen by shoppers.</p>
            </div>
            <Link
              to={`/stores/${shop.id}`}
              className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#E85040] px-4 py-2 text-xs font-semibold text-white hover:bg-[#C63D30]"
            >
              Open Public Store Page
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white">
            <StoreCoverVisual storeName={shop.name} area={shop.area} />
            <div className="p-6 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-bold text-[#1C2434]">{shop.name}</h2>
                <StatusBadge icon={Store} label={shop.status} tone="peach" />
                {avgRating && (
                  <span className="inline-flex items-center gap-1 text-sm font-bold text-[#1C2434]">
                    <Star className="h-4 w-4 fill-[#F59E0B] text-[#F59E0B]" />
                    {avgRating} ({reviews.length})
                  </span>
                )}
              </div>
              <p className="flex items-center gap-2 text-sm text-[#687181]">
                <MapPin className="h-4 w-4 text-[#E85040]" />
                {shop.address}, {shop.area}
              </p>
              <p className="flex items-center gap-2 text-sm text-[#687181]">
                <Phone className="h-4 w-4 text-[#E85040]" />
                {shop.phone}
              </p>
            </div>
          </div>
        </div>
      )}

      {activeSection === 'reviews' && (
        <div className="space-y-5">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#1C2434]">Store Reviews</h1>
            <p className="text-sm text-[#687181]">
              Feedback left by customers and verified partner organizations.
            </p>
          </div>

          {reviews.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#E5E7EB] bg-white p-8 text-center">
              <p className="font-semibold text-[#1C2434]">No reviews yet</p>
              <p className="mt-1 text-sm text-[#687181]">
                Reviews from customers and partner organizations will appear here.
              </p>
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {reviews.map((rev) => (
                <div key={rev.id} className="rounded-2xl border border-[#E5E7EB] bg-white p-5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-[#1C2434]">{rev.reviewer_name}</span>
                    <span className="inline-flex items-center gap-1 text-sm font-bold text-[#1C2434]">
                      <Star className="h-4 w-4 fill-[#F59E0B] text-[#F59E0B]" />
                      {rev.rating}.0
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-[#687181]">{rev.comment}</p>
                  <p className="mt-2 text-xs text-[#687181]">
                    {rev.reviewer_role === 'food_bank' ? 'Verified Organization' : 'Customer'} ·{' '}
                    {new Date(rev.updated_at).toLocaleDateString('en-BD', { dateStyle: 'medium' })}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeSection === 'settings' && (
        <div className="space-y-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#1C2434]">Store Settings</h1>
            <p className="text-sm text-[#687181]">
              Customize expiration alert thresholds for your store inventory.
            </p>
          </div>
          {settingsSlot}
        </div>
      )}

      <CreateListingDialog
        key={`sell-${sellModalOpen}-${sellModalBatchId ?? 'any'}`}
        open={sellModalOpen}
        shop={shop}
        products={products}
        categories={categories}
        batches={batches}
        listings={listings}
        initialBatchId={sellModalBatchId}
        initialDiscountPct={sellModalDiscountPct}
        onClose={() => setSellModalOpen(false)}
        onPublished={refreshData}
      />

      <CreateDonationDialog
        key={`don-${donateModalOpen}-${donateModalBatchId ?? 'any'}`}
        open={donateModalOpen}
        shop={shop}
        products={products}
        categories={categories}
        batches={batches}
        offers={donationOffers}
        initialBatchId={donateModalBatchId}
        onClose={() => setDonateModalOpen(false)}
        onCreated={refreshData}
      />
    </div>
  )
}
