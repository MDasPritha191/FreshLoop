import { Clock, HeartHandshake, Search, ShieldAlert, X, XCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ProductCard } from '../../components/marketplace/ProductCard'
import { EmptyState } from '../../components/ui/EmptyState'
import { ProductGridSkeleton } from '../../components/ui/LoadingSkeleton'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { useAuth } from '../../context/useAuth'
import { useCart } from '../../context/useCart'
import { useToast } from '../../context/useToast'
import { supabase } from '../../lib/supabase'
import type { FoodBank } from '../../types/database'
import { formatBdt, formatProductSpec, getDaysUntilExpiry } from '../halkhata/halkhataUtils'
import {
  DEFAULT_FILTER_STATE,
  type MarketplaceFilterState,
} from '../marketplace/filterTypes'
import { MarketplaceFilters } from '../marketplace/MarketplaceFilters'
import {
  filterLiveDeals,
  filterLiveDonationOffers,
  getDealRemainingUnits,
  getOfferRemainingUnits,
  loadDiscoverySnapshot,
  type DiscoverySnapshot,
  type MarketplaceListingRow,
} from '../marketplace/marketplaceData'
import {
  calculatePurchaseFromInput,
  classifyProductMeasurement,
  formatMeasurementFromUnits,
  getNormalizedComparablePrice,
} from '../marketplace/weightPricingUtils'
import { FoodBankOnboarding } from '../redistribution/FoodBankOnboarding'

type OrgMarketTab = 'all' | 'discounted' | 'donations'

/**
 * Redesigned Organization (Food Bank) Marketplace (Section 16):
 * - Pending/Rejected verification status gate preserved
 * - Verified organizations see All Products | Discounted | Donations tabs
 * - Reuses ProductCard with Soft Peach FREE labels (no green!) and hides price filters on Donations tab
 */
export function FoodBankPortal() {
  const { user, profile, foodBank } = useAuth()
  const { upsertItem } = useCart()
  const { showToast } = useToast()
  const [searchParams, setSearchParams] = useSearchParams()

  const tabParam = searchParams.get('tab') as OrgMarketTab | null
  const activeTab: OrgMarketTab =
    tabParam === 'all' || tabParam === 'discounted' ? tabParam : 'donations'

  const [snapshot, setSnapshot] = useState<DiscoverySnapshot | null>(null)
  const [verifiedBanks, setVerifiedBanks] = useState<FoodBank[]>([])
  const [searchText, setSearchText] = useState(() => searchParams.get('q') ?? '')
  const [filters, setFilters] = useState<MarketplaceFilterState>(DEFAULT_FILTER_STATE)

  useEffect(() => {
    let active = true
    if (profile?.role === 'food_bank' && foodBank?.verification_status === 'verified') {
      void loadDiscoverySnapshot({ includeDonations: true }).then((snap) => {
        if (active) setSnapshot(snap)
      })
    } else if (supabase && user && profile?.role !== 'food_bank') {
      void supabase
        .from('food_banks')
        .select('*')
        .eq('verification_status', 'verified')
        .order('organization_name', { ascending: true })
        .then(({ data }) => {
          if (active) setVerifiedBanks((data as FoodBank[] | null) ?? [])
        })
    }
    return () => {
      active = false
    }
  }, [foodBank?.verification_status, profile?.role, user])

  if (profile?.role === 'food_bank') {
    if (!foodBank) {
      return <FoodBankOnboarding />
    }

    if (foodBank.verification_status !== 'verified') {
      const isPending = foodBank.verification_status === 'pending'
      return (
        <div className="mx-auto max-w-2xl rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-xs">
          <h1 className="text-2xl font-bold text-[#1C2434]">{foodBank.organization_name}</h1>
          <p className="mt-1 text-sm text-[#687181]">
            {foodBank.area} · {foodBank.address}
          </p>
          <p className="mt-1 text-xs text-[#687181]">
            Representative: {foodBank.contact_person} ({foodBank.phone})
            {foodBank.registration_number ? ` · Reg ID: ${foodBank.registration_number}` : ''}
          </p>

          <div
            className={`mt-5 rounded-xl border p-4 text-sm ${
              isPending
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-red-200 bg-red-50 text-[#B91C1C]'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold">
              {isPending ? <Clock className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
              {isPending ? 'Pending Admin Verification' : 'Verification Rejected'}
            </div>
            <p className="mt-1.5">
              {isPending
                ? 'An administrator must verify your organization before you can claim free surplus food donations.'
                : foodBank.rejection_reason
                  ? `Admin note: ${foodBank.rejection_reason}`
                  : 'Your application was rejected by an administrator.'}
            </p>
          </div>

          <div className="mt-4 flex items-center gap-2 text-xs text-[#687181]">
            <ShieldAlert className="h-4 w-4 text-[#E85040]" />
            <span>Donation claiming activates automatically upon approval.</span>
          </div>
        </div>
      )
    }

    const loading = snapshot === null
    const categories = snapshot?.categories ?? []
    const categoryMap = new Map(categories.map((c) => [c.id, c]))
    const shopRatings = snapshot?.shopRatings ?? {}
    const nowMs = snapshot?.fetchedAtMs ?? 0

    const q = searchText.trim().toLowerCase()

    const applyCommonFilters = (params: {
      productName?: string
      shopName?: string
      shopId: string
      categoryId?: string
      expiryDate: string
      unit?: string
      packageSize?: number
      packageUnit?: string
      price?: number
      discount?: number
    }) => {
      if (filters.categoryId !== 'all' && params.categoryId !== filters.categoryId) return false
      if (filters.shopId !== 'all' && params.shopId !== filters.shopId) return false
      const rating = shopRatings[params.shopId]?.average ?? 0
      if (filters.minRating > 0 && rating < filters.minRating) return false

      if (q) {
        const catName = params.categoryId ? categoryMap.get(params.categoryId)?.name ?? '' : ''
        const hit =
          (params.productName ?? '').toLowerCase().includes(q) ||
          (params.shopName ?? '').toLowerCase().includes(q) ||
          catName.toLowerCase().includes(q)
        if (!hit) return false
      }

      const days = getDaysUntilExpiry(params.expiryDate)
      if (filters.expirationPreset === 'today' && days !== 0) return false
      if (filters.expirationPreset === '3d' && days > 3) return false
      if (filters.expirationPreset === '7d' && days > 7) return false
      if (filters.expirationPreset === '15d' && days > 15) return false
      if (filters.expirationPreset === '30d' && days > 30) return false
      if (filters.expirationPreset === 'custom') {
        if (filters.expiryFrom && params.expiryDate < filters.expiryFrom) return false
        if (filters.expiryTo && params.expiryDate > filters.expiryTo) return false
      }

      if (params.unit) {
        const comp = getNormalizedComparablePrice(params.price ?? 0, {
          unit: params.unit,
          package_size: params.packageSize ?? 1,
          package_unit: params.packageUnit ?? params.unit,
        })
        if (filters.measurementKind !== 'all' && comp.kind !== filters.measurementKind) {
          return false
        }
        if (activeTab !== 'donations' && (params.price ?? 0) > 0) {
          if (filters.priceMin && comp.normalizedPrice < Number(filters.priceMin)) return false
          if (filters.priceMax && comp.normalizedPrice > Number(filters.priceMax)) return false
        }
      }

      if (activeTab === 'discounted' && filters.minDiscount > 0) {
        if ((params.discount ?? 0) < filters.minDiscount) return false
      }

      return true
    }

    const liveOffers = snapshot
      ? filterLiveDonationOffers(snapshot.donationOffers, nowMs).filter((o) =>
          applyCommonFilters({
            productName: o.product?.name,
            shopName: o.shop?.name,
            shopId: o.shop_id,
            categoryId: o.product?.category_id,
            expiryDate: o.batch?.expiry_date ?? '',
            unit: o.product?.unit,
            packageSize: o.product?.package_size,
            packageUnit: o.product?.package_unit,
          }),
        )
      : []

    const liveDeals = snapshot
      ? filterLiveDeals(snapshot.listings, nowMs).filter((d) =>
          applyCommonFilters({
            productName: d.product?.name,
            shopName: d.shop?.name,
            shopId: d.shop_id,
            categoryId: d.product?.category_id,
            expiryDate: d.batch?.expiry_date ?? '',
            unit: d.product?.unit,
            packageSize: d.product?.package_size,
            packageUnit: d.product?.package_unit,
            price: Number(d.discounted_unit_price),
            discount: Number(d.discount_percent),
          }),
        )
      : []

    const showDonations = activeTab === 'all' || activeTab === 'donations'
    const showDiscounted = activeTab === 'all' || activeTab === 'discounted'
    const visibleCount =
      (showDonations ? liveOffers.length : 0) + (showDiscounted ? liveDeals.length : 0)

    const handleQuickAddDeal = (deal: MarketplaceListingRow) => {
      if (!deal.product || !deal.shop) return
      const avail = getDealRemainingUnits(deal)
      const mProfile = classifyProductMeasurement(deal.product)
      const defaultVal =
        mProfile.kind === 'weight' && mProfile.basePerUnit
          ? String(Math.min(250, Math.floor(avail * mProfile.basePerUnit)))
          : mProfile.kind === 'volume' && mProfile.basePerUnit
            ? String(Math.min(250, Math.floor(avail * mProfile.basePerUnit)))
            : String(Math.min(1, avail))

      const calc = calculatePurchaseFromInput({
        mode: 'weight',
        rawValue: defaultVal,
        selectedDisplayUnit: mProfile.defaultDisplayUnit,
        discountedUnitPrice: Number(deal.discounted_unit_price),
        originalUnitPrice: Number(deal.original_unit_price),
        maxAvailableUnits: avail,
        product: deal.product,
      })
      if (!calc.valid) return

      upsertItem({
        listingId: deal.id,
        shopId: deal.shop.id,
        shopName: deal.shop.name,
        shopArea: deal.shop.area,
        productName: deal.product.name,
        productSpec: formatProductSpec(deal.product),
        categoryName: categoryMap.get(deal.product.category_id)?.name,
        unit: deal.product.unit,
        packageSize: Number(deal.product.package_size ?? 1),
        packageUnit: deal.product.package_unit,
        discountedUnitPrice: Number(deal.discounted_unit_price),
        originalUnitPrice: Number(deal.original_unit_price),
        maxAvailableUnits: avail,
        pickupDeadline: deal.pickup_deadline,
        inputMode: 'weight',
        rawInput: defaultVal,
        quantityUnits: calc.quantityUnits,
        grams: calc.grams,
        totalPrice: calc.totalPrice,
        originalTotalPrice: calc.originalTotalPrice,
        savingsAmount: calc.savingsAmount,
      })
      showToast({
        title: 'Product added to cart',
        description: `${deal.product.name} · ${formatMeasurementFromUnits(calc.quantityUnits, deal.product)} (${formatBdt(calc.totalPrice)})`,
        variant: 'coral',
      })
    }

    return (
      <div className="space-y-6">
        {/* Top Heading + Search */}
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-[#1C2434] sm:text-[28px]">
                {activeTab === 'donations' ? 'Available Donations' : 'Organization Marketplace'}
              </h1>
              <StatusBadge label="Verified Organization" tone="peach" />
            </div>
            <p className="text-sm text-[#687181]">
              {foodBank.organization_name} · Claim FREE surplus donations or browse discounted stock.
            </p>
          </div>

          <div className="relative w-full sm:w-80">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#687181]" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search donations or stores"
              className="h-11 w-full rounded-[10px] border border-[#E5E7EB] bg-white pr-9 pl-10 text-sm focus:border-[#E85040] focus:outline-none"
            />
            {searchText && (
              <button
                type="button"
                onClick={() => setSearchText('')}
                aria-label="Clear search"
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-[#687181]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* 3 Prominent Tabs: All Products | Discounted | Donations */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2 rounded-2xl border border-[#E5E7EB] bg-white p-1.5">
            {(
              [
                { id: 'all', label: 'All Products' },
                { id: 'discounted', label: 'Discounted' },
                { id: 'donations', label: 'Donations' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() =>
                  setSearchParams(tab.id === 'donations' ? {} : { tab: tab.id })
                }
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

          <Link
            to="/orders"
            className="text-xs font-semibold text-[#E85040] hover:underline sm:text-sm"
          >
            View My Claims &amp; Orders →
          </Link>
        </div>

        {/* Donation Filters (hides paid price filters on Donations tab!) */}
        <MarketplaceFilters
          filters={filters}
          categories={categories}
          shops={snapshot?.shops ?? []}
          matchingCount={visibleCount}
          hidePriceFilters={activeTab === 'donations'}
          onChange={setFilters}
          onReset={() => {
            setSearchText('')
            setFilters(DEFAULT_FILTER_STATE)
          }}
        />

        {loading ? (
          <ProductGridSkeleton count={8} />
        ) : visibleCount === 0 ? (
          <EmptyState
            icon={HeartHandshake}
            title="No donations available"
            description="Verified stores post free surplus donations here throughout the day."
          />
        ) : (
          <div className="grid grid-cols-2 gap-3.5 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
            {showDonations &&
              liveOffers.map((offer) => (
                <ProductCard
                  key={`don-${offer.id}`}
                  item={{
                    id: offer.id,
                    productName: offer.product?.name ?? 'Surplus Item',
                    categoryName: offer.product
                      ? categoryMap.get(offer.product.category_id)?.name
                      : null,
                    unit: offer.product?.unit ?? 'unit',
                    packageSize: Number(offer.product?.package_size ?? 1),
                    packageUnit: offer.product?.package_unit ?? offer.product?.unit ?? 'unit',
                    shopId: offer.shop?.id ?? offer.shop_id,
                    shopName: offer.shop?.name ?? 'Donor Store',
                    shopRating: offer.shop ? shopRatings[offer.shop.id]?.average ?? null : null,
                    expiryDate: offer.batch?.expiry_date ?? '',
                    discountedPrice: 0,
                    originalPrice: Number(offer.estimated_retail_value),
                    availableQuantity: getOfferRemainingUnits(offer),
                    mode: 'donation',
                    to: `/redistribution/offer/${offer.id}`,
                  }}
                />
              ))}

            {showDiscounted &&
              liveDeals.map((deal) => (
                <ProductCard
                  key={`deal-${deal.id}`}
                  item={{
                    id: deal.id,
                    productName: deal.product?.name ?? 'Grocery Item',
                    categoryName: deal.product
                      ? categoryMap.get(deal.product.category_id)?.name
                      : null,
                    unit: deal.product?.unit ?? 'unit',
                    packageSize: Number(deal.product?.package_size ?? 1),
                    packageUnit: deal.product?.package_unit ?? deal.product?.unit ?? 'unit',
                    shopId: deal.shop?.id ?? deal.shop_id,
                    shopName: deal.shop?.name ?? 'Local Store',
                    shopRating: deal.shop ? shopRatings[deal.shop.id]?.average ?? null : null,
                    expiryDate: deal.batch?.expiry_date ?? '',
                    discountedPrice: Number(deal.discounted_unit_price),
                    originalPrice: Number(deal.original_unit_price),
                    discountPercent: Number(deal.discount_percent),
                    availableQuantity: getDealRemainingUnits(deal),
                    mode: 'sale',
                    to: `/marketplace/deal/${deal.id}`,
                  }}
                  onQuickAction={() => handleQuickAddDeal(deal)}
                />
              ))}
          </div>
        )}
      </div>
    )
  }

  // Non-organization visitors & customers view Participating Verified Organizations directory
  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#FDECE7] text-[#E85040]">
            <HeartHandshake className="h-6 w-6" />
          </span>
          <div>
            <h1 className="text-2xl font-bold text-[#1C2434]">Food Redistribution Network</h1>
            <p className="text-sm text-[#687181]">
              Verified community organizations collecting surplus groceries from neighborhood stores.
            </p>
          </div>
        </div>
      </div>

      {!user ? (
        <EmptyState
          icon={HeartHandshake}
          title="Organization Account or Sign In"
          description="Sign in as an Organization to claim surplus food, or as a Customer to review verified food banks."
          actionLabel="Sign In / Register"
          actionTo="/auth"
        />
      ) : verifiedBanks.length === 0 ? (
        <EmptyState
          icon={HeartHandshake}
          title="No verified organizations yet"
          description="Approved food banks will appear in this directory."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {verifiedBanks.map((fb) => (
            <div key={fb.id} className="rounded-2xl border border-[#E5E7EB] bg-white p-5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-bold text-[#1C2434]">{fb.organization_name}</h3>
                <StatusBadge label="Verified" tone="peach" />
              </div>
              <p className="text-xs text-[#687181]">
                {fb.area} · {fb.address}
              </p>
              <Link
                to={`/reviews?type=food_bank&foodBankId=${fb.id}`}
                className="inline-block pt-1 text-xs font-semibold text-[#E85040] hover:underline"
              >
                View or Rate Organization →
              </Link>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
