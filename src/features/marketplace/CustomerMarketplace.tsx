import {
  ArrowDownUp,
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  Search,
  ShoppingBag,
  Star,
  Tag,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context/useAuth'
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
 * Customer Smart Discount Marketplace & Reservations workspace.
 */
export function CustomerMarketplace() {
  const { user, profile } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const activeTab = searchParams.get('tab') === 'reservations' ? 'reservations' : 'deals'

  const [categories, setCategories] = useState<Category[]>([])
  const [listings, setListings] = useState<MarketplaceListingRow[]>([])
  const [myOrders, setMyOrders] = useState<CustomerOrderRow[]>([])
  const [shopRatings, setShopRatings] = useState<Record<string, RatingSummary>>({})
  const [snapshotNowMs, setSnapshotNowMs] = useState<number>(0)
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [selectedCategoryId, setSelectedCategoryId] = useState('all')
  const [searchTerm, setSearchTerm] = useState('')

  // Two clear sorting methods: Expiry Date & Price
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

  if (!user) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <ShoppingBag className="h-6 w-6" />
          </span>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Smart Discount Marketplace</h1>
            <p className="text-sm text-slate-600">
              Sign in as a Customer to browse real near-expiry grocery discounts in BDT (৳) and
              reserve items for shop pickup.
            </p>
          </div>
        </div>
        <Link
          to="/auth"
          className="mt-5 inline-flex rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          Sign In / Create Customer Account
        </Link>
      </div>
    )
  }

  const loading = loadedUserId !== user.id
  const categoryMap = new Map(categories.map((c) => [c.id, c]))

  // Filter out expired batches, past deadlines, or zero-stock listings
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
    setActionSuccess(`Cancelled reservation ${order.order_code} and released stock back to the shop.`)
    await refreshMarket()
  }

  const activeReservationCount = myOrders.filter((o) => o.status === 'reserved').length

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <ShoppingBag className="h-6 w-6" />
            </span>
            <div>
              <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
                Smart Discount Marketplace
              </h1>
              <p className="text-xs text-slate-600 sm:text-sm">
                Welcome, {profile?.full_name || profile?.email}. Open any deal to view full shop
                details, ratings, and reserve for pickup.
              </p>
            </div>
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
              Browse Live Deals ({liveDeals.length})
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
        <div className="space-y-5">
          {/* Search + Dual Clear Sorting Controls */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search item, shop name, or neighborhood..."
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-3 pl-9 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              {/* Sort Method 1: Expiry Date */}
              <div
                className={`rounded-xl border p-3 transition-colors ${
                  primarySort === 'expiry'
                    ? 'border-emerald-400 bg-emerald-50/50'
                    : 'border-slate-200 bg-slate-50/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <Clock className="h-3.5 w-3.5 text-amber-600" />
                    Sort by Expiry Date
                  </span>
                  {primarySort === 'expiry' && (
                    <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white uppercase">
                      Active Sort
                    </span>
                  )}
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPrimarySort('expiry')
                      setExpiryDirection('close_to_far')
                    }}
                    className={`rounded-lg border px-2.5 py-2 text-left text-xs font-semibold transition-colors ${
                      primarySort === 'expiry' && expiryDirection === 'close_to_far'
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    Expiring Soonest
                    <span className="block text-[10px] font-normal opacity-85">
                      Closest to expiry first
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPrimarySort('expiry')
                      setExpiryDirection('far_to_close')
                    }}
                    className={`rounded-lg border px-2.5 py-2 text-left text-xs font-semibold transition-colors ${
                      primarySort === 'expiry' && expiryDirection === 'far_to_close'
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    Expiring Latest
                    <span className="block text-[10px] font-normal opacity-85">
                      Farthest from expiry first
                    </span>
                  </button>
                </div>
              </div>

              {/* Sort Method 2: Price */}
              <div
                className={`rounded-xl border p-3 transition-colors ${
                  primarySort === 'price'
                    ? 'border-emerald-400 bg-emerald-50/50'
                    : 'border-slate-200 bg-slate-50/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <ArrowDownUp className="h-3.5 w-3.5 text-emerald-700" />
                    Sort by Price (BDT ৳)
                  </span>
                  {primarySort === 'price' && (
                    <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white uppercase">
                      Active Sort
                    </span>
                  )}
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPrimarySort('price')
                      setPriceDirection('low_to_high')
                    }}
                    className={`rounded-lg border px-2.5 py-2 text-left text-xs font-semibold transition-colors ${
                      primarySort === 'price' && priceDirection === 'low_to_high'
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    Price: Low to High
                    <span className="block text-[10px] font-normal opacity-85">
                      Cheapest deals first
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPrimarySort('price')
                      setPriceDirection('high_to_low')
                    }}
                    className={`rounded-lg border px-2.5 py-2 text-left text-xs font-semibold transition-colors ${
                      primarySort === 'price' && priceDirection === 'high_to_low'
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    Price: High to Low
                    <span className="block text-[10px] font-normal opacity-85">
                      Highest price first
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="flex gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategoryId('all')}
              className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold ${
                selectedCategoryId === 'all'
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              All Categories
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategoryId(cat.id)}
                className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold ${
                  selectedCategoryId === cat.id
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>

          {/* Deal Cards */}
          {liveDeals.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <p className="font-semibold text-slate-900">No active discount deals right now</p>
              <p className="mt-1 text-sm text-slate-500">
                Shopkeepers can publish near-expiry discounts from their Shop Hal-Khata → Discount
                Deals tab.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {liveDeals.map((deal) => {
                if (!deal.product || !deal.batch || !deal.shop) return null
                const category = categoryMap.get(deal.product.category_id)
                const daysLeft = getDaysUntilExpiry(deal.batch.expiry_date)
                const availableNow = Math.min(
                  Number(deal.batch.available_quantity),
                  Math.max(Number(deal.listed_quantity) - Number(deal.claimed_quantity ?? 0), 0),
                )
                const ratingSummary = shopRatings[deal.shop.id]

                return (
                  <div
                    key={deal.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition-shadow hover:shadow-sm"
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                          {category?.name ?? 'Grocery'}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                          <Tag className="h-3 w-3" />
                          {Number(deal.discount_percent)}% OFF
                        </span>
                      </div>

                      <Link
                        to={`/marketplace/deal/${deal.id}`}
                        className="mt-3 block text-base font-bold text-slate-900 hover:text-emerald-700"
                      >
                        {deal.product.name}
                      </Link>
                      <p className="text-xs font-medium text-emerald-700">
                        {formatProductSpec(deal.product)}
                      </p>

                      <div className="mt-3 flex items-baseline gap-2">
                        <span className="text-2xl font-bold text-slate-900">
                          {formatBdt(Number(deal.discounted_unit_price))}
                        </span>
                        <span className="text-sm text-slate-400 line-through">
                          {formatBdt(Number(deal.original_unit_price))}
                        </span>
                        <span className="text-xs text-slate-500">/ {deal.product.unit}</span>
                      </div>

                      <div className="mt-3 space-y-1.5 text-xs text-slate-600">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <p className="flex items-start gap-1.5">
                            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                            <span>
                              <strong>{deal.shop.name}</strong> · {deal.shop.area}
                            </span>
                          </p>
                          <Link
                            to={`/reviews?type=shop&shopId=${deal.shop.id}`}
                            className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                          >
                            <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                            {ratingSummary
                              ? `${ratingSummary.average.toFixed(1)} (${ratingSummary.count})`
                              : 'Rate shop'}
                          </Link>
                        </div>

                        <p className="flex items-center gap-1.5">
                          <Clock className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                          <span>
                            {daysLeft === 0
                              ? 'Best before today'
                              : `Expiry reminder: ${daysLeft}d left (${deal.batch.expiry_date})`}
                          </span>
                        </p>
                        <p className="text-[11px] text-slate-500">
                          <strong>
                            {availableNow} {deal.product.unit}
                          </strong>{' '}
                          left · Pickup by{' '}
                          {new Date(deal.pickup_deadline).toLocaleString('en-BD', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })}
                        </p>
                      </div>
                    </div>

                    <Link
                      to={`/marketplace/deal/${deal.id}`}
                      className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700"
                    >
                      View &amp; Reserve Deal
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </div>
                )
              })}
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
                Browse live discount deals and reserve an item to see your pickup code here.
              </p>
            </div>
          ) : (
            myOrders.map((order) => {
              const prod = order.listing?.product ?? null
              const isReserved = order.status === 'reserved'

              return (
                <div
                  key={order.id}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-900">
                        {order.order_code}
                      </span>
                      <span className="text-base font-bold text-slate-900">
                        {prod?.name ?? 'Discounted Item'}
                      </span>
                      {prod && (
                        <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                          {formatProductSpec(prod)}
                        </span>
                      )}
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

                    <p className="text-sm text-slate-700">
                      Quantity:{' '}
                      <strong>
                        {Number(order.quantity)} {prod?.unit ?? 'units'}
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
                        Cancel Reservation
                      </button>
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>
      )}
    </div>
  )
}
