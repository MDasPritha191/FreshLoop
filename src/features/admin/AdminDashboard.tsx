import { Check, Loader2, ShieldCheck, Store, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../../context/useAuth'
import { supabase } from '../../lib/supabase'
import type {
  BatchRiskAction,
  DiscountListing,
  DiscountOrder,
  DonationClaim,
  DonationOffer,
  FoodBank,
  InventoryBatch,
  Product,
  SalesTransaction,
  Shop,
  ShopStatus,
} from '../../types/database'
import { ImpactSummaryView } from '../analytics/ImpactSummaryView'
import { computeImpactMetrics, type ImpactAnalyticsInput } from '../analytics/impactAnalytics'

interface AdminSnapshot {
  foodBanks: FoodBank[]
  shops: Shop[]
  analyticsInput: ImpactAnalyticsInput
  error: string | null
}

const EMPTY_ANALYTICS: ImpactAnalyticsInput = {
  products: [],
  batches: [],
  sales: [],
  discountListings: [],
  discountOrders: [],
  donationOffers: [],
  donationClaims: [],
  riskActions: [],
}

async function fetchModerationSnapshot(): Promise<AdminSnapshot> {
  const client = supabase
  if (!client) {
    return {
      foodBanks: [],
      shops: [],
      analyticsInput: EMPTY_ANALYTICS,
      error: null,
    }
  }

  const [
    fbResult,
    shopsResult,
    productsRes,
    batchesRes,
    salesRes,
    listingsRes,
    ordersRes,
    offersRes,
    claimsRes,
    riskRes,
  ] = await Promise.all([
    client.from('food_banks').select('*').order('created_at', { ascending: false }),
    client.from('shops').select('*').order('created_at', { ascending: false }),
    client.from('products').select('*'),
    client.from('inventory_batches').select('*'),
    client.from('sales_transactions').select('*').limit(1000),
    client.from('discount_listings').select('*'),
    client.from('discount_orders').select('*').limit(1000),
    client.from('donation_offers').select('*'),
    client.from('donation_claims').select('*').limit(1000),
    client.from('batch_risk_actions').select('*').limit(1000),
  ])

  const error =
    fbResult.error?.message ??
    shopsResult.error?.message ??
    productsRes.error?.message ??
    batchesRes.error?.message ??
    salesRes.error?.message ??
    listingsRes.error?.message ??
    ordersRes.error?.message ??
    offersRes.error?.message ??
    claimsRes.error?.message ??
    riskRes.error?.message ??
    null

  return {
    foodBanks: (fbResult.data as FoodBank[] | null) ?? [],
    shops: (shopsResult.data as Shop[] | null) ?? [],
    analyticsInput: {
      products: (productsRes.data as Product[] | null) ?? [],
      batches: (batchesRes.data as InventoryBatch[] | null) ?? [],
      sales: (salesRes.data as SalesTransaction[] | null) ?? [],
      discountListings: (listingsRes.data as DiscountListing[] | null) ?? [],
      discountOrders: (ordersRes.data as DiscountOrder[] | null) ?? [],
      donationOffers: (offersRes.data as DonationOffer[] | null) ?? [],
      donationClaims: (claimsRes.data as DonationClaim[] | null) ?? [],
      riskActions: (riskRes.data as BatchRiskAction[] | null) ?? [],
    },
    error,
  }
}

/**
 * Admin Verification, Moderation & Platform-Wide SDG Impact Overview Dashboard.
 * Protected by both ProtectedRoute and Supabase RLS (is_admin()).
 */
export function AdminDashboard() {
  const { user } = useAuth()
  const [foodBanks, setFoodBanks] = useState<FoodBank[]>([])
  const [shops, setShops] = useState<Shop[]>([])
  const [analyticsInput, setAnalyticsInput] = useState<ImpactAnalyticsInput>(EMPTY_ANALYTICS)
  const [loading, setLoading] = useState(true)
  const [actionError, setActionError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [rejectionReasons, setRejectionReasons] = useState<Record<string, string>>({})

  const refreshModerationData = useCallback(async () => {
    const result = await fetchModerationSnapshot()
    setFoodBanks(result.foodBanks)
    setShops(result.shops)
    setAnalyticsInput(result.analyticsInput)
    setActionError(result.error)
    setLoading(false)
  }, [])

  useEffect(() => {
    let active = true
    void fetchModerationSnapshot().then((result) => {
      if (!active) return
      setFoodBanks(result.foodBanks)
      setShops(result.shops)
      setAnalyticsInput(result.analyticsInput)
      setActionError(result.error)
      setLoading(false)
    })

    return () => {
      active = false
    }
  }, [])

  const handleFoodBankDecision = async (
    bankId: string,
    status: 'verified' | 'rejected',
  ) => {
    const client = supabase
    if (!client || !user) return
    setBusyId(bankId)
    setActionError(null)

    const reason = rejectionReasons[bankId]?.trim() || null
    const { error } = await client
      .from('food_banks')
      .update({
        verification_status: status,
        rejection_reason: status === 'rejected' ? reason : null,
        verified_by: user.id,
        verified_at: new Date().toISOString(),
      })
      .eq('id', bankId)

    setBusyId(null)
    if (error) {
      setActionError(error.message)
      return
    }
    await refreshModerationData()
  }

  const handleShopStatusChange = async (shopId: string, nextStatus: ShopStatus) => {
    const client = supabase
    if (!client) return
    setBusyId(shopId)
    setActionError(null)

    const { error } = await client
      .from('shops')
      .update({ status: nextStatus })
      .eq('id', shopId)

    setBusyId(null)
    if (error) {
      setActionError(error.message)
      return
    }
    await refreshModerationData()
  }

  if (loading) {
    return (
      <div className="flex min-h-[30vh] items-center justify-center text-sm text-slate-600">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-600" />
        Loading Admin Governance &amp; Platform Impact...
      </div>
    )
  }

  const platformMetrics = computeImpactMetrics(analyticsInput)
  const activeShopsCount = shops.filter((s) => s.status === 'active').length
  const verifiedBanksCount = foodBanks.filter((b) => b.verification_status === 'verified').length

  return (
    <div className="space-y-8">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <ShieldCheck className="h-6 w-6" />
          </span>
          <div>
            <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
              Admin Governance &amp; Platform Impact
            </h1>
            <p className="text-xs text-slate-600 sm:text-sm">
              Platform-wide SDG impact tracking, manual food bank verification, and shop status
              moderation.
            </p>
          </div>
        </div>
      </div>

      {actionError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {actionError}
        </div>
      )}

      {/* Platform-Wide SDG Impact Overview */}
      <ImpactSummaryView
        title="FreshLoop Network Impact Overview"
        subtitle="Aggregated across all participating grocery shops and verified food banks from real completed database records."
        metrics={platformMetrics}
        networkCounts={{
          activeShops: activeShopsCount,
          verifiedFoodBanks: verifiedBanksCount,
        }}
      />

      {/* Food Bank Verification Queue */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <h2 className="text-lg font-semibold text-slate-900">
          Food Bank Verification ({foodBanks.length})
        </h2>
        {foodBanks.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No food bank applications submitted yet.</p>
        ) : (
          <div className="mt-4 space-y-4">
            {foodBanks.map((bank) => (
              <div
                key={bank.id}
                className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 lg:flex-row lg:items-center"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">{bank.organization_name}</span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                        bank.verification_status === 'verified'
                          ? 'bg-emerald-100 text-emerald-800'
                          : bank.verification_status === 'rejected'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {bank.verification_status}
                    </span>
                  </div>
                  <p className="text-sm text-slate-600">
                    {bank.area} · {bank.address}
                  </p>
                  <p className="text-xs text-slate-500">
                    Contact: {bank.contact_person} ({bank.phone})
                    {bank.registration_number ? ` · Reg: ${bank.registration_number}` : ''}
                  </p>
                  {bank.rejection_reason && (
                    <p className="text-xs text-rose-700">
                      Rejection note: {bank.rejection_reason}
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <input
                    type="text"
                    placeholder="Optional rejection reason"
                    value={rejectionReasons[bank.id] ?? ''}
                    onChange={(e) =>
                      setRejectionReasons((prev) => ({ ...prev, [bank.id]: e.target.value }))
                    }
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busyId === bank.id || bank.verification_status === 'verified'}
                      onClick={() => handleFoodBankDecision(bank.id, 'verified')}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={busyId === bank.id || bank.verification_status === 'rejected'}
                      onClick={() => handleFoodBankDecision(bank.id, 'rejected')}
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                    >
                      <X className="h-3.5 w-3.5" />
                      Reject
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Shop Review Queue */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex items-center gap-2">
          <Store className="h-5 w-5 text-emerald-700" />
          <h2 className="text-lg font-semibold text-slate-900">
            Shop Review &amp; Moderation ({shops.length})
          </h2>
        </div>

        {shops.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No shops registered yet.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {shops.map((shop) => (
              <div
                key={shop.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center"
              >
                <div>
                  <p className="font-semibold text-slate-900">{shop.name}</p>
                  <p className="text-sm text-slate-600">
                    {shop.area} · {shop.address} · {shop.phone}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <label htmlFor={`shop-status-${shop.id}`} className="text-xs text-slate-500">
                    Status:
                  </label>
                  <select
                    id={`shop-status-${shop.id}`}
                    disabled={busyId === shop.id}
                    value={shop.status}
                    onChange={(e) =>
                      handleShopStatusChange(shop.id, e.target.value as ShopStatus)
                    }
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800"
                  >
                    <option value="active">active</option>
                    <option value="under_review">under_review</option>
                    <option value="suspended">suspended</option>
                  </select>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
