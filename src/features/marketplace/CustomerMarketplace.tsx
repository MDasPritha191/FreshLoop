import {
  ArrowDownUp,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  MapPin,
  Search,
  ShoppingBag,
  ShoppingBasket,
  Star,
  Tag,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context/useAuth'
import { useCart } from '../../context/useCart'
import { supabase } from '../../lib/supabase'
import type {
  Category,
  DiscountListing,
  DiscountOrder,
  InventoryBatch,
  Product,
  Review,
  Shop,
} from '../../types/database'
import { formatBdt, formatProductSpec, getDaysUntilExpiry } from '../halkhata/halkhataUtils'
import { buildShopRatingMap, type RatingSummary } from '../reviews/reviewUtils'
import { CustomerBasketPanel } from './CustomerBasketPanel'
import { WeightAmountSelector } from './WeightAmountSelector'
import { formatGrams, getGramsPerUnit } from './weightPricingUtils'

interface MarketplaceListingRow extends DiscountListing {
  product: Pick<
    Product,
    'id' | 'name' | 'unit' | 'package_size' | 'package_unit' | 'category_id'
  > | null
  batch: Pick<InventoryBatch, 'id' | 'batch_code' | 'available_quantity' | 'expiry_date' | 'status'> | null
  shop: Pick<Shop, 'id' | 'name' | 'area' | 'address' | 'phone' | 'status'> | null
}

interface CustomerOrderRow extends DiscountOrder {
  listing:
    | (Pick<DiscountListing, 'id' | 'pickup_instructions' | 'product_id'> & {
        product: Pick<Product, 'id' | 'name' | 'unit' | 'package_size' | 'package_unit'> | null
      })
    | null
  shop: Pick<Shop, 'id' | 'name' | 'area' | 'address' | 'phone'> | null
}

interface MarketplaceSnapshot {
  categories: Category[]
  listings: MarketplaceListingRow[]
  myOrders: CustomerOrderRow[]
  shopRatings: Record<string, RatingSummary>
  fetchedAtMs: number
  error: string | null
}

function unwrapOne<T>(val: T | T[] | null): T | null {
  if (!val) return null
  return Array.isArray(val) ? (val[0] ?? null) : val
}

async function loadMarketplaceSnapshot(userId: string): Promise<MarketplaceSnapshot> {
  const client = supabase
  if (!client) {
    return {
      categories: [],
      listings: [],
      myOrders: [],
      shopRatings: {},
      fetchedAtMs: Date.now(),
      error: null,
    }
  }

  const [catRes, listRes, ordersRes, revRes] = await Promise.all([
    client.from('categories').select('*').order('name', { ascending: true }),
    client
      .from('discount_listings')
      .select(
        '*, product:products(id, name, unit, package_size, package_unit, category_id), batch:inventory_batches(id, batch_code, available_quantity, expiry_date, status), shop:shops(id, name, area, address, phone, status)',
      )
      .eq('status', 'active')
      .order('created_at', { ascending: false }),
    client
      .from('discount_orders')
      .select(
        '*, listing:discount_listings(id, pickup_instructions, product_id, product:products(id, name, unit, package_size, package_unit)), shop:shops(id, name, area, address, phone)',
      )
      .eq('customer_id', userId)
      .order('created_at', { ascending: false }),
    client.from('reviews').select('*').eq('target_type', 'shop'),
  ])

  const rawListings = (listRes.data ?? []) as Array<
    DiscountListing & {
      product: MarketplaceListingRow['product'] | MarketplaceListingRow['product'][]
      batch: MarketplaceListingRow['batch'] | MarketplaceListingRow['batch'][]
      shop: MarketplaceListingRow['shop'] | MarketplaceListingRow['shop'][]
    }
  >

  const listings: MarketplaceListingRow[] = rawListings.map((row) => ({
    ...row,
    product: unwrapOne(row.product),
    batch: unwrapOne(row.batch),
    shop: unwrapOne(row.shop),
  }))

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
      shop: CustomerOrderRow['shop'] | CustomerOrderRow['shop'][]
    }
  >

  const myOrders: CustomerOrderRow[] = rawOrders.map((o) => {
    const unwrappedListing = unwrapOne(o.listing)
    return {
      ...o,
      listing: unwrappedListing
        ? { ...unwrappedListing, product: unwrapOne(unwrappedListing.product) }
        : null,
      shop: unwrapOne(o.shop),
    }
  })

  const shopRatings = buildShopRatingMap((revRes.data as Review[] | null) ?? [])

  const error = catRes.error?.message ?? listRes.error?.message ?? ordersRes.error?.message ?? null

  return {
    categories: (catRes.data as Category[] | null) ?? [],
    listings,
    myOrders,
    shopRatings,
    fetchedAtMs: Date.now(),
    error,
  }
}

type PrimarySortAxis = 'expiry' | 'price'
type ExpirySortDirection = 'close_to_far' | 'far_to_close'
type PriceSortDirection = 'low_to_high' | 'high_to_low'

/**
 * Redesigned Customer Smart Discount Marketplace:
 * - Add items by Weight (grams) OR Monetary Amount (BDT ৳) with instant recalculation
 * - Live editable Basket panel with automatic total updates
 * - Clear Expiry Date & Price sorting + My Reservations management
 */
export function CustomerMarketplace() {
  const { user, profile } = useAuth()
  const { items: basketItems, itemCount, totalPayable, upsertItem } = useCart()
  const [searchParams, setSearchParams] = useSearchParams()
  const activeTab = searchParams.get('tab') === 'reservations' ? 'reservations' : 'deals'
  const viewBasket = searchParams.get('view') === 'basket'

  const [categories, setCategories] = useState<Category[]>([])
  const [listings, setListings] = useState<MarketplaceListingRow[]>([])
  const [myOrders, setMyOrders] = useState<CustomerOrderRow[]>([])
  const [shopRatings, setShopRatings] = useState<Record<string, RatingSummary>>({})
  const [snapshotNowMs, setSnapshotNowMs] = useState<number>(0)
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [selectedCategoryId, setSelectedCategoryId] = useState('all')
  const [searchTerm, setSearchTerm] = useState('')

  const [primarySort, setPrimarySort] = useState<PrimarySortAxis>('expiry')
  const [expiryDirection, setExpiryDirection] = useState<ExpirySortDirection>('close_to_far')
  const [priceDirection, setPriceDirection] = useState<PriceSortDirection>('low_to_high')

  const [busyOrderId, setBusyOrderId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionSuccess, setActionSuccess] = useState<string | null>(null)

  const applySnapshot = useCallback((uid: string, snap: MarketplaceSnapshot) => {
    setCategories(snap.categories)
    setListings(snap.listings)
    setMyOrders(snap.myOrders)
    setShopRatings(snap.shopRatings)
    setSnapshotNowMs(snap.fetchedAtMs)
    setLoadError(snap.error)
    setLoadedUserId(uid)
  }, [])

  const refreshMarket = useCallback(async () => {
    if (!user) return
    const snap = await loadMarketplaceSnapshot(user.id)
    applySnapshot(user.id, snap)
  }, [applySnapshot, user])

  useEffect(() => {
    if (!user || !supabase) return
    let active = true
    void loadMarketplaceSnapshot(user.id).then((snap) => {
      if (!active) return
      applySnapshot(user.id, snap)
    })
    return () => {
      active = false
    }
  }, [applySnapshot, user])

  useEffect(() => {
    if (!viewBasket || activeTab !== 'deals') return
    const el = document.getElementById('basket-panel')
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [activeTab, viewBasket])

  if (!user) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <ShoppingBag className="h-6 w-6" />
          </span>
          <div>
            <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Discount Marketplace</h1>
            <p className="text-sm text-slate-600">
              Sign in to browse discounted near-expiry groceries, choose exact grams or BDT (৳)
              amounts, and build your pickup basket.
            </p>
          </div>
        </div>
        <Link
          to="/auth"
          className="mt-5 inline-flex rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          Sign In / Create Account
        </Link>
      </div>
    )
  }

  const loading = loadedUserId !== user.id
  const isCustomer = !profile || profile.role === 'customer'
  const categoryMap = new Map(categories.map((c) => [c.id, c]))
  const basketByListingId = new Map(basketItems.map((i) => [i.listingId, i]))

  const liveDeals = listings
    .filter((deal) => {
      if (!deal.product || !deal.batch || !deal.shop) return false
      if (deal.shop.status !== 'active') return false
      if (deal.batch.status !== 'active') return false
      if (getDaysUntilExpiry(deal.batch.expiry_date) < 0) return false
      if (new Date(deal.pickup_deadline).getTime() <= snapshotNowMs) return false
      const remaining = Math.min(
        Number(deal.batch.available_quantity),
        Math.max(Number(deal.listed_quantity) - Number(deal.claimed_quantity ?? 0), 0),
      )
      if (remaining <= 0) return false

      const matchesCat =
        selectedCategoryId === 'all' || deal.product.category_id === selectedCategoryId
      const q = searchTerm.trim().toLowerCase()
      const matchesSearch =
        q === '' ||
        deal.product.name.toLowerCase().includes(q) ||
        deal.shop.name.toLowerCase().includes(q) ||
        deal.shop.area.toLowerCase().includes(q)
      return matchesCat && matchesSearch
    })
    .sort((a, b) => {
      const expiryCompare = (a.batch?.expiry_date ?? '').localeCompare(b.batch?.expiry_date ?? '')
      const signedExpiry = expiryDirection === 'close_to_far' ? expiryCompare : -expiryCompare

      const priceCompare = Number(a.discounted_unit_price) - Number(b.discounted_unit_price)
      const signedPrice = priceDirection === 'low_to_high' ? priceCompare : -priceCompare

      if (primarySort === 'expiry') {
        return signedExpiry !== 0 ? signedExpiry : signedPrice
      }
      return signedPrice !== 0 ? signedPrice : signedExpiry
    })

  const handleReservedOrders = async (createdOrders: DiscountOrder[]) => {
    const codes = createdOrders.map((o) => o.order_code).join(', ')
    setActionError(null)
    setActionSuccess(
      `Reserved ${createdOrders.length} item${createdOrders.length > 1 ? 's' : ''}! Order code${createdOrders.length > 1 ? 's' : ''}: ${codes}`,
    )
    await refreshMarket()
  }

  const handleCancelReservation = async (order: CustomerOrderRow) => {
    if (!supabase) return
    setBusyOrderId(order.id)
    setActionError(null)
    setActionSuccess(null)

    const { error } = await supabase.rpc('cancel_discount_order', {
      p_order_id: order.id,
    })

    setBusyOrderId(null)
    if (error) {
      setActionError(error.message)
      return
    }
    setActionSuccess(
      `Cancelled reservation ${order.order_code} and released stock back to the shop.`,
    )
    await refreshMarket()
  }

  const activeReservationCount = myOrders.filter((o) => o.status === 'reserved').length

  return (
    <div className="space-y-6 pb-16 sm:pb-0">
      {/* Compact Header & Tab Switcher */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:flex-row sm:items-center sm:p-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Discount Marketplace</h1>
          <p className="mt-0.5 text-xs text-slate-600 sm:text-sm">
            Select by <strong>weight (grams)</strong> or <strong>budget (৳)</strong>, review your
            basket, and reserve for pickup.
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setSearchParams({})}
            className={`rounded-xl border px-4 py-2 text-xs font-semibold transition-colors sm:text-sm ${
              activeTab === 'deals'
                ? 'border-emerald-600 bg-emerald-600 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            Live Deals ({liveDeals.length})
          </button>
          <button
            type="button"
            onClick={() => setSearchParams({ tab: 'reservations' })}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-semibold transition-colors sm:text-sm ${
              activeTab === 'reservations'
                ? 'border-emerald-600 bg-emerald-600 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            My Reservations ({myOrders.length})
            {activeReservationCount > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold ${
                  activeTab === 'reservations'
                    ? 'bg-white text-emerald-700'
                    : 'bg-amber-100 text-amber-900'
                }`}
              >
                {activeReservationCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {loadError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {loadError}
        </div>
      )}

      {actionError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {actionError}
        </div>
      )}

      {actionSuccess && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
            {actionSuccess}
          </span>
          {activeTab === 'deals' && (
            <button
              type="button"
              onClick={() => setSearchParams({ tab: 'reservations' })}
              className="text-xs font-bold text-emerald-800 underline"
            >
              View My Reservations
            </button>
          )}
        </div>
      )}

      {loading ? (
        <div className="flex min-h-[25vh] items-center justify-center text-sm text-slate-600">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-600" />
          Loading marketplace...
        </div>
      ) : activeTab === 'deals' ? (
        <div className="grid gap-6 lg:grid-cols-3 lg:items-start">
          {/* Left 2 Columns: Search, Sorting, Category Filter & Deals */}
          <div className="space-y-4 lg:col-span-2">
            <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search product, shop, or neighborhood..."
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-3 pl-9 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>

              {/* Clean 2-Axis Sorting */}
              <div className="grid gap-2.5 sm:grid-cols-2">
                <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <Clock className="h-3.5 w-3.5 text-amber-600" />
                    Expiry
                  </span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setPrimarySort('expiry')
                        setExpiryDirection('close_to_far')
                      }}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                        primarySort === 'expiry' && expiryDirection === 'close_to_far'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-white text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      Soonest
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPrimarySort('expiry')
                        setExpiryDirection('far_to_close')
                      }}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                        primarySort === 'expiry' && expiryDirection === 'far_to_close'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-white text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      Latest
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <ArrowDownUp className="h-3.5 w-3.5 text-emerald-700" />
                    Price (৳)
                  </span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setPrimarySort('price')
                        setPriceDirection('low_to_high')
                      }}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                        primarySort === 'price' && priceDirection === 'low_to_high'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-white text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      Low → High
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPrimarySort('price')
                        setPriceDirection('high_to_low')
                      }}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                        primarySort === 'price' && priceDirection === 'high_to_low'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-white text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      High → Low
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex gap-1.5 overflow-x-auto pt-1">
                <button
                  type="button"
                  onClick={() => setSelectedCategoryId('all')}
                  className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                    selectedCategoryId === 'all'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  All
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategoryId(cat.id)}
                    className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                      selectedCategoryId === cat.id
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
            </div>

            {liveDeals.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
                <p className="font-semibold text-slate-900">No matching discount deals</p>
                <p className="mt-1 text-sm text-slate-500">
                  Try clearing your search or selecting All categories.
                </p>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {liveDeals.map((deal) => {
                  if (!deal.product || !deal.batch || !deal.shop) return null
                  const category = categoryMap.get(deal.product.category_id)
                  const daysLeft = getDaysUntilExpiry(deal.batch.expiry_date)
                  const availableNow = Math.min(
                    Number(deal.batch.available_quantity),
                    Math.max(Number(deal.listed_quantity) - Number(deal.claimed_quantity ?? 0), 0),
                  )
                  const gramsPerUnit = getGramsPerUnit(deal.product)
                  const availableGrams =
                    gramsPerUnit !== null ? Math.floor(availableNow * gramsPerUnit) : null
                  const ratingSummary = shopRatings[deal.shop.id]
                  const inBasket = basketByListingId.get(deal.id)

                  return (
                    <div
                      key={deal.id}
                      className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                            {category?.name ?? 'Grocery'}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                              {daysLeft === 0 ? 'Expires today' : `${daysLeft}d left`}
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                              <Tag className="h-3 w-3" />
                              {Number(deal.discount_percent)}% OFF
                            </span>
                          </div>
                        </div>

                        <div>
                          <Link
                            to={`/marketplace/deal/${deal.id}`}
                            className="text-base font-bold text-slate-900 hover:text-emerald-700"
                          >
                            {deal.product.name}
                          </Link>
                          <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3.5 w-3.5 text-slate-400" />
                              {deal.shop.name} · {deal.shop.area}
                            </span>
                            <Link
                              to={`/reviews?type=shop&shopId=${deal.shop.id}`}
                              className="inline-flex items-center gap-1 font-semibold text-amber-800 hover:underline"
                            >
                              <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                              {ratingSummary ? `${ratingSummary.average.toFixed(1)}` : 'Rate'}
                            </Link>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-baseline justify-between gap-2 border-y border-slate-100 py-2.5">
                          <div className="flex items-baseline gap-2 tabular-nums">
                            <span className="text-xl font-bold text-slate-900">
                              {formatBdt(Number(deal.discounted_unit_price))}
                            </span>
                            <span className="text-xs text-slate-400 line-through">
                              {formatBdt(Number(deal.original_unit_price))}
                            </span>
                            <span className="text-xs text-slate-500">/ {deal.product.unit}</span>
                          </div>
                          <span className="text-xs font-medium text-slate-600 tabular-nums">
                            {availableGrams !== null
                              ? `${formatGrams(availableGrams)} left`
                              : `${availableNow} ${deal.product.unit} left`}
                          </span>
                        </div>
                      </div>

                      {isCustomer ? (
                        <WeightAmountSelector
                          compact
                          product={{
                            name: deal.product.name,
                            unit: deal.product.unit,
                            package_size: deal.product.package_size,
                            package_unit: deal.product.package_unit,
                          }}
                          discountedUnitPrice={Number(deal.discounted_unit_price)}
                          originalUnitPrice={Number(deal.original_unit_price)}
                          maxAvailableUnits={availableNow}
                          initialMode={inBasket?.inputMode}
                          initialRawValue={inBasket?.rawInput}
                          submitLabel={inBasket ? 'Update Basket' : 'Add to Basket'}
                          secondaryAction={
                            <Link
                              to={`/marketplace/deal/${deal.id}`}
                              aria-label={`View full details for ${deal.product.name}`}
                              className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              Details
                              <ExternalLink className="h-3.5 w-3.5" />
                            </Link>
                          }
                          onSubmitSelection={(calc, mode, rawInput) => {
                            if (!deal.product || !deal.shop) return
                            upsertItem({
                              listingId: deal.id,
                              shopId: deal.shop.id,
                              shopName: deal.shop.name,
                              shopArea: deal.shop.area,
                              productName: deal.product.name,
                              productSpec: formatProductSpec(deal.product),
                              unit: deal.product.unit,
                              packageSize: Number(deal.product.package_size ?? 1),
                              packageUnit: deal.product.package_unit,
                              discountedUnitPrice: Number(deal.discounted_unit_price),
                              originalUnitPrice: Number(deal.original_unit_price),
                              maxAvailableUnits: availableNow,
                              pickupDeadline: deal.pickup_deadline,
                              inputMode: mode,
                              rawInput,
                              quantityUnits: calc.quantityUnits,
                              grams: calc.grams,
                              totalPrice: calc.totalPrice,
                              originalTotalPrice: calc.originalTotalPrice,
                              savingsAmount: calc.savingsAmount,
                            })
                            setActionError(null)
                            setActionSuccess(
                              `${inBasket ? 'Updated' : 'Added'} ${deal.product.name} (${
                                calc.grams !== null
                                  ? formatGrams(calc.grams)
                                  : `${calc.quantityUnits} ${deal.product.unit}`
                              } · ${formatBdt(calc.totalPrice)}) in your basket.`,
                            )
                          }}
                        />
                      ) : (
                        <Link
                          to={`/marketplace/deal/${deal.id}`}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          View Deal Details
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* Right Column: Sticky Editable Basket */}
          {isCustomer && (
            <div className="lg:col-span-1">
              <CustomerBasketPanel onReservedOrders={handleReservedOrders} />
            </div>
          )}
        </div>
      ) : (
        /* My Reservations Tab */
        <div className="space-y-3">
          {myOrders.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <p className="font-semibold text-slate-900">No reservations yet</p>
              <p className="mt-1 text-sm text-slate-500">
                Add products by weight or budget from Live Deals and reserve them to see your pickup
                codes here.
              </p>
            </div>
          ) : (
            myOrders.map((order) => {
              const prod = order.listing?.product ?? null
              const isReserved = order.status === 'reserved'
              const gramsPerUnit = prod ? getGramsPerUnit(prod) : null
              const orderGrams =
                gramsPerUnit !== null ? Math.round(Number(order.quantity) * gramsPerUnit) : null

              return (
                <div
                  key={order.id}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-900">
                        {order.order_code}
                      </span>
                      <span className="text-base font-bold text-slate-900">
                        {prod?.name ?? 'Discounted Item'}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          order.status === 'reserved'
                            ? 'bg-amber-100 text-amber-900'
                            : order.status === 'picked_up'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {order.status === 'reserved'
                          ? 'Reserved — Ready for Pickup'
                          : order.status === 'picked_up'
                            ? 'Picked Up'
                            : order.status}
                      </span>
                    </div>

                    <p className="text-sm text-slate-700 tabular-nums">
                      Selected:{' '}
                      <strong>
                        {orderGrams !== null
                          ? formatGrams(orderGrams)
                          : `${Number(order.quantity)} ${prod?.unit ?? 'units'}`}
                      </strong>{' '}
                      · Total Payable: <strong>{formatBdt(Number(order.total_amount))}</strong>
                    </p>

                    {order.shop && (
                      <p className="text-xs text-slate-600">
                        Shop: <strong>{order.shop.name}</strong> ({order.shop.area},{' '}
                        {order.shop.address}) · {order.shop.phone}
                      </p>
                    )}

                    {order.listing?.pickup_instructions && (
                      <p className="text-xs text-slate-500">
                        Instructions: {order.listing.pickup_instructions}
                      </p>
                    )}

                    <p className="text-xs text-slate-500">
                      Pickup deadline:{' '}
                      {new Date(order.pickup_by).toLocaleString('en-BD', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {order.shop && (
                      <Link
                        to={`/reviews?type=shop&shopId=${order.shop.id}`}
                        className="inline-flex shrink-0 items-center justify-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                      >
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                        Rate Shop
                      </Link>
                    )}

                    {isReserved && (
                      <button
                        type="button"
                        disabled={busyOrderId === order.id}
                        onClick={() => void handleCancelReservation(order)}
                        className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-white px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                      >
                        <X className="h-3.5 w-3.5" />
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>
      )}

      {/* Mobile Floating Basket Jump Bar */}
      {activeTab === 'deals' && isCustomer && itemCount > 0 && (
        <div className="fixed inset-x-3 bottom-3 z-20 lg:hidden">
          <a
            href="#basket-panel"
            className="flex items-center justify-between rounded-2xl bg-slate-900 px-4 py-3 text-white shadow-lg"
          >
            <span className="inline-flex items-center gap-2 text-xs font-semibold">
              <ShoppingBasket className="h-4 w-4 text-emerald-400" />
              {itemCount} item{itemCount > 1 ? 's' : ''} in basket
            </span>
            <span className="text-sm font-bold text-emerald-300 tabular-nums">
              {formatBdt(totalPayable)} · View Basket
            </span>
          </a>
        </div>
      )}
    </div>
  )
}
